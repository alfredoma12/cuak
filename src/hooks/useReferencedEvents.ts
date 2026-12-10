import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchEventsByIds } from '../lib/nostr/events'
import { isValidSignedEvent } from '../lib/nostr/validation'
import { useRelayStore } from '../store/relayStore'

export interface EventReference {
  id: string
  pubkey?: string
}

export function useReferencedEvents(references: EventReference[]) {
  const relays = useRelayStore((state) => state.readRelays)
  const normalizedReferences = references
    .filter((reference) => /^[0-9a-f]{64}$/i.test(reference.id))
    .map((reference) => ({
      id: reference.id.toLowerCase(),
      pubkey:
        reference.pubkey && /^[0-9a-f]{64}$/i.test(reference.pubkey)
          ? reference.pubkey.toLowerCase()
          : '',
    }))
    .sort((a, b) => a.id.localeCompare(b.id) || a.pubkey.localeCompare(b.pubkey))
  const referenceKey = JSON.stringify(normalizedReferences)
  const expectedPubkeys = useMemo(() => {
    const result = new Map<string, Set<string>>()
    for (const reference of normalizedReferences) {
      const id = reference.id.toLowerCase()
      const authors = result.get(id) ?? new Set<string>()
      if (reference.pubkey) {
        authors.add(reference.pubkey.toLowerCase())
      }
      result.set(id, authors)
    }
    return result
  }, [referenceKey])
  const ids = useMemo(
    () => [...expectedPubkeys.keys()].sort(),
    [expectedPubkeys],
  )

  return useQuery({
    queryKey: ['nostr-referenced-events', relays, referenceKey],
    queryFn: async ({ signal }) => {
      const events = await fetchEventsByIds(relays, ids, signal)
      return events.filter(
        (event) => {
          const authors = expectedPubkeys.get(event.id.toLowerCase())
          return (
            Boolean(authors) &&
            isValidSignedEvent(event) &&
            (!authors?.size || authors.has(event.pubkey.toLowerCase()))
          )
        },
      )
    },
    enabled: ids.length > 0 && relays.length > 0,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
  })
}
