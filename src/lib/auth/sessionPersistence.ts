import type { AuthMethod } from '../../store/authStore'
import type { BunkerPointer } from 'nostr-tools/nip46'

const SESSION_HINT_KEY = 'cuak.session-hint'
const DATABASE_NAME = 'cuak-auth'
const STORE_NAME = 'secure-session'
const DATABASE_VERSION = 1
const LOCAL_KEY_RECORD = 'remembered-local-key'
const LOCAL_CIPHER_RECORD = 'remembered-local-cipher'
const REMOTE_KEY_RECORD = 'remote-session-key'
const REMOTE_CIPHER_RECORD = 'remote-session-cipher'

export interface AuthSessionHint {
  method: AuthMethod
  pubkey: string
  displayName: string
}

interface SealedRecord {
  iv: ArrayBuffer
  ciphertext: ArrayBuffer
}

export interface RemoteSessionRecord {
  uri: string
  pubkey: string
  relays: string[]
  clientKey: number[]
  bunkerPointer?: BunkerPointer
}

export interface RestoredRemoteSessionRecord extends Omit<RemoteSessionRecord, 'clientKey'> {
  clientKey: Uint8Array
}

function isAuthMethod(value: unknown): value is AuthMethod {
  return value === 'local' || value === 'nip07' || value === 'nip46'
}

function isBunkerPointer(value: unknown): value is BunkerPointer {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const pointer = value as Record<string, unknown>
  return (
    typeof pointer.pubkey === 'string' &&
    /^[0-9a-f]{64}$/i.test(pointer.pubkey) &&
    Array.isArray(pointer.relays) &&
    pointer.relays.every((relay) => typeof relay === 'string') &&
    (pointer.secret === null || typeof pointer.secret === 'string')
  )
}

export function readAuthSessionHint(): AuthSessionHint | null {
  const raw = localStorage.getItem(SESSION_HINT_KEY)
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (
      typeof value !== 'object' ||
      value === null ||
      !('method' in value) ||
      !isAuthMethod(value.method) ||
      !('pubkey' in value) ||
      typeof value.pubkey !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(value.pubkey) ||
      !('displayName' in value) ||
      typeof value.displayName !== 'string'
    ) return null
    return {
      method: value.method,
      pubkey: value.pubkey.toLowerCase(),
      displayName: value.displayName,
    }
  } catch {
    return null
  }
}

export function saveAuthSessionHint(hint: AuthSessionHint): void {
  localStorage.setItem(SESSION_HINT_KEY, JSON.stringify(hint))
}

export function clearAuthSessionHint(): void {
  localStorage.removeItem(SESSION_HINT_KEY)
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir el almacenamiento seguro.'))
  })
}

async function getRecord<T>(key: string): Promise<T | undefined> {
  const database = await openDatabase()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).get(key)
      request.onsuccess = () => resolve(request.result as T | undefined)
      request.onerror = () => reject(request.error ?? new Error('No se pudo leer el almacenamiento seguro.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('La lectura segura fue cancelada.'))
    })
  } finally {
    database.close()
  }
}

async function writeRecords(records: Array<[string, unknown]>): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      const store = transaction.objectStore(STORE_NAME)
      for (const [key, value] of records) store.put(value, key)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo guardar el almacenamiento seguro.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('El guardado seguro fue cancelado.'))
    })
  } finally {
    database.close()
  }
}

async function deleteRecords(keys: string[]): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      const store = transaction.objectStore(STORE_NAME)
      keys.forEach((key) => store.delete(key))
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo borrar el almacenamiento seguro.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('El borrado seguro fue cancelado.'))
    })
  } finally {
    database.close()
  }
}

async function sealJson(key: CryptoKey, value: unknown): Promise<SealedRecord> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ivBuffer = new Uint8Array(iv.length)
  ivBuffer.set(iv)
  const plaintext = new TextEncoder().encode(JSON.stringify(value))
  let ciphertext: ArrayBuffer
  try {
    ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: ivBuffer.buffer },
      key,
      plaintext,
    )
  } finally {
    plaintext.fill(0)
  }
  return { iv: ivBuffer.buffer, ciphertext }
}

async function unsealJson<T>(key: CryptoKey, sealed: SealedRecord): Promise<T> {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.iv },
    key,
    sealed.ciphertext,
  )
  const bytes = new Uint8Array(plaintext)
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T
  } finally {
    bytes.fill(0)
  }
}

export async function saveRememberedPrivateKey(
  pubkey: string,
  privateKey: Uint8Array,
): Promise<void> {
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  const serializedKey = Array.from(privateKey)
  let sealed: SealedRecord
  try {
    sealed = await sealJson(key, { pubkey, privateKey: serializedKey })
  } finally {
    serializedKey.fill(0)
  }
  await writeRecords([
    [LOCAL_KEY_RECORD, key],
    [LOCAL_CIPHER_RECORD, sealed],
  ])
}

export async function restoreRememberedPrivateKey(
  expectedPubkey: string,
): Promise<Uint8Array | null> {
  const key = await getRecord<CryptoKey>(LOCAL_KEY_RECORD)
  const sealed = await getRecord<SealedRecord>(LOCAL_CIPHER_RECORD)
  if (!key || !sealed) return null
  const value = await unsealJson<unknown>(key, sealed)
  let serializedKey: unknown
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('La sesión guardada no coincide con esta cuenta.')
    }
    const record = value as Record<string, unknown>
    serializedKey = record.privateKey
    if (
      record.pubkey !== expectedPubkey ||
      !Array.isArray(serializedKey) ||
      serializedKey.length !== 32 ||
      serializedKey.some((byte) =>
        !Number.isInteger(byte) || byte < 0 || byte > 255,
      )
    ) {
      throw new Error('La sesión guardada no coincide con esta cuenta.')
    }
    return Uint8Array.from(serializedKey)
  } finally {
    if (Array.isArray(serializedKey)) serializedKey.fill(0)
  }
}

export async function deleteRememberedPrivateKey(): Promise<void> {
  await deleteRecords([LOCAL_KEY_RECORD, LOCAL_CIPHER_RECORD])
}

export async function saveRemoteSession(record: RemoteSessionRecord): Promise<void> {
  let key: CryptoKey
  let sealed: SealedRecord
  try {
    key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )
    sealed = await sealJson(key, record)
  } finally {
    record.clientKey.fill(0)
  }
  await writeRecords([
    [REMOTE_KEY_RECORD, key],
    [REMOTE_CIPHER_RECORD, sealed],
  ])
}

export async function restoreRemoteSession(): Promise<RestoredRemoteSessionRecord | null> {
  const key = await getRecord<CryptoKey>(REMOTE_KEY_RECORD)
  const sealed = await getRecord<SealedRecord>(REMOTE_CIPHER_RECORD)
  if (!key || !sealed) return null
  const decoded = await unsealJson<unknown>(key, sealed)
  let serializedClientKey: unknown
  try {
    if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
      throw new Error('La conexión guardada no es válida.')
    }
    const value = decoded as Record<string, unknown>
    serializedClientKey = value.clientKey
    if (
      typeof value.uri !== 'string' ||
      typeof value.pubkey !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(value.pubkey) ||
      !Array.isArray(value.relays) ||
      !value.relays.every((relay) => typeof relay === 'string') ||
      !Array.isArray(serializedClientKey) ||
      serializedClientKey.length !== 32 ||
      serializedClientKey.some((byte) =>
        !Number.isInteger(byte) || byte < 0 || byte > 255,
      ) ||
      (value.bunkerPointer !== undefined && !isBunkerPointer(value.bunkerPointer))
    ) {
      throw new Error('La conexión guardada no es válida.')
    }
    const record: RestoredRemoteSessionRecord = {
      uri: value.uri,
      pubkey: value.pubkey,
      relays: value.relays,
      clientKey: Uint8Array.from(serializedClientKey),
      ...(value.bunkerPointer === undefined
        ? {}
        : { bunkerPointer: value.bunkerPointer }),
    }
    return record
  } finally {
    if (Array.isArray(serializedClientKey)) serializedClientKey.fill(0)
  }
}

export async function deleteRemoteSession(): Promise<void> {
  await deleteRecords([REMOTE_KEY_RECORD, REMOTE_CIPHER_RECORD])
}

export async function setRemoteSessionPersistence(
  enabled: boolean,
  record?: RemoteSessionRecord,
): Promise<void> {
  if (!enabled) {
    record?.clientKey.fill(0)
    await deleteRemoteSession()
    return
  }
  if (!record) {
    throw new Error('Faltan los datos para guardar la conexión NIP-46.')
  }
  await saveRemoteSession(record)
}

export async function migrateUnrememberedRemoteSession(): Promise<boolean> {
  const [key, cipher] = await Promise.all([
    getRecord<CryptoKey>(REMOTE_KEY_RECORD),
    getRecord<SealedRecord>(REMOTE_CIPHER_RECORD),
  ])
  const hadSavedRecords = key !== undefined || cipher !== undefined
  if (hadSavedRecords) await deleteRemoteSession()
  return hadSavedRecords
}

export async function clearSavedSessionKeys(): Promise<void> {
  await Promise.all([
    deleteRememberedPrivateKey(),
    deleteRemoteSession(),
  ])
}
