import {
  createOffscreenCanvasRenderer,
  processImageData,
} from './imageProcessorCore'
import type { ImagePurpose } from './types'

interface ProcessRequest {
  id: string
  file: File
  purpose: ImagePurpose
}

interface ProcessSuccess {
  id: string
  ok: true
  blob: Blob
  mime: string
  width: number
  height: number
}

interface ProcessFailure {
  id: string
  ok: false
  error: string
  fallback?: boolean
}

self.addEventListener('message', (event: MessageEvent<ProcessRequest>) => {
  const { id, file, purpose } = event.data
  if (
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  ) {
    const failure: ProcessFailure = {
      id,
      ok: false,
      error: 'El Worker no admite el procesamiento de imágenes.',
      fallback: true,
    }
    self.postMessage(failure)
    return
  }

  void processImageData(file, purpose, createOffscreenCanvasRenderer)
    .then((result) => {
      const response: ProcessSuccess = { id, ok: true, ...result }
      self.postMessage(response)
    })
    .catch((reason: unknown) => {
      const failure: ProcessFailure = {
        id,
        ok: false,
        error: reason instanceof Error ? reason.message : 'No se pudo procesar la imagen.',
      }
      self.postMessage(failure)
    })
})
