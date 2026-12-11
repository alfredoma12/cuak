import { decode } from 'nostr-tools/nip19'

interface OfficialAccountConfig {
  npub: string
  name: string
  description: string
}

export const OFFICIAL_ACCOUNT: OfficialAccountConfig = {
  npub: '',
  name: 'CuakOficial',
  description: 'Cuenta oficial con novedades de Cuak.',
} as const

export function getOfficialPubkey(): string | null {
  if (!OFFICIAL_ACCOUNT.npub) return null
  try {
    const decoded = decode(OFFICIAL_ACCOUNT.npub)
    return decoded.type === 'npub' && /^[0-9a-f]{64}$/i.test(decoded.data)
      ? decoded.data.toLowerCase()
      : null
  } catch {
    return null
  }
}
