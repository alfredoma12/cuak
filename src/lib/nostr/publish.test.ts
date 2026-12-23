import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure'
import type { BunkerSigner } from 'nostr-tools/nip46'
import { useAuthStore, type AuthSession } from '../../store/authStore'
import { sendSignedEvent, signEvent } from './publish'
import { UNKNOWN_SHARED_AUTH_EPOCH } from '../../store/authStore'

const mocks = vi.hoisted(() => ({
  readSharedAuthLogoutEpoch: vi.fn<() => Promise<string>>(),
  publish: vi.fn(),
}))

vi.mock('../auth/sessionPersistence', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../auth/sessionPersistence')>()
  return {
    ...actual,
    readSharedAuthLogoutEpoch: mocks.readSharedAuthLogoutEpoch,
  }
})

vi.mock('./pool', () => ({
  nostrPool: { publish: mocks.publish },
}))

const epoch = 'current-logout-epoch'
const privateKey = Uint8Array.from({ length: 32 }, (_, index) => index + 1)
const template = {
  kind: 1,
  created_at: 1_700_000_000,
  tags: [],
  content: 'Test post',
}
const signedEvent = finalizeEvent(template, privateKey)

function installSession(overrides: Partial<AuthSession> = {}): AuthSession {
  const session: AuthSession = {
    pubkey: getPublicKey(privateKey),
    npub: 'npub1test',
    displayName: 'Test',
    method: 'local',
    privateKey: Uint8Array.from(privateKey),
    backupConfirmed: true,
    sharedLogoutEpoch: epoch,
    ...overrides,
  }
  useAuthStore.getState().setSession(session)
  const active = useAuthStore.getState().session
  if (!active) throw new Error('Test session was not installed.')
  return active
}

beforeEach(() => {
  mocks.readSharedAuthLogoutEpoch.mockResolvedValue(epoch)
  mocks.publish.mockReturnValue([Promise.resolve('OK')])
})

afterEach(() => {
  useAuthStore.getState().clearSession()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('vigencia de sesión al firmar y publicar', () => {
  it('sigue firmando con una clave local cuando la sesión está vigente', async () => {
    const session = installSession()

    await expect(signEvent(session, template)).resolves.toMatchObject({
      pubkey: session.pubkey,
      content: template.content,
    })
  })

  it('sigue firmando mediante NIP-07 cuando la sesión está vigente', async () => {
    const signer = vi.fn().mockResolvedValue(signedEvent)
    vi.stubGlobal('window', { nostr: { signEvent: signer } })
    const session = installSession({
      method: 'nip07',
      privateKey: null,
    })

    await expect(signEvent(session, template)).resolves.toEqual(signedEvent)
    expect(signer).toHaveBeenCalledOnce()
  })

  it('sigue firmando mediante NIP-46 cuando la sesión está vigente', async () => {
    const signer = vi.fn().mockResolvedValue(signedEvent)
    const session = installSession({
      method: 'nip46',
      privateKey: null,
      bunkerSigner: { signEvent: signer } as unknown as BunkerSigner,
    })

    await expect(signEvent(session, template)).resolves.toEqual(signedEvent)
    expect(signer).toHaveBeenCalledOnce()
  })

  it('no envía el evento si el logout ocurrió antes de publicar', async () => {
    const session = installSession()
    mocks.readSharedAuthLogoutEpoch.mockResolvedValue('newer-logout-epoch')

    await expect(
      sendSignedEvent(['wss://relay.example'], signedEvent, session),
    ).rejects.toThrow('No se pudo confirmar que la sesión siga vigente.')
    expect(mocks.publish).not.toHaveBeenCalled()
    expect(useAuthStore.getState().session).toBeNull()
  })

  it('rechaza firma y publicación si la vigencia es desconocida', async () => {
    const session = installSession({
      sharedLogoutEpoch: UNKNOWN_SHARED_AUTH_EPOCH,
    })

    await expect(signEvent(session, template)).rejects.toThrow(
      'No se pudo confirmar que la sesión siga vigente.',
    )
    await expect(
      sendSignedEvent(['wss://relay.example'], signedEvent, session),
    ).rejects.toThrow('No se pudo confirmar que la sesión siga vigente.')
    expect(mocks.publish).not.toHaveBeenCalled()
  })
})
