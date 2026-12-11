import { describe, expect, it } from 'vitest'
import { decode } from 'nostr-tools/nip19'
import {
  getOfficialPubkey,
  isOfficialAccount,
  OFFICIAL_ACCOUNT,
} from './official'

describe('cuenta oficial', () => {
  it('decodifica el ID configurado a la pubkey hex y activa la insignia', () => {
    expect(OFFICIAL_ACCOUNT.npub).toBe(
      'npub15vu3450fmtv240r6ux8qwkjsusnwcmhelpj9h2gd5xsar43drces2w3xrs',
    )
    const decoded = decode(OFFICIAL_ACCOUNT.npub)

    expect(decoded.type).toBe('npub')
    if (decoded.type !== 'npub') throw new Error('El identificador oficial no es npub.')
    expect(decoded.data).toMatch(/^[0-9a-f]{64}$/)
    expect(OFFICIAL_ACCOUNT.pubkey).toBe(decoded.data)
    expect(getOfficialPubkey()).toBe(decoded.data)
    expect(isOfficialAccount(decoded.data)).toBe(true)
    expect(isOfficialAccount('b'.repeat(64))).toBe(false)
  })
})
