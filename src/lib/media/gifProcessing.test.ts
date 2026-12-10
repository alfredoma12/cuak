import { describe, expect, it } from 'vitest'
import { stripGifMetadata } from './gifProcessing'

const customApplication = new TextEncoder().encode('CUSTOM-APP1')
const netscapeApplication = new TextEncoder().encode('NETSCAPE2.0')

function makeGif(frameCount: number): Uint8Array {
  const frame = [
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0,
    2, 2, 0x44, 1, 0,
  ]
  return Uint8Array.from([
    ...new TextEncoder().encode('GIF89a'),
    1, 0, 1, 0, 0, 0, 0,
    0x21, 0xfe, 3, 0x61, 0x62, 0x63, 0,
    0x21, 0xff, 11, ...customApplication, 2, 0x11, 0x22, 0,
    0x21, 0xff, 11, ...netscapeApplication, 3, 1, 0, 0, 0,
    ...Array.from({ length: frameCount }, () => frame).flat(),
    0x3b,
  ])
}

function containsBytes(bytes: Uint8Array, value: Uint8Array): boolean {
  return bytes.some((_, index) =>
    value.every((byte, valueIndex) => bytes[index + valueIndex] === byte),
  )
}

describe('procesamiento de GIF', () => {
  it('elimina comentarios y extensiones de aplicación no Netscape, conservando la animación', () => {
    const result = stripGifMetadata(makeGif(2))

    expect(result.animated).toBe(true)
    expect(result.width).toBe(1)
    expect(result.height).toBe(1)
    expect(containsBytes(result.bytes, new TextEncoder().encode('abc'))).toBe(false)
    expect(containsBytes(result.bytes, customApplication)).toBe(false)
    expect(containsBytes(result.bytes, netscapeApplication)).toBe(true)
    expect(result.bytes.filter((byte) => byte === 0x2c)).toHaveLength(2)
    expect(containsBytes(result.bytes, Uint8Array.from([2, 2, 0x44, 1, 0]))).toBe(true)
  })

  it('reconoce GIF de un solo cuadro', () => {
    expect(stripGifMetadata(makeGif(1)).animated).toBe(false)
  })

  it('rechaza bloques truncados', () => {
    const malformed = makeGif(1).slice(0, -2)
    expect(() => stripGifMetadata(malformed)).toThrow('GIF está incompleto')
  })
})
