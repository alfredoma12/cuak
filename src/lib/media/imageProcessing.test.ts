import { afterEach, describe, expect, it, vi } from 'vitest'
import { processImageFile } from './imageProcessing'

afterEach(() => {
  vi.unstubAllGlobals()
})

const jpegHeader = Uint8Array.from([
  0xff, 0xd8,
  0xff, 0xc0, 0x00, 0x11,
  0x08, 0x00, 0x64, 0x00, 0x64, 0x03,
  0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
])

describe('fallback de procesamiento en el hilo principal', () => {
  it('procesa la imagen si Worker y OffscreenCanvas no están disponibles', async () => {
    const drawImage = vi.fn()
    const toBlob = vi.fn((callback: BlobCallback, mime: string) => {
      callback(new Blob(['encoded'], { type: mime }))
    })
    vi.stubGlobal('Worker', undefined)
    vi.stubGlobal('OffscreenCanvas', undefined)
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 100, height: 100, close: vi.fn() })),
    )
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage }),
        toBlob,
      }),
    })

    const file = new File([jpegHeader], 'fallback.jpg', { type: 'image/jpeg' })
    const result = await processImageFile(file, 'post')

    expect(result.mime).toBe('image/webp')
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(drawImage).toHaveBeenCalledOnce()
    expect(toBlob).toHaveBeenCalledOnce()
  })
})
