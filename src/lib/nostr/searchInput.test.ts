import { describe, expect, it } from 'vitest'
import {
  neventEncode,
  noteEncode,
  npubEncode,
  nprofileEncode,
} from 'nostr-tools/nip19'
import { detectSearchInput } from './searchInput'

const pubkey = '7e7e9c42a91bfef19fa929e5fda1b72e0ebc1a4c1141673e2794234d86addf4e'
const eventId = 'a'.repeat(64)

describe('detección del tipo de búsqueda', () => {
  it('detecta hashtags, perfiles y eventos en hex o NIP-19', () => {
    expect(detectSearchInput('#Nostr')).toEqual({ type: 'hashtag', tag: 'nostr' })
    expect(detectSearchInput(pubkey)).toEqual({ type: 'profile', pubkey })
    expect(detectSearchInput(npubEncode(pubkey))).toEqual({ type: 'profile', pubkey })
    expect(detectSearchInput(nprofileEncode({ pubkey }))).toEqual({
      type: 'profile',
      pubkey,
    })
    expect(detectSearchInput(noteEncode(eventId))).toEqual({
      type: 'event',
      eventId,
    })
    expect(detectSearchInput(neventEncode({ id: eventId }))).toEqual({
      type: 'event',
      eventId,
    })
  })

  it('detecta NIP-05 y texto libre y nunca trata una nsec como texto', () => {
    const nip05 = ['alice', 'example.com'].join('@')
    expect(detectSearchInput(nip05)).toEqual({
      type: 'nip05',
      identifier: nip05,
    })
    expect(detectSearchInput('café con leche')).toEqual({
      type: 'text',
      query: 'café con leche',
    })
    expect(detectSearchInput('nsec1invalid')).toEqual({
      type: 'invalid',
      message: 'No pegues una llave privada en la búsqueda.',
    })
  })
})
