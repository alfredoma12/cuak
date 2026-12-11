import { describe, expect, it } from 'vitest'
import { shouldEnableNeonGlyphs } from './neonGlyphsSupport'

describe('compatibilidad del fondo NeonGlyphs', () => {
  it('lo desactiva sin WebGL2', () => {
    expect(shouldEnableNeonGlyphs({
      reducedMotion: false,
      hardwareConcurrency: 8,
      webgl2Available: false,
    })).toBe(false)
  })

  it('lo desactiva para movimiento reducido o dispositivos de pocos núcleos', () => {
    expect(shouldEnableNeonGlyphs({
      reducedMotion: true,
      hardwareConcurrency: 8,
      webgl2Available: true,
    })).toBe(false)
    expect(shouldEnableNeonGlyphs({
      reducedMotion: false,
      hardwareConcurrency: 2,
      webgl2Available: true,
    })).toBe(false)
  })
})
