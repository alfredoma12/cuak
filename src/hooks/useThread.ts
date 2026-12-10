import { useQuery } from '@tanstack/react-query'
import { decode } from 'nostr-tools/nip19'
import { fetchThread } from '../lib/nostr/events'
import { useRelayStore } from '../store/relayStore'

export function decodeEventId(value: string): string {
  if (/^[0-9a-f]{64}$/i.test(value)) return value.toLowerCase()
  const decoded = decode(value)
  if (decoded.type === 'note') return decoded.data
  if (decoded.type === 'nevent') return decoded.data.id
  throw new Error('El enlace no contiene un identificador de nota válido.')
}

export function useThread(encodedId: string | undefined) {
  const relays = useRelayStore((state) => state.readRelays)
  let eventId: string | null = null
  let decodeError = ''
  try {
    if (encodedId) eventId = decodeEventId(encodedId)
  } catch (error) {
    decodeError =
      error instanceof Error ? error.message : 'El identificador de nota no es válido.'
  }

  const query = useQuery({
    queryKey: ['nostr-thread', eventId, relays],
    queryFn: ({ signal }) => {
      if (!eventId) throw new Error(decodeError || 'El enlace no contiene una nota.')
      if (relays.length === 0) throw new Error('Agrega al menos un relay en Ajustes.')
      return fetchThread(relays, eventId, signal)
    },
    enabled: Boolean(eventId),
    staleTime: 30_000,
    retry: 1,
  })

  if (decodeError) {
    return {
      ...query,
      isPending: false,
      isError: true,
      error: new Error(decodeError),
    }
  }
  return query
}
