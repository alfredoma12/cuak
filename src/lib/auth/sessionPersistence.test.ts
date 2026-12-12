import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearSavedSessionKeys,
  readAuthSessionHint,
  restoreRememberedPrivateKey,
  saveAuthSessionHint,
  saveRememberedPrivateKey,
} from './sessionPersistence'
import {
  readEncryptedVault,
  saveEncryptedVault,
} from './vault'
import { useAuthStore } from '../../store/authStore'

interface FakeRequest<T> {
  result?: T
  error?: DOMException
  onsuccess: null | (() => void)
  onerror: null | (() => void)
}

function createFakeIndexedDb() {
  const values = new Map<string, unknown>()
  const database = {
    objectStoreNames: { contains: () => true },
    close: () => undefined,
    transaction: () => {
      const transaction: {
        error: DOMException | null
        oncomplete: null | (() => void)
        onerror: null | (() => void)
        onabort: null | (() => void)
        objectStore: () => {
          get: (key: string) => FakeRequest<unknown>
          put: (value: unknown, key: string) => void
          delete: (key: string) => void
        }
      } = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => ({
          get: (key) => {
            const request: FakeRequest<unknown> = {
              result: values.get(key),
              error: undefined,
              onsuccess: null,
              onerror: null,
            }
            queueMicrotask(() => request.onsuccess?.())
            return request
          },
          put: (value, key) => {
            values.set(key, value)
          },
          delete: (key) => {
            values.delete(key)
          },
        }),
      }
      queueMicrotask(() => transaction.oncomplete?.())
      return transaction
    },
  }
  const factory = {
    open: () => {
      const request: FakeRequest<typeof database> & {
        onupgradeneeded: null | (() => void)
      } = {
        result: database,
        error: undefined,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
      }
      queueMicrotask(() => {
        request.onupgradeneeded?.()
        request.onsuccess?.()
      })
      return request
    },
  }
  return { factory, values }
}

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

describe('persistencia local de sesión', () => {
  let indexedDbRecords: Map<string, unknown>

  beforeEach(() => {
    const fake = createFakeIndexedDb()
    indexedDbRecords = fake.values
    vi.stubGlobal('indexedDB', fake.factory)
    vi.stubGlobal('localStorage', createStorage())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('bloquear la sesión no elimina la bóveda ni el método recordado', () => {
    const vault = { salt: 'salt', iv: 'iv', ciphertext: 'encrypted' }
    saveEncryptedVault(vault)
    saveAuthSessionHint({
      method: 'local',
      pubkey: 'a'.repeat(64),
      displayName: 'Alfredo',
    })

    useAuthStore.getState().clearSession()

    expect(readEncryptedVault()).toEqual(vault)
    expect(readAuthSessionHint()).toEqual({
      method: 'local',
      pubkey: 'a'.repeat(64),
      displayName: 'Alfredo',
    })
  })

  it('guarda una CryptoKey no exportable y la elimina al cerrar sesión', async () => {
    const privateKey = Uint8Array.from({ length: 32 }, (_, index) => index)
    const pubkey = 'b'.repeat(64)
    await saveRememberedPrivateKey(pubkey, privateKey)
    expect(await restoreRememberedPrivateKey(pubkey)).toEqual(privateKey)
    const storedKey = indexedDbRecords.get('remembered-local-key')
    expect(storedKey).toMatchObject({ extractable: false })
    await clearSavedSessionKeys()
    expect(await restoreRememberedPrivateKey(pubkey)).toBeNull()
    expect(indexedDbRecords.has('remembered-local-key')).toBe(false)
  })

  it('permite restaurar la sesión guardada después de bloquearla', async () => {
    const privateKey = Uint8Array.from({ length: 32 }, (_, index) => index)
    const pubkey = 'c'.repeat(64)
    await saveRememberedPrivateKey(pubkey, privateKey)
    saveAuthSessionHint({ method: 'local', pubkey, displayName: 'Alfredo' })

    useAuthStore.getState().clearSession()

    expect(await restoreRememberedPrivateKey(pubkey)).toEqual(privateKey)
    expect(readAuthSessionHint()?.method).toBe('local')
  })
})
