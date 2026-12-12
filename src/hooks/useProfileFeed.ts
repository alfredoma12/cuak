import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useRelayStore } from '../store/relayStore'
import { fetchProfileFeedPage } from '../lib/nostr/events'
import { useCallback, useMemo } from 'react'
import { resetInfiniteQueryToFirstPage } from '../lib/nostr/feedCache'
import { fetchRelayList } from '../lib/nostr/nip65'

export type ProfileFeedTab = 'posts' | 'replies' | 'media' | 'likes'

export function useProfileFeed(pubkey: string, tab: ProfileFeedTab) {
  const relays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const queryKey = useMemo(
    () => ['nostr-profile-feed', relays, pubkey, tab] as const,
    [pubkey, relays, tab],
  )
  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam, signal }) => {
      const relayList = await queryClient.fetchQuery({
        queryKey: ['nostr-relay-list', relays, pubkey],
        queryFn: ({ signal: relaySignal }) => fetchRelayList(relays, pubkey, relaySignal),
        staleTime: 10 * 60_000,
        gcTime: 30 * 60_000,
      })
      return fetchProfileFeedPage(relays, pubkey, tab, pageParam, signal, relayList.write)
    },
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextUntil,
    enabled: Boolean(pubkey && relays.length > 0),
    staleTime: 30_000,
    retry: 1,
  })

  const refreshFirstPage = useCallback(async () => {
    resetInfiniteQueryToFirstPage(queryClient, queryKey)
    const result = await query.refetch()
    if (result.isError) throw result.error ?? new Error('No se pudo actualizar el perfil.')
  }, [query.refetch, queryClient, queryKey])

  return { ...query, refreshFirstPage }
}
