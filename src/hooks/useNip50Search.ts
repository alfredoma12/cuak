import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import {
  fetchNip50Search,
  type Nip50RelayPlan,
  type SearchResultKind,
} from '../lib/nostr/search'
import { useRelayStore } from '../store/relayStore'
import { useModerationFilter } from './useModeration'

export function useNip50Search(query: string, resultKind: SearchResultKind) {
  const relays = useRelayStore((state) => state.readRelays)
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [discoveredPlan, setDiscoveredPlan] = useState<Nip50RelayPlan | null>(null)

  useEffect(() => {
    const timeout = window.setTimeout(
      () => setDebouncedQuery(query.trim()),
      400,
    )
    return () => window.clearTimeout(timeout)
  }, [query])

  useEffect(() => {
    setDiscoveredPlan(null)
  }, [debouncedQuery, relays, resultKind])

  const search = useQuery({
    queryKey: ['nostr-nip50-search', relays, debouncedQuery, resultKind],
    queryFn: ({ signal }) =>
      fetchNip50Search(
        relays,
        debouncedQuery,
        resultKind,
        signal,
        setDiscoveredPlan,
      ),
    enabled: debouncedQuery.length > 0 && relays.length > 0,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: false,
  })
  const moderatedEvents = useModerationFilter(search.data?.events ?? [], undefined, undefined, true)

  return {
    ...search,
    data: search.data
      ? {
          ...search.data,
          events: moderatedEvents,
        }
      : undefined,
    relayPlan: search.data ?? discoveredPlan,
    isDebouncing: query.trim() !== debouncedQuery,
    debouncedQuery,
  }
}
