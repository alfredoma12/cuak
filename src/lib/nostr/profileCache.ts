import type { Event } from 'nostr-tools/pure'
import { isValidSignedEvent } from './validation'

export interface CachedProfile {
  profile: Record<string, unknown> | null
  fetchedAt: number
  event?: Event
}

const DATABASE_NAME = 'cuak-public-profiles'
const DATABASE_VERSION = 1
const STORE_NAME = 'profiles'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(request.error ?? new Error('No se pudo abrir la caché de perfiles.'))
    request.onblocked = () => reject(new Error('La caché de perfiles está bloqueada.'))
  })
}

function isValidProfileEvent(value: unknown, pubkey: string): value is Event {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.id === 'string' &&
    /^[0-9a-f]{64}$/i.test(candidate.id) &&
    candidate.pubkey === pubkey &&
    candidate.kind === 0 &&
    typeof candidate.created_at === 'number' &&
    Number.isSafeInteger(candidate.created_at) &&
    Array.isArray(candidate.tags) &&
    candidate.tags.every((tag) =>
      Array.isArray(tag) && tag.every((part) => typeof part === 'string'),
    ) &&
    typeof candidate.content === 'string' &&
    typeof candidate.sig === 'string' &&
    isValidSignedEvent(value as Event)
  )
}

function parseProfileContent(event: Event): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(event.content)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  } catch {
    return null
  }
}

export async function readCachedProfiles(
  pubkeys: string[],
): Promise<Record<string, CachedProfile>> {
  if (pubkeys.length === 0) return {}
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const store = transaction.objectStore(STORE_NAME)
      const profiles: Record<string, CachedProfile> = {}
      let pending = pubkeys.length
      for (const pubkey of pubkeys) {
        const request = store.get(pubkey)
        request.onsuccess = () => {
          const value: unknown = request.result
          if (
            typeof value === 'object' &&
            value !== null
          ) {
            const cached = value as Record<string, unknown>
            const fetchedAt = cached.fetchedAt
            if (typeof fetchedAt === 'number' && Number.isFinite(fetchedAt)) {
              const profileEvent = isValidProfileEvent(cached.event, pubkey)
                ? cached.event
                : undefined
              if (profileEvent) {
                const profile = parseProfileContent(profileEvent)
                if (profile) profiles[pubkey] = { profile, fetchedAt, event: profileEvent }
              } else if (cached.profile === null) {
                profiles[pubkey] = { profile: null, fetchedAt }
              }
            }
          }
          pending -= 1
          if (pending === 0) resolve(profiles)
        }
        request.onerror = () =>
          reject(request.error ?? new Error('No se pudo leer la caché de perfiles.'))
      }
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('La lectura de perfiles fue cancelada.'))
    })
  } finally {
    database.close()
  }
}

export async function writeCachedProfiles(
  profiles: Record<string, CachedProfile>,
): Promise<void> {
  const entries = Object.entries(profiles)
  if (entries.length === 0) return
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      const store = transaction.objectStore(STORE_NAME)
      for (const [pubkey, profile] of entries) store.put(profile, pubkey)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('No se pudo guardar la caché de perfiles.'))
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('El guardado de perfiles fue cancelado.'))
    })
  } finally {
    database.close()
  }
}
