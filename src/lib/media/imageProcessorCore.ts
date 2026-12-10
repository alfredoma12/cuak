import { stripGifMetadata } from './gifProcessing'
import {
  containsExifMetadata,
  readImageDimensions,
  validateImageDimensions,
  validateImageHeader,
  validateImageOutputSize,
} from './imageValidation'
import type { ImagePurpose } from './types'

interface CropRect {
  x: number
  y: number
  width: number
  height: number
  maxWidth: number
  maxHeight: number
}

export interface CanvasRenderer {
  draw(
    image: CanvasImageSource,
    rect: CropRect,
    width: number,
    height: number,
  ): void
  encode(mime: string, quality: number): Promise<Blob>
}

export interface ImageProcessResult {
  blob: Blob
  mime: string
  width: number
  height: number
}

export type CanvasRendererFactory = (
  width: number,
  height: number,
) => CanvasRenderer

interface DecodedImage {
  source: CanvasImageSource
  width: number
  height: number
  close: () => void
}

export function createOffscreenCanvasRenderer(
  width: number,
  height: number,
): CanvasRenderer {
  if (typeof OffscreenCanvas === 'undefined') {
    throw new Error('OffscreenCanvas no está disponible.')
  }
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo preparar el lienzo de procesamiento.')
  return {
    draw: (image, rect, outputWidth, outputHeight) =>
      context.drawImage(
        image,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        0,
        0,
        outputWidth,
        outputHeight,
      ),
    encode: (mime, quality) => canvas.convertToBlob({ type: mime, quality }),
  }
}

export function createHtmlCanvasRenderer(
  width: number,
  height: number,
): CanvasRenderer {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo preparar el lienzo de procesamiento.')
  return {
    draw: (image, rect, outputWidth, outputHeight) =>
      context.drawImage(
        image,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        0,
        0,
        outputWidth,
        outputHeight,
      ),
    encode: (mime, quality) =>
      new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob)
            else reject(new Error('El navegador no pudo codificar la imagen.'))
          },
          mime,
          quality,
        )
      }),
  }
}

export async function processImageData(
  file: File,
  purpose: ImagePurpose,
  createCanvas: CanvasRendererFactory,
  signal?: AbortSignal,
): Promise<ImageProcessResult> {
  const sourceBytes = new Uint8Array(await file.arrayBuffer())
  const sourceMime = validateImageHeader(sourceBytes.subarray(0, 16), file.size)
  const headerDimensions = readImageDimensions(sourceBytes, sourceMime)
  validateImageDimensions(headerDimensions)
  throwIfAborted(signal)

  if (sourceMime === 'image/gif') {
    const gif = stripGifMetadata(sourceBytes)
    if (gif.animated) {
      const blob = new Blob([gif.bytes], { type: 'image/gif' })
      validateImageOutputSize(blob.size)
      return {
        blob,
        mime: 'image/gif',
        width: gif.width,
        height: gif.height,
      }
    }
  }

  const image = await decodeImage(file)
  try {
    validateImageDimensions({ width: image.width, height: image.height })
    throwIfAborted(signal)
    const rect = cropRect(image.width, image.height, purpose)
    for (const scale of [1, 0.85, 0.7, 0.55, 0.4]) {
      await yieldToBrowser(signal)
      const width = Math.max(1, Math.round(rect.maxWidth * scale))
      const height = Math.max(1, Math.round(rect.maxHeight * scale))
      const canvas = createCanvas(width, height)
      canvas.draw(image.source, rect, width, height)

      for (const quality of [0.82, 0.72, 0.62, 0.52]) {
        throwIfAborted(signal)
        const blob = await encodeWebpOrJpeg(canvas, quality)
        if (blob.size > 5 * 1024 * 1024) continue
        const outputBytes = new Uint8Array(await blob.arrayBuffer())
        if (containsExifMetadata(outputBytes, blob.type)) {
          throw new Error('No se pudo confirmar la eliminación de los metadatos EXIF.')
        }
        return { blob, mime: blob.type, width, height }
      }
    }
    throw new Error('La imagen procesada supera 5 MB. Prueba con una imagen más pequeña.')
  } finally {
    image.close()
  }
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      }
    } catch (reason) {
      if (typeof Image === 'undefined') throw reason
      return decodeWithImageElement(file)
    }
  }

  return decodeWithImageElement(file)
}

async function decodeWithImageElement(file: File): Promise<DecodedImage> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    }
  } catch (reason) {
    URL.revokeObjectURL(url)
    throw reason
  }
}

async function encodeWebpOrJpeg(
  canvas: CanvasRenderer,
  quality: number,
): Promise<Blob> {
  try {
    const webp = await canvas.encode('image/webp', quality)
    if (webp.type.toLowerCase() === 'image/webp') return webp
  } catch {
    // Retry as JPEG when WebP encoding is unavailable.
  }

  const jpeg = await canvas.encode('image/jpeg', quality)
  if (jpeg.type.toLowerCase() !== 'image/jpeg') {
    throw new Error('El navegador no pudo generar una imagen WebP ni JPEG.')
  }
  return jpeg
}

function cropRect(width: number, height: number, purpose: ImagePurpose): CropRect {
  if (purpose === 'post') {
    const scale = Math.min(1, 1600 / Math.max(width, height))
    return {
      x: 0,
      y: 0,
      width,
      height,
      maxWidth: Math.max(1, Math.round(width * scale)),
      maxHeight: Math.max(1, Math.round(height * scale)),
    }
  }

  const aspect = purpose === 'avatar' ? 1 : 3
  let cropWidth = width
  let cropHeight = height
  if (width / height > aspect) cropWidth = height * aspect
  else cropHeight = width / aspect

  const maxWidth = purpose === 'avatar' ? 400 : 1500
  const maxHeight = purpose === 'avatar' ? 400 : 500
  const scale =
    purpose === 'avatar'
      ? maxWidth / cropWidth
      : Math.min(1, maxWidth / cropWidth, maxHeight / cropHeight)
  return {
    x: (width - cropWidth) / 2,
    y: (height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
    maxWidth: Math.max(1, Math.round(cropWidth * scale)),
    maxHeight: Math.max(1, Math.round(cropHeight * scale)),
  }
}

function yieldToBrowser(signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal)
  return new Promise((resolve) => setTimeout(resolve, 0)).then(() =>
    throwIfAborted(signal),
  )
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Procesamiento cancelado.', 'AbortError')
}
