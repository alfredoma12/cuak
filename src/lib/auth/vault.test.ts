import { nsecEncode } from 'nostr-tools/nip19'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  decryptVaultPayload,
  encryptVaultPayload,
  saveEncryptedVault,
} from './vault'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('persistencia de la bóveda', () => {
  it('solo guarda ciphertext y borra los buffers plaintext tras cifrar y descifrar', async () => {
    vi.stubGlobal('localStorage', createStorage())
    const privateKey = new Uint8Array(32).fill(7)
    const pubkey = 'a'.repeat(64)
    const password = 'contraseña segura de prueba'
    const plaintextEncrypt = crypto.subtle.encrypt.bind(crypto.subtle)
    let encryptionInput: ArrayBuffer | undefined
    const encryptSpy = vi.spyOn(crypto.subtle, 'encrypt')
    encryptSpy.mockImplementation(async (...args) => {
      encryptionInput = args[2] instanceof ArrayBuffer ? args[2] : undefined
      return plaintextEncrypt(...args)
    })

    const vault = await encryptVaultPayload({
      privateKey,
      pubkey,
      displayName: 'Cuenta',
      backupConfirmed: true,
    }, password)
    encryptSpy.mockRestore()

    expect(encryptionInput).toBeInstanceOf(ArrayBuffer)
    expect(new Uint8Array(encryptionInput!)).toEqual(
      new Uint8Array(encryptionInput!.byteLength),
    )
    saveEncryptedVault(vault)
    const stored = localStorage.getItem('cuak.encrypted-key')
    expect(stored).not.toContain(nsecEncode(privateKey))
    expect(Object.keys(JSON.parse(stored ?? '{}'))).toEqual([
      'salt',
      'iv',
      'ciphertext',
      'pubkey',
      'displayName',
    ])

    const plaintextDecrypt = crypto.subtle.decrypt.bind(crypto.subtle)
    let decryptedBuffer: ArrayBuffer | undefined
    const decryptSpy = vi.spyOn(crypto.subtle, 'decrypt')
    decryptSpy.mockImplementation(async (...args) => {
      const plaintext = await plaintextDecrypt(...args)
      decryptedBuffer = plaintext
      return plaintext
    })

    const restored = await decryptVaultPayload(vault, password)

    expect(restored.privateKey).toEqual(privateKey)
    expect(decryptedBuffer).toBeInstanceOf(ArrayBuffer)
    expect(new Uint8Array(decryptedBuffer!)).toEqual(
      new Uint8Array(decryptedBuffer!.byteLength),
    )
    restored.privateKey.fill(0)
  })
})
