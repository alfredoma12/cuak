import { useQuery } from '@tanstack/react-query'
import type { Event } from 'nostr-tools/pure'
import { fetchEventsByFilter } from './events'
import { normalizePublicRelayUrl } from './relayUrl'

export { normalizePublicRelayUrl } from './relayUrl'

export interface RelayList {
  event: Event | null
  read: string[]
  write: string[]
}

export function parseRelayList(event: Event | null): RelayList {
  if (!event || event.kind !== 10002) {
    return { event, read: [], write: [] }
  }
  const read = new Set<string>()
  const write = new Set<string>()
  for (const tag of event.tags) {
    if (tag[0] !== 'r' || !tag[1]) continue
    const relay = normalizePublicRelayUrl(tag[1])
    if (!relay) continue
    const marker = tag[2]
    if (!marker || marker === 'read') read.add(relay)
    if (!marker || marker === 'write') write.add(relay)
  }
  return { event, read: [...read], write: [...write] }
}

export async function fetchRelayList(
  relays: string[],
  pubkey: string,
  signal?: AbortSignal,
): Promise<RelayList> {
  const events = await fetchEventsByFilter(
    relays,
    { kinds: [10002], authors: [pubkey], limit: 20 },
    signal,
  )
  const latest = events
    .filter((event) => event.kind === 10002 && event.pubkey === pubkey)
    .sort((a, b) => b.created_at - a.created_at)[0] ?? null
  return parseRelayList(latest)
}

export function useNip65RelayList(pubkey: string | undefined, relays: string[]) {
  return useQuery({
    queryKey: ['nostr-relay-list', relays, pubkey],
    queryFn: ({ signal }) => {
      if (!pubkey) throw new Error('Se necesita una clave pública para leer NIP-65.')
      return fetchRelayList(relays, pubkey, signal)
    },
    enabled: Boolean(pubkey && relays.length > 0),
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
  })
}
