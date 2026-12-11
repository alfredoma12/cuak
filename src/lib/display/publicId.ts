import { npubEncode } from 'nostr-tools/nip19'

export function encodePublicId(pubkey: string): string {
  return npubEncode(pubkey)
}

export function abbreviatePublicId(npub: string): string {
  return `${npub.slice(0, 10)}…${npub.slice(-6)}`
}

export function shortPublicId(pubkey: string): string {
  return abbreviatePublicId(encodePublicId(pubkey))
}
