import { afterEach, describe, expect, it, vi } from 'vitest'
import { readCachedProfiles, writeCachedProfiles } from './profileCache'

interface FakeRequest {
  result?: unknown
  error?: DOMException
  onsuccess: null | (() => void)
  onerror: null | (() => void)
}

function createFakeIndexedDb() {
  const records = new Map<string, unknown>()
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
          get: (key: string) => FakeRequest
          put: (value: unknown, key: string) => void
        }
      } = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => ({
          get: (key) => {
            const request: FakeRequest = {
              result: records.get(key),
              error: undefined,
              onsuccess: null,
              onerror: null,
            }
            queueMicrotask(() => request.onsuccess?.())
            return request
          },
          put: (value, key) => records.set(key, value),
        }),
      }
      queueMicrotask(() => transaction.oncomplete?.())
      return transaction
    },
  }
  return {
    records,
    factory: {
      open: () => {
        const request: FakeRequest & { onupgradeneeded: null | (() => void) } = {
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
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('caché persistente de perfiles', () => {
  it('guarda y recupera perfiles públicos por clave', async () => {
    const fake = createFakeIndexedDb()
    vi.stubGlobal('indexedDB', fake.factory)
    const pubkey = 'a'.repeat(64)
    const cached = {
      profile: { display_name: 'Alfredo' },
      fetchedAt: 123,
    }

    await writeCachedProfiles({ [pubkey]: cached })

    expect(await readCachedProfiles([pubkey])).toEqual({ [pubkey]: cached })
  })
})
