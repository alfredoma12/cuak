import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthScreen } from './AuthScreen'
import { shouldEnableNeonGlyphs } from './NeonGlyphs/neonGlyphsSupport'
import { saveEncryptedVault } from '../lib/auth/vault'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AuthScreen y el fondo WebGL opcional', () => {
  it('renderiza la pantalla de entrada cuando WebGL2 no está disponible', () => {
    expect(shouldEnableNeonGlyphs({
      reducedMotion: false,
      hardwareConcurrency: 8,
      webgl2Available: false,
    })).toBe(false)

    const markup = renderToString(<AuthScreen onExplore={() => undefined} />)
    expect(markup).toContain('Crear cuenta')
    expect(markup).toContain('Ya tengo una clave')
    expect(markup).toContain('Solo explorar')
    expect(markup).not.toContain('Cuenta oficial')
  })

  it('muestra solo el desbloqueo cuando hay una cuenta cifrada guardada', () => {
    vi.stubGlobal('localStorage', createStorage())
    saveEncryptedVault({
      salt: 'salt',
      iv: 'iv',
      ciphertext: 'encrypted',
      pubkey: 'a'.repeat(64),
      displayName: 'Alfredo',
    })

    const markup = renderToString(<AuthScreen onExplore={() => undefined} />)

    expect(markup).toContain('Alfredo')
    expect(markup).toContain('class="auth-unlock"')
    expect(markup).not.toContain('Crear cuenta')
    expect(markup).not.toContain('Ya tengo una clave')
  })
})
