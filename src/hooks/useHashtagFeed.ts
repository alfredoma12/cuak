import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import type { Event } from 'nostr-tools/pure'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MAX_LIVE_EVENTS } from '../config/relays'
import { fetchHashtagPage, subscribeToLiveHashtag } from '../lib/nostr/activity'
import {
  prependFeedEventsToQuery,
  resetInfiniteQueryToFirstPage,
} from '../lib/nostr/feedCache'
import { useRelayStore } from '../store/relayStore'
import { useModerationFilter } from './useModeration'
import { useFilteredPageFill } from './useFilteredPageFill'

function sortAndDedupe(events: Event[]): Event[] {
  const unique = new Map<string, Event>()
  for (const event of events) unique.set(event.id, event)
  return [...unique.values()].sort(
    (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
  )
}

export function useHashtagFeed(value: string) {
  const tag = value.replace(/^#/, '').trim().toLowerCase()
  const relays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const queryKey = useMemo(() => ['hashtag-feed', relays, tag] as const, [relays, tag])
  const [liveEvents, setLiveEvents] = useState<Event[]>([])
  const [liveError, setLiveError] = useState('')
  const liveRef = useRef<Event[]>([])
  const liveIds = useRef(new Set<string>())
  const seenIds = useRef(new Set<string>())
  const relayKey = `${relays.join('|')}|${tag}`

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      fetchHashtagPage(relays, tag, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextUntil,
    maxPages: 6,
    staleTime: 30_000,
    retry: 1,
    enabled: tag.length > 0 && relays.length > 0,
  })

  const rawEvents = useMemo(() => {
    const allEvents = query.data?.pages.flatMap((page) => page.events) ?? []
    return sortAndDedupe(allEvents).slice(0, 200)
  }, [query.data])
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
    liveRef.current = []
    liveIds.current.clear()
    setLiveEvents([])
    setLiveError('')
  }, [relayKey])

  useEffect(() => {
    if (!tag || !query.isSuccess || relays.length === 0) return
    const subscription = subscribeToLiveHashtag(
      relays,
      tag,
      Math.floor(Date.now() / 1000) - 1,
      (event) => {
        if (seenIds.current.has(event.id) || liveIds.current.has(event.id)) return
        const next = sortAndDedupe([...liveRef.current, event]).slice(0, MAX_LIVE_EVENTS)
        liveRef.current = next
        liveIds.current = new Set(next.map((item) => item.id))
        setLiveEvents(next)
      },
      setLiveError,
    )
    return () => subscription.close()
  }, [query.isSuccess, relayKey, relays, tag])

  const loadNewEvents = useCallback(() => {
    const bufferedEvents = liveRef.current
    if (bufferedEvents.length === 0) return
    prependFeedEventsToQuery(queryClient, queryKey, bufferedEvents, 200)
    for (const event of bufferedEvents) seenIds.current.add(event.id)
    liveRef.current = []
    liveIds.current.clear()
    setLiveEvents([])
    setLiveError('')
  }, [queryClient, queryKey])

  const refreshFirstPage = useCallback(async () => {
    resetInfiniteQueryToFirstPage(queryClient, queryKey)
    const result = await query.refetch()
    if (result.isError) throw result.error ?? new Error('No se pudo actualizar el hashtag.')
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
    tag,
  }
}
