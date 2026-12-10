import { useQuery } from '@tanstack/react-query'
import { calculateTrendingHashtags, fetchTrendingEvents } from '../lib/nostr/trends'
import { useRelayStore } from '../store/relayStore'
import { usePrivacyPreferenceStore } from '../store/privacyPreferenceStore'
import { useModerationFilter } from './useModeration'

export function useTrends() {
  const relays = useRelayStore((state) => state.readRelays)
  const language = usePrivacyPreferenceStore((state) => state.trendLanguage)
  const eventsQuery = useQuery({
    queryKey: ['nostr-trend-events', relays],
    queryFn: ({ signal }) => fetchTrendingEvents(relays, signal),
    enabled: relays.length > 0,
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    retry: 1,
  })
  const moderatedEvents = useModerationFilter(eventsQuery.data ?? [])

  return {
    ...eventsQuery,
    data: calculateTrendingHashtags(moderatedEvents, language),
  }
}
