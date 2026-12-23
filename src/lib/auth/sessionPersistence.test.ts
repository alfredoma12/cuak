import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearSavedSessionKeys,
  advanceSharedAuthLogoutEpoch,
  isAuthSessionHintCurrent,
  migrateRemoteSessionPersistence,
  readSharedAuthLogoutEpoch,
  readAuthSessionHint,
  restoreRemoteSession,
  restoreRememberedPrivateKey,
  saveAuthSessionHint,
  saveRemoteSession,
  saveRememberedPrivateKey,
  setRemoteSessionPersistence,
} from './sessionPersistence'
import {
  readEncryptedVault,
  saveEncryptedVault,
} from './vault'
import {
  assertAuthSessionCurrent,
  getAuthSessionGeneration,
  isAuthSessionCurrent,
  setAuthSessionForGeneration,
  setCrossTabLogoutSyncAvailable,
  setSharedAuthLogoutEpoch,
  useAuthStore,
} from '../../store/authStore'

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

function setKeepSessionPreference(value: unknown): void {
  localStorage.setItem(
    'cuak-session-preferences',
    JSON.stringify({
      state: {
        keepSessionOnDevice: value,
        inactivityTimeout: 15,
      },
      version: 0,
    }),
  )
}

function legacyRemoteSession(pubkey: string) {
  return {
    uri: 'bunker://legacy',
    pubkey,
    relays: ['wss://relay.example'],
    clientKey: Array.from({ length: 32 }, (_, index) => index + 1),
  }
}

function observedWipedNumberArray(contexts: unknown[]): boolean {
  return contexts.some(
    (context) =>
      Array.isArray(context) &&
      context.length === 32 &&
      context.every((byte) => byte === 0),
  )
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
    useAuthStore.getState().clearSession()
    setSharedAuthLogoutEpoch(null)
    setCrossTabLogoutSyncAvailable(false)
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
    await saveRemoteSession({
      uri: 'bunker://logout',
      pubkey: '4'.repeat(64),
      relays: ['wss://relay.example'],
      clientKey: Array.from({ length: 32 }, (_, index) => index + 1),
    })
    expect(await restoreRememberedPrivateKey(pubkey)).toEqual(privateKey)
    const storedKey = indexedDbRecords.get('remembered-local-key')
    expect(storedKey).toMatchObject({ extractable: false })
    expect(indexedDbRecords.get('remembered-local-cipher')).toMatchObject({
      iv: expect.any(ArrayBuffer),
      ciphertext: expect.any(ArrayBuffer),
    })
    await clearSavedSessionKeys()
    expect(await restoreRememberedPrivateKey(pubkey)).toBeNull()
    expect(indexedDbRecords.has('remembered-local-key')).toBe(false)
    expect(indexedDbRecords.has('remote-session-key')).toBe(false)
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)
  })

  it('borra el arreglo temporal al restaurar la clave local', async () => {
    const privateKey = Uint8Array.from({ length: 32 }, (_, index) => index)
    const pubkey = 'd'.repeat(64)
    await saveRememberedPrivateKey(pubkey, privateKey)
    const fillSpy = vi.spyOn(Array.prototype, 'fill')

    try {
      expect(await restoreRememberedPrivateKey(pubkey)).toEqual(privateKey)
      expect(observedWipedNumberArray(fillSpy.mock.contexts)).toBe(true)
    } finally {
      fillSpy.mockRestore()
    }
  })

  it('restaura la clave cliente NIP-46 como bytes y borra su copia temporal', async () => {
    const clientBytes = Array.from({ length: 32 }, (_, index) => index + 1)
    const clientKey = Uint8Array.from(clientBytes)
    const record = {
      uri: 'bunker://connection',
      pubkey: 'e'.repeat(64),
      relays: ['wss://relay.example'],
      clientKey: [...clientBytes],
    }
    await saveRemoteSession(record)
    expect(record.clientKey).toEqual(Array.from({ length: 32 }, () => 0))
    expect(indexedDbRecords.get('remote-session-key')).toMatchObject({
      extractable: false,
    })
    expect(indexedDbRecords.get('remote-session-cipher')).toMatchObject({
      iv: expect.any(ArrayBuffer),
      ciphertext: expect.any(ArrayBuffer),
    })
    const fillSpy = vi.spyOn(Array.prototype, 'fill')

    try {
      const restored = await restoreRemoteSession()
      expect(restored?.clientKey).toEqual(clientKey)
      expect(restored?.clientKey).toBeInstanceOf(Uint8Array)
      expect(observedWipedNumberArray(fillSpy.mock.contexts)).toBe(true)
    } finally {
      fillSpy.mockRestore()
    }
  })

  it('borra la copia NIP-46 si falla la generación de la clave de cifrado', async () => {
    const record = {
      uri: 'bunker://connection',
      pubkey: 'f'.repeat(64),
      relays: ['wss://relay.example'],
      clientKey: Array.from({ length: 32 }, (_, index) => index + 1),
    }
    const generateKeySpy = vi.spyOn(crypto.subtle, 'generateKey').mockRejectedValue(
      new Error('No se pudo crear la clave de cifrado.'),
    )

    try {
      await expect(saveRemoteSession(record)).rejects.toThrow(
        'No se pudo crear la clave de cifrado.',
      )
      expect(record.clientKey).toEqual(Array.from({ length: 32 }, () => 0))
    } finally {
      generateKeySpy.mockRestore()
    }
  })

  it('solo conserva la conexión NIP-46 con consentimiento y la elimina al desactivarlo', async () => {
    setKeepSessionPreference(false)
    const optedOutRecord = {
      uri: 'bunker://not-saved',
      pubkey: '3'.repeat(64),
      relays: ['wss://relay.example'],
      clientKey: Array.from({ length: 32 }, (_, index) => index + 1),
    }
    await setRemoteSessionPersistence(false, optedOutRecord)
    expect(optedOutRecord.clientKey).toEqual(Array.from({ length: 32 }, () => 0))
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)

    const savedRecord = {
      uri: 'bunker://saved',
      pubkey: '1'.repeat(64),
      relays: ['wss://relay.example'],
      clientKey: Array.from({ length: 32 }, (_, index) => index + 1),
    }
    setKeepSessionPreference(true)
    await setRemoteSessionPersistence(true, savedRecord)
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(true)
    saveAuthSessionHint({
      method: 'nip46',
      pubkey: savedRecord.pubkey,
      displayName: 'Cuenta',
    })
    await expect(migrateRemoteSessionPersistence()).resolves.toMatchObject({
      removed: false,
      authorized: true,
    })

    const disabledRecord = {
      ...savedRecord,
      clientKey: Array.from({ length: 32 }, (_, index) => index + 1),
    }
    await setRemoteSessionPersistence(false, disabledRecord)

    expect(disabledRecord.clientKey).toEqual(Array.from({ length: 32 }, () => 0))
    expect(indexedDbRecords.has('remote-session-key')).toBe(false)
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)
  })

  it('elimina una conexión antigua aunque la preferencia heredada esté activada', async () => {
    const pubkey = '2'.repeat(64)
    setKeepSessionPreference(true)
    saveAuthSessionHint({ method: 'nip46', pubkey, displayName: 'Cuenta' })
    await saveRememberedPrivateKey('b'.repeat(64), new Uint8Array(32).fill(5))
    const vault = { salt: 'salt', iv: 'iv', ciphertext: 'encrypted' }
    saveEncryptedVault(vault)
    await saveRemoteSession(legacyRemoteSession(pubkey))

    await expect(migrateRemoteSessionPersistence()).resolves.toMatchObject({
      removed: true,
      authorized: false,
    })
    expect(indexedDbRecords.has('remote-session-key')).toBe(false)
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)
    expect(indexedDbRecords.has('remembered-local-key')).toBe(true)
    expect(indexedDbRecords.has('remembered-local-cipher')).toBe(true)
    expect(readEncryptedVault()).toEqual(vault)
  })

  it('elimina una conexión antigua cuando la preferencia heredada está desactivada', async () => {
    setKeepSessionPreference(false)
    await saveRemoteSession(legacyRemoteSession('3'.repeat(64)))

    await expect(migrateRemoteSessionPersistence()).resolves.toMatchObject({
      removed: true,
      authorized: false,
    })
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)
  })

  it('elimina una conexión antigua cuando la preferencia no existe', async () => {
    await saveRemoteSession(legacyRemoteSession('4'.repeat(64)))

    await expect(migrateRemoteSessionPersistence()).resolves.toMatchObject({
      removed: true,
      authorized: false,
    })
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)
  })

  it('elimina una conexión antigua cuando la preferencia es inválida', async () => {
    localStorage.setItem('cuak-session-preferences', '{invalid')
    await saveRemoteSession(legacyRemoteSession('5'.repeat(64)))

    await expect(migrateRemoteSessionPersistence()).resolves.toMatchObject({
      removed: true,
      authorized: false,
    })
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)
  })

  it('solo considera vigente un hint heredado antes de cualquier logout compartido', () => {
    const hint = {
      method: 'nip07' as const,
      pubkey: '6'.repeat(64),
      displayName: 'Cuenta',
    }

    expect(isAuthSessionHintCurrent(hint, 'initial')).toBe(true)
    expect(isAuthSessionHintCurrent(hint, 'a'.repeat(32))).toBe(false)
  })

  it('elimina la conexión si falta la clave cifrada aunque el consentimiento sea válido', async () => {
    const pubkey = '7'.repeat(64)
    setKeepSessionPreference(true)
    saveAuthSessionHint({
      method: 'nip46',
      pubkey,
      displayName: 'Cuenta',
      sharedLogoutEpoch: 'initial',
    })
    await setRemoteSessionPersistence(true, legacyRemoteSession(pubkey))
    indexedDbRecords.delete('remote-session-key')

    await expect(migrateRemoteSessionPersistence()).resolves.toMatchObject({
      removed: true,
      authorized: false,
    })
    expect(indexedDbRecords.has('remote-session-key')).toBe(false)
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)
  })

  it('elimina la conexión si falta el cifrado aunque el consentimiento sea válido', async () => {
    const pubkey = '8'.repeat(64)
    setKeepSessionPreference(true)
    saveAuthSessionHint({
      method: 'nip46',
      pubkey,
      displayName: 'Cuenta',
      sharedLogoutEpoch: 'initial',
    })
    await setRemoteSessionPersistence(true, legacyRemoteSession(pubkey))
    indexedDbRecords.delete('remote-session-cipher')

    await expect(migrateRemoteSessionPersistence()).resolves.toMatchObject({
      removed: true,
      authorized: false,
    })
    expect(indexedDbRecords.has('remote-session-key')).toBe(false)
    expect(indexedDbRecords.has('remote-session-cipher')).toBe(false)
  })

  it('mantiene una época compartida de logout independiente de las claves guardadas', async () => {
    expect(await readSharedAuthLogoutEpoch()).toBe('initial')
    const epoch = await advanceSharedAuthLogoutEpoch()

    expect(epoch).toMatch(/^[0-9a-f]{32}$/)
    expect(await readSharedAuthLogoutEpoch()).toBe(epoch)

    await clearSavedSessionKeys()
    expect(await readSharedAuthLogoutEpoch()).toBe(epoch)
  })

  it('invalida la sesión activa cuando otra pestaña avanza la época compartida', async () => {
    const firstEpoch = await advanceSharedAuthLogoutEpoch()
    const localGeneration = getAuthSessionGeneration()
    expect(
      setAuthSessionForGeneration({
        pubkey: 'a'.repeat(64),
        npub: 'npub1test',
        displayName: 'Cuenta',
        method: 'nip07',
        privateKey: null,
        backupConfirmed: true,
      }, localGeneration, firstEpoch),
    ).toBe(true)
    const session = useAuthStore.getState().session
    if (!session) throw new Error('La sesión de prueba no se creó.')

    await advanceSharedAuthLogoutEpoch()

    expect(await isAuthSessionCurrent(session)).toBe(false)
    await expect(assertAuthSessionCurrent(session)).rejects.toThrow(
      'No se pudo confirmar que la sesión siga vigente.',
    )
    expect(useAuthStore.getState().session).toBeNull()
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
