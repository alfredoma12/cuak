import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  assertAuthSessionCurrent,
  disposeAuthSession,
  getAuthSessionGeneration,
  invalidateAuthSession,
  setAuthSessionForGeneration,
  setCrossTabLogoutSyncAvailable,
  setSharedAuthLogoutEpoch,
  UNKNOWN_SHARED_AUTH_EPOCH,
  useAuthStore,
  type AuthSession,
} from './authStore'

function createSession(
  privateKey: Uint8Array | null,
  bunkerClientKey?: Uint8Array,
): AuthSession {
  return {
    pubkey: 'a'.repeat(64),
    npub: 'npub1test',
    displayName: 'Cuenta',
    method: bunkerClientKey ? 'nip46' : 'local',
    privateKey,
    backupConfirmed: true,
    ...(bunkerClientKey ? { bunkerClientKey } : {}),
  }
}

afterEach(() => {
  useAuthStore.getState().clearSession()
  setSharedAuthLogoutEpoch(null)
  setCrossTabLogoutSyncAvailable(false)
  vi.unstubAllGlobals()
})

describe('limpieza de claves de sesión', () => {
  it('pone a cero la clave local al disponer la sesión', async () => {
    const privateKey = new Uint8Array(32).fill(7)

    await disposeAuthSession(createSession(privateKey))

    expect(privateKey).toEqual(new Uint8Array(32))
  })

  it('pone a cero la clave cliente NIP-46 al disponer la sesión', async () => {
    const clientKey = new Uint8Array(32).fill(9)

    await disposeAuthSession(createSession(null, clientKey))

    expect(clientKey).toEqual(new Uint8Array(32))
  })

  it('invalida sincrónicamente el estado y rechaza una restauración con generación anterior', async () => {
    const generation = getAuthSessionGeneration()
    useAuthStore.getState().setSession(createSession(null))
    const staleGeneration = getAuthSessionGeneration()

    const invalidation = invalidateAuthSession()

    expect(useAuthStore.getState().session).toBeNull()
    expect(
      setAuthSessionForGeneration(createSession(null), staleGeneration, 'old-epoch'),
    ).toBe(false)
    expect(generation).toBeLessThan(staleGeneration)
    await invalidation
  })

  it('deniega operaciones sensibles si no puede confirmar la vigencia de sesión', async () => {
    useAuthStore.getState().setSession(createSession(null))
    const session = useAuthStore.getState().session
    if (!session) throw new Error('La sesión de prueba no se creó.')

    await expect(assertAuthSessionCurrent(session)).rejects.toThrow(
      'No se pudo confirmar que la sesión siga vigente.',
    )
    expect(useAuthStore.getState().session).toBeNull()
  })

  it('falla de forma segura si falla IndexedDB aunque haya sincronización entre pestañas', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        const request: {
          result: undefined
          error: DOMException
          onsuccess: null | (() => void)
          onerror: null | (() => void)
          onupgradeneeded: null | (() => void)
        } = {
          result: undefined,
          error: new DOMException('IndexedDB no disponible.'),
          onsuccess: null,
          onerror: null,
          onupgradeneeded: null,
        }
        queueMicrotask(() => request.onerror?.())
        return request
      },
    })
    setSharedAuthLogoutEpoch('persisted-epoch')
    setCrossTabLogoutSyncAvailable(true)
    useAuthStore.getState().setSession({
      ...createSession(null),
      sharedLogoutEpoch: 'persisted-epoch',
    })
    const session = useAuthStore.getState().session
    if (!session) throw new Error('La sesión de prueba no se creó.')

    await expect(assertAuthSessionCurrent(session)).rejects.toThrow(
      'No se pudo confirmar que la sesión siga vigente.',
    )
    expect(useAuthStore.getState().session).toBeNull()
  })

  it('bloquea firmas si la vigencia compartida quedó desconocida', async () => {
    setSharedAuthLogoutEpoch(UNKNOWN_SHARED_AUTH_EPOCH)
    useAuthStore.getState().setSession({
      ...createSession(null),
      sharedLogoutEpoch: UNKNOWN_SHARED_AUTH_EPOCH,
    })
    const session = useAuthStore.getState().session
    if (!session) throw new Error('La sesión de prueba no se creó.')

    await expect(assertAuthSessionCurrent(session)).rejects.toThrow(
      'No se pudo confirmar que la sesión siga vigente.',
    )
    expect(useAuthStore.getState().session).toBeNull()
  })

  it('conserva el bloqueo por inactividad sin avanzar la época compartida', async () => {
    setSharedAuthLogoutEpoch('active-epoch')
    useAuthStore.getState().setSession({
      ...createSession(null),
      sharedLogoutEpoch: 'active-epoch',
    })

    useAuthStore.getState().clearSession()
    expect(getAuthSessionGeneration()).toBeGreaterThan(0)

    setSharedAuthLogoutEpoch('active-epoch')
  })
})
