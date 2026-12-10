import { decode } from 'nostr-tools/nip19'

export type SearchInput =
  | { type: 'hashtag'; tag: string }
  | { type: 'profile'; pubkey: string }
  | { type: 'event'; eventId: string }
  | { type: 'nip05'; identifier: string }
  | { type: 'text'; query: string }
  | { type: 'invalid'; message: string }

const HEX_32_BYTES = /^[0-9a-f]{64}$/i
const BECH32_ENTITY_PREFIX = /^(?:npub|nprofile|note|nevent|nsec|naddr)1/i

export function detectSearchInput(value: string): SearchInput {
  const input = value.trim()
  if (!input) return { type: 'text', query: '' }
  if (/^nsec1/i.test(input)) {
    return {
      type: 'invalid',
      message: 'No pegues una llave privada en la búsqueda.',
    }
  }
  if (HEX_32_BYTES.test(input)) {
    return { type: 'profile', pubkey: input.toLowerCase() }
  }
  if (input.startsWith('#')) {
    const tag = input.slice(1).trim().toLowerCase()
    return /^[\p{L}\p{N}_-]{1,64}$/u.test(tag)
      ? { type: 'hashtag', tag }
      : { type: 'invalid', message: 'Escribe un hashtag válido.' }
  }
  if (BECH32_ENTITY_PREFIX.test(input)) {
    try {
      const decoded = decode(input)
      if (decoded.type === 'npub') {
        return { type: 'profile', pubkey: decoded.data }
      }
      if (decoded.type === 'nprofile') {
        return { type: 'profile', pubkey: decoded.data.pubkey }
      }
      if (decoded.type === 'note') {
        return { type: 'event', eventId: decoded.data }
      }
      if (decoded.type === 'nevent') {
        return { type: 'event', eventId: decoded.data.id }
      }
      return {
        type: 'invalid',
        message: 'Este tipo de identificador Nostr no se puede buscar aquí.',
      }
    } catch {
      return {
        type: 'invalid',
        message: 'El identificador Nostr no es válido.',
      }
    }
  }
  if (/^[^@\s]+@[^@\s]+$/.test(input)) {
    return { type: 'nip05', identifier: input }
  }
  return { type: 'text', query: input }
}
