import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchEventEngagements } from '../lib/nostr/events'
import { useAuthStore } from '../store/authStore'
import { useRelayStore } from '../store/relayStore'

export function useEngagements(eventIds: string[]) {
  const relays = useRelayStore((state) => state.readRelays)
  const currentPubkey = useAuthStore((state) => state.session?.pubkey)
  const queryClient = useQueryClient()
  const normalizedIds = useMemo(
    () => [...new Set(eventIds)].filter((id) => /^[0-9a-f]{64}$/i.test(id)).sort(),
    [eventIds],
  )
  const [debouncedIds, setDebouncedIds] = useState<string[]>([])

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedIds(normalizedIds), 300)
    return () => window.clearTimeout(timeout)
  }, [normalizedIds])

  const query = useQuery({
    queryKey: ['nostr-engagements', relays, currentPubkey, debouncedIds],
    queryFn: ({ signal }) =>
      fetchEventEngagements(relays, debouncedIds, currentPubkey, signal),
    enabled: debouncedIds.length > 0 && relays.length > 0,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: 1,
  })

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['nostr-engagements', relays] }),
    [queryClient, relays],
  )

  return { ...query, engagements: query.data ?? {}, refresh }
}
