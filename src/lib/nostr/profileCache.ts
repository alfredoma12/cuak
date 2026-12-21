export interface CachedProfile {
  profile: Record<string, unknown> | null
  fetchedAt: number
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
            value !== null &&
            'profile' in value &&
            (value.profile === null ||
              (typeof value.profile === 'object' && !Array.isArray(value.profile))) &&
            'fetchedAt' in value &&
            typeof value.fetchedAt === 'number' &&
            Number.isFinite(value.fetchedAt)
          ) {
            profiles[pubkey] = {
              profile: value.profile as Record<string, unknown> | null,
              fetchedAt: value.fetchedAt,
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
