import { useQuery } from '@tanstack/react-query'
import { decode } from 'nostr-tools/nip19'
import { resolveNip05Pubkey } from './useNip05Verification'
import { usePrivacyPreferenceStore } from '../store/privacyPreferenceStore'

function decodeProfileKey(value: string): string | null {
  if (/^[0-9a-f]{64}$/i.test(value)) return value.toLowerCase()
  try {
    const pointer = decode(value)
    if (pointer.type === 'npub') return pointer.data
    if (pointer.type === 'nprofile') return pointer.data.pubkey
  } catch {
    return null
  }
  return null
}

export function useProfileIdentity(identifier: string | undefined) {
  const verifyNip05Automatically = usePrivacyPreferenceStore(
    (state) => state.verifyNip05Automatically,
  )
  return useQuery({
    queryKey: ['profile-identity', identifier, verifyNip05Automatically],
    queryFn: async ({ signal }) => {
      if (!identifier) throw new Error('No se indicó un perfil.')
      const decoded = decodeProfileKey(identifier)
      if (decoded) return decoded
      if (!identifier.includes('@')) {
        throw new Error('Usa un npub, nprofile, clave hex o identificador NIP-05 válido.')
      }
      if (!verifyNip05Automatically) {
        throw new Error('La resolución NIP-05 está desactivada en Ajustes.')
      }
      const resolved = await resolveNip05Pubkey(identifier, signal)
      if (!resolved) throw new Error('No se pudo verificar ni resolver ese NIP-05.')
      return resolved
    },
    enabled: Boolean(identifier),
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
  })
}
