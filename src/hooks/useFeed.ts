import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import type { Event } from 'nostr-tools/pure'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MAX_LIVE_EVENTS } from '../config/relays'
import {
  fetchAuthorFeedPage,
  fetchFeedPage,
  subscribeToLiveFeed,
} from '../lib/nostr/events'
import { prependFeedEvents, resetInfiniteQueryToFirstPage } from '../lib/nostr/feedCache'
import { useRelayStore } from '../store/relayStore'
import { useModerationFilter } from './useModeration'
import { useFilteredPageFill } from './useFilteredPageFill'

const locallyPublishedIds = new Set<string>()

export function markLocallyPublishedEvent(id: string) {
  locallyPublishedIds.add(id)
  if (locallyPublishedIds.size > 200) {
    const oldestId = locallyPublishedIds.values().next().value
    if (oldestId) locallyPublishedIds.delete(oldestId)
  }
}

export function forgetLocallyPublishedEvent(id: string) {
  locallyPublishedIds.delete(id)
}

function sortAndDedupe(events: Event[]): Event[] {
  const unique = new Map<string, Event>()
  for (const event of events) unique.set(event.id, event)
  return [...unique.values()].sort(
    (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
  )
}

export function useFeed(options: {
  authors?: string[]
  enabled?: boolean
  scope?: string
} = {}) {
  const relays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const [liveEvents, setLiveEvents] = useState<Event[]>([])
  const [liveError, setLiveError] = useState('')
  const seenIds = useRef(new Set<string>())
  const liveEventsRef = useRef<Event[]>([])
  const liveIds = useRef(new Set<string>())
  const scope = options.scope ?? 'global-feed'
  const enabled = options.enabled ?? true
  const authors = options.authors
  const authorKey = authors?.join('|') ?? ''
  const relayKey = `${relays.join('|')}|${scope}|${authorKey}`
  const queryKey = useMemo(
    () => scope === 'global-feed'
      ? [scope, relays] as const
      : [scope, relays, authors ?? []] as const,
    [authors, relays, scope],
  )

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      authors
        ? fetchAuthorFeedPage(relays, authors, pageParam, signal)
        : fetchFeedPage(relays, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextUntil,
    staleTime: 30_000,
    retry: 1,
    enabled: enabled && relays.length > 0 && (!authors || authors.length > 0),
  })

  const rawEvents = useMemo(
    () => sortAndDedupe(query.data?.pages.flatMap((page) => page.events) ?? []),
    [query.data],
  )
  const events = useModerationFilter(rawEvents)
  const visibleLiveEvents = useModerationFilter(liveEvents)
  const requestNextPage = useFilteredPageFill({
    visibleCount: events.length,
    pageCount: query.data?.pages.length ?? 0,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
    resetKey: relayKey,
  })

  useEffect(() => {
    seenIds.current = new Set(rawEvents.map((event) => event.id))
  }, [rawEvents])

  useEffect(() => {
    liveEventsRef.current = []
    liveIds.current.clear()
    setLiveEvents([])
    setLiveError('')
  }, [relayKey])

  useEffect(() => {
    if (!enabled || !query.isSuccess || relays.length === 0 || (authors && authors.length === 0)) return
    const liveSince = Math.floor(Date.now() / 1000) - 1
    const subscription = subscribeToLiveFeed(
      relays,
      liveSince,
      (event) => {
        if (locallyPublishedIds.has(event.id)) {
          seenIds.current.add(event.id)
          return
        }
        if (seenIds.current.has(event.id) || liveIds.current.has(event.id)) return
        const current = liveEventsRef.current
        if (
          current.length >= MAX_LIVE_EVENTS &&
          event.created_at < (current.at(-1)?.created_at ?? 0)
        ) {
          return
        }
        const next = sortAndDedupe([...current, event]).slice(0, MAX_LIVE_EVENTS)
        liveEventsRef.current = next
        liveIds.current = new Set(next.map((item) => item.id))
        setLiveEvents(next)
      },
      setLiveError,
      authors,
    )
    return () => {
      void subscription.close()
    }
  }, [authors, enabled, query.isSuccess, relayKey])

  const loadNewEvents = useCallback(() => {
    const newEvents = liveEventsRef.current
    if (newEvents.length === 0) return
    prependFeedEvents(queryClient, relays, newEvents, scope, authors)
    for (const event of newEvents) seenIds.current.add(event.id)
    liveEventsRef.current = []
    liveIds.current.clear()
    setLiveEvents([])
    setLiveError('')
  }, [authors, queryClient, relays, scope])

  const refreshFirstPage = useCallback(async () => {
    resetInfiniteQueryToFirstPage(queryClient, queryKey)
    const result = await query.refetch()
    if (result.isError) throw result.error ?? new Error('No se pudo actualizar el feed.')
    loadNewEvents()
    resetInfiniteQueryToFirstPage(queryClient, queryKey)
  }, [loadNewEvents, query.refetch, queryClient, queryKey])

  return {
    ...query,
    fetchNextPage: requestNextPage,
    events,
    liveEvents: visibleLiveEvents,
    liveError,
    loadNewEvents,
    refreshFirstPage,
  }
}
