import { decode } from 'nostr-tools/nip19'

interface OfficialAccountConfig {
  npub: string
  pubkey: string | null
  name: string
  description: string
}

const OFFICIAL_NPUB =
  'npub15vu3450fmtv240r6ux8qwkjsusnwcmhelpj9h2gd5xsar43drces2w3xrs'
const OFFICIAL_PUBKEY =
  'a3391ad1e9dad8aabc7ae18e075a50e426ec6ef9f8645ba90da1a1d1d62d1e33'

function decodeOfficialPubkey(npub: string): string | null {
  try {
    const decoded = decode(npub)
    if (decoded.type !== 'npub' || !/^[0-9a-f]{64}$/i.test(decoded.data)) {
      return null
    }
    const pubkey = decoded.data.toLowerCase()
    return pubkey === OFFICIAL_PUBKEY ? pubkey : null
  } catch {
    return null
  }
}

export const OFFICIAL_ACCOUNT: OfficialAccountConfig = {
  npub: OFFICIAL_NPUB,
  pubkey: decodeOfficialPubkey(OFFICIAL_NPUB),
  name: 'CuakOficial',
  description: 'Cuenta oficial con novedades de Cuak.',
} as const

export function getOfficialPubkey(): string | null {
  return OFFICIAL_ACCOUNT.pubkey
}

export function isOfficialAccount(pubkey: string): boolean {
  return Boolean(OFFICIAL_ACCOUNT.pubkey && OFFICIAL_ACCOUNT.pubkey === pubkey.toLowerCase())
}
