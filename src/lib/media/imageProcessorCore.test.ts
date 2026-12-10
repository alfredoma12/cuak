import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  processImageData,
  type CanvasRenderer,
} from './imageProcessorCore'

afterEach(() => {
  vi.unstubAllGlobals()
})

function jpegFile(width: number, height: number): File {
  return new File(
    [
      Uint8Array.from([
        0xff, 0xd8,
        0xff, 0xc0, 0x00, 0x11,
        0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03,
        0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
      ]),
    ],
    'test.jpg',
    { type: 'image/jpeg' },
  )
}

const cleanJpeg = Uint8Array.from([
  0xff, 0xd8,
  0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46,
  0xff, 0xda,
])

function renderer(encode: CanvasRenderer['encode']): CanvasRenderer {
  return { draw: () => undefined, encode }
}

describe('procesamiento de imágenes', () => {
  it('reintenta como JPEG cuando el canvas devuelve otro formato para WebP', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 100, height: 100, close: vi.fn() })),
    )
    const encode = vi.fn(async (mime: string) =>
      mime === 'image/webp'
        ? new Blob(['unexpected png'], { type: 'image/png' })
        : new Blob([cleanJpeg], { type: 'image/jpeg' }),
    )

    const result = await processImageData(jpegFile(100, 100), 'post', () =>
      renderer(encode),
    )

    expect(result.mime).toBe('image/jpeg')
    expect(encode.mock.calls.map(([mime]) => mime)).toEqual([
      'image/webp',
      'image/jpeg',
    ])
  })

  it('rechaza más de 40 megapíxeles antes de decodificar', async () => {
    const decode = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)

    await expect(
      processImageData(jpegFile(10_000, 5_000), 'post', () => renderer(vi.fn())),
    ).rejects.toThrow('40 megapíxeles')
    expect(decode).not.toHaveBeenCalled()
  })
})
