const STORAGE_KEY = 'cuak.encrypted-key'
const PBKDF2_ITERATIONS = 600_000

export interface EncryptedVault {
  salt: string
  iv: string
  ciphertext: string
  pubkey?: string
  displayName?: string
}

export interface VaultPayload {
  privateKey: Uint8Array
  pubkey: string
  displayName: string
  backupConfirmed: boolean
}

interface SerializedVaultPayload {
  privateKey: string
  pubkey: string
  displayName: string
  backupConfirmed: boolean
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.length)
  copy.set(bytes)
  return copy.buffer
}

async function deriveEncryptionKey(
  password: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(new TextEncoder().encode(password)),
    'PBKDF2',
    false,
    ['deriveKey'],
  )

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptVaultPayload(
  payload: VaultPayload,
  password: string,
): Promise<EncryptedVault> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveEncryptionKey(password, salt)
  const serializedPayload: SerializedVaultPayload = {
    privateKey: toBase64(payload.privateKey),
    pubkey: payload.pubkey,
    displayName: payload.displayName,
    backupConfirmed: payload.backupConfirmed,
  }
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(serializedPayload))
  let plaintextBuffer: ArrayBuffer | undefined
  try {
    plaintextBuffer = toArrayBuffer(plaintextBytes)
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      plaintextBuffer,
    )

    return {
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext)),
      pubkey: payload.pubkey,
      displayName: payload.displayName,
    }
  } finally {
    plaintextBytes.fill(0)
    if (plaintextBuffer) new Uint8Array(plaintextBuffer).fill(0)
  }
}

export async function decryptVaultPayload(
  vault: EncryptedVault,
  password: string,
): Promise<VaultPayload> {
  const key = await deriveEncryptionKey(password, fromBase64(vault.salt))
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(fromBase64(vault.iv)) },
    key,
    toArrayBuffer(fromBase64(vault.ciphertext)),
  )
  const plaintextBytes = new Uint8Array(plaintext)
  try {
    let candidate: unknown
    try {
      candidate = JSON.parse(new TextDecoder().decode(plaintextBytes))
    } catch {
      throw new Error('La llave cifrada no contiene datos válidos.')
    }

    if (
      typeof candidate !== 'object' ||
      candidate === null ||
      !('privateKey' in candidate) ||
      typeof candidate.privateKey !== 'string' ||
      !('pubkey' in candidate) ||
      typeof candidate.pubkey !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(candidate.pubkey) ||
      !('displayName' in candidate) ||
      typeof candidate.displayName !== 'string' ||
      !('backupConfirmed' in candidate) ||
      typeof candidate.backupConfirmed !== 'boolean'
    ) {
      throw new Error('La llave cifrada no contiene datos válidos.')
    }

    const privateKey = fromBase64(candidate.privateKey)
    if (privateKey.length !== 32) {
      privateKey.fill(0)
      throw new Error('La llave privada cifrada tiene un formato no válido.')
    }

    return {
      privateKey,
      pubkey: candidate.pubkey,
      displayName: candidate.displayName,
      backupConfirmed: candidate.backupConfirmed,
    }
  } finally {
    plaintextBytes.fill(0)
  }
}

export function readEncryptedVault(): EncryptedVault | null {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (!stored) return null

  let candidate: unknown
  try {
    candidate = JSON.parse(stored)
  } catch {
    throw new Error('El respaldo cifrado guardado está dañado o no es válido.')
  }

  if (
    typeof candidate !== 'object' ||
    candidate === null ||
    !('salt' in candidate) ||
    typeof candidate.salt !== 'string' ||
    !('iv' in candidate) ||
    typeof candidate.iv !== 'string' ||
    !('ciphertext' in candidate) ||
    typeof candidate.ciphertext !== 'string' ||
    ('pubkey' in candidate &&
      (typeof candidate.pubkey !== 'string' ||
        !/^[0-9a-f]{64}$/i.test(candidate.pubkey))) ||
    ('displayName' in candidate && typeof candidate.displayName !== 'string') ||
    Object.keys(candidate).some(
      (key) => !['salt', 'iv', 'ciphertext', 'pubkey', 'displayName'].includes(key),
    )
  ) {
    throw new Error('El respaldo cifrado guardado tiene un formato no válido.')
  }

  return candidate as EncryptedVault
}

export function saveEncryptedVault(vault: EncryptedVault): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(vault))
}

export function removeEncryptedVault(): void {
  localStorage.removeItem(STORAGE_KEY)
}
