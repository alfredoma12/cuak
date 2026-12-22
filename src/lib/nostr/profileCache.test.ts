import { finalizeEvent, type Event } from 'nostr-tools/pure'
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
  it('reconstruye el perfil desde el evento kind 0 firmado', async () => {
    const fake = createFakeIndexedDb()
    vi.stubGlobal('indexedDB', fake.factory)
    const event = finalizeEvent({
      kind: 0,
      created_at: 1,
      tags: [],
      content: JSON.stringify({ name: 'Alfredo' }),
    }, new Uint8Array(32).fill(5))
    const pubkey = event.pubkey
    const cached = {
      profile: { name: 'Perfil manipulado' },
      fetchedAt: 123,
      event,
    }

    await writeCachedProfiles({ [pubkey]: cached })

    expect(await readCachedProfiles([pubkey])).toEqual({
      [pubkey]: {
        profile: { name: 'Alfredo' },
        fetchedAt: 123,
        event,
      },
    })
  })

  it('descarta metadatos asociados a un evento kind 0 con firma inválida', async () => {
    const fake = createFakeIndexedDb()
    vi.stubGlobal('indexedDB', fake.factory)
    const signed = finalizeEvent({
      kind: 0,
      created_at: 1,
      tags: [],
      content: JSON.stringify({ name: 'Alfredo' }),
    }, new Uint8Array(32).fill(5))
    const forged: Event = {
      id: signed.id,
      pubkey: signed.pubkey,
      created_at: signed.created_at,
      kind: signed.kind,
      tags: signed.tags.map((tag) => [...tag]),
      content: JSON.stringify({ name: 'Perfil falsificado' }),
      sig: signed.sig,
    }
    fake.records.set(signed.pubkey, {
      profile: { name: 'Perfil falsificado' },
      fetchedAt: 123,
      event: forged,
    })

    expect(await readCachedProfiles([signed.pubkey])).toEqual({})
  })
})
