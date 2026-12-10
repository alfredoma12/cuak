import { describe, expect, it } from 'vitest'
import {
  containsExifMetadata,
  detectImageMime,
  validateImageHeader,
  validateImageInputSize,
  validateImageOutputSize,
} from './imageValidation'

const jpegHeader = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])
const jpegWithExif = Uint8Array.from([
  0xff, 0xd8,
  0xff, 0xe1, 0x00, 0x0e,
  0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
  0x49, 0x49, 0x2a, 0x00, 0x00, 0x00,
  0xff, 0xda,
])

describe('validación de imágenes', () => {
  it.each([
    [jpegHeader, 'image/jpeg'],
    [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'],
    [Uint8Array.from([...new TextEncoder().encode('RIFF'), 0, 0, 0, 0, ...new TextEncoder().encode('WEBP')]), 'image/webp'],
    [new TextEncoder().encode('GIF89a'), 'image/gif'],
  ])('detecta el formato por magic bytes', (bytes, mime) => {
    expect(detectImageMime(bytes)).toBe(mime)
  })

  it('rechaza SVG y tipos no reconocidos aunque declaren un MIME de imagen', () => {
    expect(detectImageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull()
    expect(() => validateImageHeader(new TextEncoder().encode('<svg/>'), 6)).toThrow('JPG, PNG, WebP o GIF')
  })

  it('aplica los límites de entrada y salida', () => {
    expect(() => validateImageInputSize(10 * 1024 * 1024 + 1)).toThrow('10 MB')
    expect(() => validateImageOutputSize(5 * 1024 * 1024 + 1)).toThrow('5 MB')
    expect(() => validateImageInputSize(10 * 1024 * 1024)).not.toThrow()
    expect(() => validateImageOutputSize(5 * 1024 * 1024)).not.toThrow()
  })

  it('detecta EXIF de origen y confirma que la salida recodificada está limpia', () => {
    const recodedJpegWithoutExif = Uint8Array.from([
      0xff, 0xd8,
      0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46,
      0xff, 0xda,
    ])
    expect(containsExifMetadata(jpegWithExif, 'image/jpeg')).toBe(true)
    expect(containsExifMetadata(recodedJpegWithoutExif, 'image/jpeg')).toBe(false)
  })
})
