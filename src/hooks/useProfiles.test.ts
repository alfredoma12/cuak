import { describe, expect, it } from 'vitest'
import { normalizeProfilePubkeys } from './useProfiles'

describe('claves de perfiles solicitadas', () => {
  it('no descarta perfiles visibles al superar cien claves', () => {
    const pubkeys = Array.from({ length: 150 }, (_, index) =>
      index.toString(16).padStart(64, '0'),
    )
    expect(normalizeProfilePubkeys(pubkeys)).toHaveLength(150)
  })

  it('normaliza mayúsculas y descarta claves públicas inválidas', () => {
    const pubkey = 'A'.repeat(64)
    expect(normalizeProfilePubkeys([pubkey, 'no-es-una-clave'])).toEqual([
      pubkey.toLowerCase(),
    ])
  })
})
