import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ImagePurpose,
  ProcessedImage,
  UploadedImage,
} from '../lib/media/types'
import { useAuthStore } from '../store/authStore'
import { useMediaServerStore } from '../store/mediaServerStore'

const PRIVACY_ACKNOWLEDGEMENT_KEY = 'cuak-media-upload-privacy-ack-v1'

export interface ImageAttachment {
  id: string
  name: string
  purpose: ImagePurpose
  previewUrl: string
  processed: ProcessedImage | null
  uploaded: UploadedImage | null
  status: 'processing' | 'uploading' | 'ready' | 'error'
  progress: number
  error: string
  alt: string
}

function isAbortError(reason: unknown): boolean {
  return reason instanceof DOMException && reason.name === 'AbortError'
}

export function useImageUploads() {
  const session = useAuthStore((state) => state.session)
  const servers = useMediaServerStore((state) => state.servers)
  const [items, setItems] = useState<ImageAttachment[]>([])
  const [selectionError, setSelectionError] = useState('')
  const controllers = useRef(new Map<string, AbortController>())
  const itemsRef = useRef(items)
  itemsRef.current = items

  const updateItem = useCallback(
    (id: string, update: (item: ImageAttachment) => ImageAttachment) => {
      setItems((current) =>
        current.map((item) => (item.id === id ? update(item) : item)),
      )
    },
    [],
  )

  const remove = useCallback((id: string) => {
    controllers.current.get(id)?.abort()
    controllers.current.delete(id)
    const item = itemsRef.current.find((entry) => entry.id === id)
    if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl)
    setItems((current) => current.filter((entry) => entry.id !== id))
  }, [])

  const runUpload = useCallback(
    async (
      id: string,
      processed: ProcessedImage,
      controller: AbortController,
    ) => {
      if (!session) {
        updateItem(id, (item) => ({
          ...item,
          status: 'error',
          error: 'Inicia sesión antes de subir imágenes.',
        }))
        return
      }
      updateItem(id, (item) => ({
        ...item,
        status: 'uploading',
        progress: 0,
        error: '',
      }))
      try {
        const { uploadImageWithFallback } = await import('../lib/media/upload')
        const uploaded = await uploadImageWithFallback(
          processed,
          servers,
          session,
          controller.signal,
          ({ loaded, total }) =>
            updateItem(id, (item) => ({
              ...item,
              progress: total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0,
            })),
        )
        updateItem(id, (item) => ({
          ...item,
          uploaded,
          status: 'ready',
          progress: 100,
          error: '',
        }))
      } catch (reason) {
        if (isAbortError(reason)) {
          updateItem(id, (item) => ({
            ...item,
            status: 'error',
            error: 'Carga cancelada. Puedes reintentar o quitar la imagen.',
          }))
        } else {
          updateItem(id, (item) => ({
            ...item,
            status: 'error',
            error: reason instanceof Error ? reason.message : 'No se pudo subir la imagen.',
          }))
        }
      } finally {
        controllers.current.delete(id)
      }
    },
    [servers, session, updateItem],
  )

  const addFiles = useCallback(
    async (source: FileList | File[], purpose: ImagePurpose = 'post') => {
      setSelectionError('')
      if (source.length === 0) return
      if (!session) {
        setSelectionError('Inicia sesión para subir imágenes.')
        return
      }
      try {
        if (!localStorage.getItem(PRIVACY_ACKNOWLEDGEMENT_KEY)) {
          const accepted = window.confirm(
            'Las imágenes se subirán a un servidor de terceros: ese servidor podrá ver tu IP. La imagen será pública y puede ser casi imposible borrarla. Cuak no aloja imágenes. ¿Continuar?',
          )
          if (!accepted) {
            setSelectionError('No se subió ninguna imagen.')
            return
          }
          localStorage.setItem(PRIVACY_ACKNOWLEDGEMENT_KEY, 'true')
        }
      } catch {
        setSelectionError('No se pudo guardar la confirmación de privacidad en este navegador.')
        return
      }

      const incoming = Array.from(source)
      const currentForPurpose = itemsRef.current.filter((item) => item.purpose === purpose)
      const maximum = purpose === 'post' ? 4 : 1
      if (purpose !== 'post') {
        for (const item of currentForPurpose) remove(item.id)
      }
      const remaining =
        purpose === 'post'
          ? Math.max(0, maximum - currentForPurpose.length)
          : 1
      const acceptedFiles = incoming.slice(0, remaining)
      if (acceptedFiles.length < incoming.length) {
        setSelectionError(
          purpose === 'post'
            ? 'Puedes adjuntar hasta 4 imágenes por nota.'
            : 'Solo puedes seleccionar una imagen para este campo.',
        )
      }

      const uploadTasks: Promise<void>[] = []
      for (const file of acceptedFiles) {
        const id = crypto.randomUUID()
        const controller = new AbortController()
        controllers.current.set(id, controller)
        const pending: ImageAttachment = {
          id,
          name: file.name,
          purpose,
          previewUrl: '',
          processed: null,
          uploaded: null,
          status: 'processing',
          progress: 0,
          error: '',
          alt: '',
        }
        setItems((current) => [...current, pending])
        try {
          const { validateImageHeader } = await import('../lib/media/imageValidation')
          const header = new Uint8Array(await file.slice(0, 16).arrayBuffer())
          validateImageHeader(header, file.size)
          const { processImageFile } = await import('../lib/media/imageProcessing')
          const processed = await processImageFile(file, purpose, controller.signal)
          if (controller.signal.aborted) continue
          const previewUrl = URL.createObjectURL(processed.blob)
          updateItem(id, (item) => ({
            ...item,
            previewUrl,
            processed,
            uploaded: null,
          }))
          uploadTasks.push(runUpload(id, processed, controller))
        } catch (reason) {
          controllers.current.delete(id)
          if (!isAbortError(reason)) {
            updateItem(id, (item) => ({
              ...item,
              status: 'error',
              error: reason instanceof Error ? reason.message : 'No se pudo procesar la imagen.',
            }))
          }
        }
      }
      await Promise.all(uploadTasks)
    },
    [remove, runUpload, session, updateItem],
  )

  const retryUpload = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((entry) => entry.id === id)
      if (
        !item?.processed ||
        controllers.current.has(id) ||
        item.status === 'uploading' ||
        item.status === 'processing'
      ) {
        return
      }
      const controller = new AbortController()
      controllers.current.set(id, controller)
      void runUpload(id, item.processed, controller)
    },
    [runUpload],
  )

  const updateAlt = useCallback((id: string, alt: string) => {
    updateItem(id, (item) => ({ ...item, alt }))
  }, [updateItem])

  const clear = useCallback(() => {
    for (const controller of controllers.current.values()) controller.abort()
    controllers.current.clear()
    for (const item of itemsRef.current) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    }
    setItems([])
    setSelectionError('')
  }, [])

  useEffect(
    () => () => {
      for (const controller of controllers.current.values()) controller.abort()
      for (const item of itemsRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      }
    },
    [],
  )

  const isBusy = items.some(
    (item) => item.status === 'processing' || item.status === 'uploading',
  )
  const hasIncomplete = items.some((item) => item.status !== 'ready')
  const postItems = useMemo(
    () => items.filter((item) => item.purpose === 'post'),
    [items],
  )

  return {
    items,
    postItems,
    selectionError,
    isBusy,
    hasIncomplete,
    addFiles,
    remove,
    retry: retryUpload,
    updateAlt,
    clear,
  }
}
