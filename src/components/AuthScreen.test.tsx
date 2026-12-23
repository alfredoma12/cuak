import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AuthScreen,
  isNip46ConnectionCancelled,
  readFormInput,
} from './AuthScreen'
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
  it('captura FormData mientras currentTarget sigue apuntando al formulario', async () => {
    const form = { tagName: 'FORM' } as HTMLFormElement
    const values = new Map([['password', 'password del usuario']])
    let activeForm: HTMLFormElement | null = form
    let receivedForm: HTMLFormElement | null = null
    vi.stubGlobal(
      'FormData',
      class {
        constructor(target: HTMLFormElement) {
          receivedForm = target
        }

        get(name: string) {
          return values.get(name) ?? null
        }
      },
    )
    const event = {
      get currentTarget() {
        if (!activeForm) throw new Error('currentTarget ya no está disponible.')
        return activeForm
      },
    }

    const input = readFormInput(event, 'password')
    activeForm = null
    await Promise.resolve()

    expect(input).toBe('password del usuario')
    expect(receivedForm).toBe(form)
  })

  it('detecta cancelación antes y durante una conexión NIP-46', () => {
    const before = new AbortController()
    expect(isNip46ConnectionCancelled(before.signal)).toBe(false)
    before.abort()
    expect(isNip46ConnectionCancelled(before.signal)).toBe(true)

    const whilePending = new AbortController()
    expect(isNip46ConnectionCancelled(whilePending.signal)).toBe(false)
    whilePending.abort()
    expect(isNip46ConnectionCancelled(whilePending.signal)).toBe(true)
  })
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

  it('avisa cuando una app instalada no tiene una cuenta local y deja visible la opción de clave', () => {
    vi.stubGlobal('localStorage', createStorage())
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: true }),
    })
    vi.stubGlobal('navigator', {
      userAgent: 'iPhone',
      standalone: true,
    })

    const markup = renderToString(<AuthScreen onExplore={() => undefined} />)

    expect(markup).toContain(
      'Esta app instalada no comparte la cuenta del navegador. Entra con tu clave respaldada.',
    )
    expect(markup).toContain('Ya tengo una clave')
  })
})
