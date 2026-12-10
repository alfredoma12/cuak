import { useInfiniteQuery } from '@tanstack/react-query'
import { useRelayStore } from '../store/relayStore'
import { fetchProfileFeedPage } from '../lib/nostr/events'

export type ProfileFeedTab = 'posts' | 'replies' | 'media' | 'likes'

export function useProfileFeed(pubkey: string, tab: ProfileFeedTab) {
  const relays = useRelayStore((state) => state.readRelays)
  return useInfiniteQuery({
    queryKey: ['nostr-profile-feed', relays, pubkey, tab],
    queryFn: ({ pageParam, signal }) =>
      fetchProfileFeedPage(relays, pubkey, tab, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextUntil,
    enabled: Boolean(pubkey && relays.length > 0),
    staleTime: 30_000,
    retry: 1,
  })
}
