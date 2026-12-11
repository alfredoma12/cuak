import { describe, expect, it } from 'vitest'
import { getOfficialPubkey, OFFICIAL_ACCOUNT } from './official'

describe('cuenta oficial', () => {
  it('permanece desactivada mientras no se configure un ID público', () => {
    expect(OFFICIAL_ACCOUNT.npub).toBe('')
    expect(getOfficialPubkey()).toBeNull()
  })
})
