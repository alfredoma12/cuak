import { MAX_IMAGE_INPUT_BYTES, MAX_IMAGE_OUTPUT_BYTES } from '../../config/media'

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'

export interface ImageDimensions {
  width: number
  height: number
}

export const MAX_IMAGE_PIXELS = 40_000_000

const signatures: Array<{ mime: ImageMime; matches: (bytes: Uint8Array) => boolean }> = [
  {
    mime: 'image/jpeg',
    matches: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  },
  {
    mime: 'image/png',
    matches: (bytes) =>
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a,
  },
  {
    mime: 'image/webp',
    matches: (bytes) =>
      bytes.length >= 12 &&
      ascii(bytes, 0, 4) === 'RIFF' &&
      ascii(bytes, 8, 4) === 'WEBP',
  },
  {
    mime: 'image/gif',
    matches: (bytes) => {
      const signature = ascii(bytes, 0, 6)
      return signature === 'GIF87a' || signature === 'GIF89a'
    },
  },
]

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

export function detectImageMime(bytes: Uint8Array): ImageMime | null {
  return signatures.find((signature) => signature.matches(bytes))?.mime ?? null
}

export function validateImageInputSize(size: number): void {
  if (!Number.isFinite(size) || size <= 0) {
    throw new Error('El archivo de imagen está vacío o no es válido.')
  }
  if (size > MAX_IMAGE_INPUT_BYTES) {
    throw new Error('Cada imagen debe pesar 10 MB o menos antes del procesamiento.')
  }
}

export function validateImageOutputSize(size: number): void {
  if (!Number.isFinite(size) || size <= 0) {
    throw new Error('No se pudo procesar la imagen.')
  }
  if (size > MAX_IMAGE_OUTPUT_BYTES) {
    throw new Error('La imagen procesada supera 5 MB. Prueba con una imagen más pequeña.')
  }
}

export function validateImageHeader(bytes: Uint8Array, size: number): ImageMime {
  validateImageInputSize(size)
  const mime = detectImageMime(bytes)
  if (!mime) {
    throw new Error('Formato no admitido. Usa JPG, PNG, WebP o GIF.')
  }
  if (mime === 'image/gif' && bytes.length < 13) {
    throw new Error('El archivo GIF está incompleto o dañado.')
  }
  return mime
}

export function readImageDimensions(
  bytes: Uint8Array,
  mime: ImageMime,
): ImageDimensions {
  const dimensions =
    mime === 'image/jpeg'
      ? jpegDimensions(bytes)
      : mime === 'image/png'
        ? pngDimensions(bytes)
        : mime === 'image/webp'
          ? webpDimensions(bytes)
          : gifDimensions(bytes)
  if (!dimensions || dimensions.width < 1 || dimensions.height < 1) {
    throw new Error('No se pudieron leer las dimensiones de la imagen.')
  }
  return dimensions
}

export function validateImageDimensions(dimensions: ImageDimensions): void {
  if (dimensions.width * dimensions.height > MAX_IMAGE_PIXELS) {
    throw new Error('La imagen supera 40 megapíxeles y no se puede procesar con seguridad.')
  }
}

export function containsExifMetadata(bytes: Uint8Array, mime: string): boolean {
  if (mime === 'image/jpeg') return jpegHasExif(bytes)
  if (mime === 'image/png') return pngHasExif(bytes)
  if (mime === 'image/webp') return webpHasExif(bytes)
  return false
}

function pngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24 || ascii(bytes, 12, 4) !== 'IHDR') return null
  return {
    width:
      bytes[16] * 0x1000000 +
      (bytes[17] << 16) +
      (bytes[18] << 8) +
      bytes[19],
    height:
      bytes[20] * 0x1000000 +
      (bytes[21] << 16) +
      (bytes[22] << 8) +
      bytes[23],
  }
}

function gifDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10) return null
  return {
    width: bytes[6] | (bytes[7] << 8),
    height: bytes[8] | (bytes[9] << 8),
  }
}

function jpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let offset = 2
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1
    if (offset >= bytes.length) return null
    const marker = bytes[offset]
    offset += 1
    if (marker === 0xd9 || marker === 0xda) return null
    if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue
    if (offset + 2 > bytes.length) return null
    const length = (bytes[offset] << 8) | bytes[offset + 1]
    if (length < 2 || offset + length > bytes.length) return null
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      if (length < 7) return null
      return {
        height: (bytes[offset + 3] << 8) | bytes[offset + 4],
        width: (bytes[offset + 5] << 8) | bytes[offset + 6],
      }
    }
    offset += length
  }
  return null
}

function webpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 20 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') {
    return null
  }
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const chunk = ascii(bytes, offset, 4)
    const length =
      bytes[offset + 4] |
      (bytes[offset + 5] << 8) |
      (bytes[offset + 6] << 16) |
      (bytes[offset + 7] << 24)
    const data = offset + 8
    if (length < 0 || data + length > bytes.length) return null
    if (chunk === 'VP8X' && length >= 10) {
      return {
        width: 1 + readUint24LE(bytes, data + 4),
        height: 1 + readUint24LE(bytes, data + 7),
      }
    }
    if (chunk === 'VP8L' && length >= 5 && bytes[data] === 0x2f) {
      return {
        width: 1 + bytes[data + 1] + ((bytes[data + 2] & 0x3f) << 8),
        height:
          1 +
          ((bytes[data + 2] & 0xc0) >> 6) +
          (bytes[data + 3] << 2) +
          ((bytes[data + 4] & 0x0f) << 10),
      }
    }
    if (
      chunk === 'VP8 ' &&
      length >= 10 &&
      bytes[data + 3] === 0x9d &&
      bytes[data + 4] === 0x01 &&
      bytes[data + 5] === 0x2a
    ) {
      return {
        width: (bytes[data + 6] | (bytes[data + 7] << 8)) & 0x3fff,
        height: (bytes[data + 8] | (bytes[data + 9] << 8)) & 0x3fff,
      }
    }
    offset = data + length + (length % 2)
  }
  return null
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)
}

function jpegHasExif(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false
  let offset = 2
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    while (bytes[offset] === 0xff) offset += 1
    const marker = bytes[offset]
    offset += 1
    if (marker === 0xda || marker === 0xd9) return false
    if (offset + 2 > bytes.length) return false
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1]
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return false
    if (
      marker === 0xe1 &&
      ascii(bytes, offset + 2, 6) === 'Exif\u0000\u0000'
    ) {
      return true
    }
    offset += segmentLength
  }
  return false
}

function pngHasExif(bytes: Uint8Array): boolean {
  if (ascii(bytes, 0, 8) !== '\x89PNG\r\n\x1a\n') return false
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const length =
      bytes[offset] * 0x1000000 +
      (bytes[offset + 1] << 16) +
      (bytes[offset + 2] << 8) +
      bytes[offset + 3]
    const chunk = ascii(bytes, offset + 4, 4)
    if (chunk === 'eXIf') return true
    if (chunk === 'IEND' || offset + 12 + length > bytes.length) return false
    offset += 12 + length
  }
  return false
}

function webpHasExif(bytes: Uint8Array): boolean {
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return false
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const chunk = ascii(bytes, offset, 4)
    const length =
      bytes[offset + 4] |
      (bytes[offset + 5] << 8) |
      (bytes[offset + 6] << 16) |
      (bytes[offset + 7] << 24)
    if (chunk === 'EXIF') return true
    if (length < 0 || offset + 8 + length > bytes.length) return false
    offset += 8 + length + (length % 2)
  }
  return false
}
