import { describe, expect, it } from 'vitest'
import { disposeAuthSession, type AuthSession } from './authStore'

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
})
