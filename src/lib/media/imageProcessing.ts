import {
  createHtmlCanvasRenderer,
  processImageData,
} from './imageProcessorCore'
import { validateImageOutputSize } from './imageValidation'
import type { ImagePurpose, ProcessedImage } from './types'

interface ProcessRequest {
  id: string
  file: File
  purpose: ImagePurpose
}

type WorkerResponse =
  | {
      id: string
      ok: true
      blob: Blob
      mime: string
      width: number
      height: number
    }
  | { id: string; ok: false; error: string; fallback?: boolean }

export async function processImageFile(
  file: File,
  purpose: ImagePurpose,
  signal?: AbortSignal,
): Promise<ProcessedImage> {
  const response =
    typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
      ? await runWorker(file, purpose, signal)
      : null
  const result = response
    ? getWorkerResult(response)
    : await processImageData(file, purpose, createHtmlCanvasRenderer, signal)
  validateImageOutputSize(result.blob.size)
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await result.blob.arrayBuffer(),
  )
  const sha256 = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')

  return { ...result, sha256 }
}

function runWorker(
  file: File,
  purpose: ImagePurpose,
  signal?: AbortSignal,
): Promise<WorkerResponse | null> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Procesamiento cancelado.', 'AbortError'))
  }

  let worker: Worker
  try {
    worker = new Worker(new URL('./imageProcessor.worker.ts', import.meta.url), {
      type: 'module',
    })
  } catch {
    return Promise.resolve(null)
  }

  const request: ProcessRequest = { id: crypto.randomUUID(), file, purpose }
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      worker.terminate()
    }
    const finish = (response: WorkerResponse | null) => {
      cleanup()
      resolve(response)
    }
    const abort = () => {
      cleanup()
      reject(new DOMException('Procesamiento cancelado.', 'AbortError'))
    }
    const onMessage = (event: MessageEvent<WorkerResponse>) => {
      if (event.data.id !== request.id) return
      finish('fallback' in event.data && event.data.fallback ? null : event.data)
    }
    const onError = () => finish(null)
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('El procesamiento de la imagen tardó demasiado.'))
    }, 30_000)

    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) {
      abort()
      return
    }
    try {
      worker.postMessage(request)
    } catch {
      finish(null)
    }
  })
}

function getWorkerResult(response: WorkerResponse): Omit<ProcessedImage, 'sha256'> {
  if (!response.ok) throw new Error(response.error)
  return {
    blob: response.blob,
    mime: response.mime,
    width: response.width,
    height: response.height,
  }
}
