import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Event } from 'nostr-tools/pure'
import { FEED_PAGE_SIZE, MAX_LIVE_EVENTS } from '../config/relays'
import {
  fetchCountryHashtagPage,
  subscribeToLiveCountryHashtags,
} from '../lib/nostr/activity'
import { useRelayStore } from '../store/relayStore'
import { useModerationFilter } from './useModeration'
import { resetInfiniteQueryToFirstPage } from '../lib/nostr/feedCache'
import { useFilteredPageFill } from './useFilteredPageFill'

function sortAndDedupe(events: Event[]) {
  return [...new Map(events.map((event) => [event.id, event])).values()]
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
}

export function useCountryHashtagFeed(tags: string[], enabled: boolean) {
  const relays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const normalizedTags = useMemo(
    () => [...new Set(tags.map((tag) => tag.replace(/^#/, '').trim().toLowerCase()))].sort(),
    [tags],
  )
  const queryKey = useMemo(
    () => ['country-hashtag-feed', relays, normalizedTags] as const,
    [normalizedTags, relays],
  )
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      fetchCountryHashtagPage(relays, normalizedTags, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextUntil,
    maxPages: 6,
    staleTime: 30_000,
    retry: 1,
    enabled: enabled && normalizedTags.length > 0 && relays.length > 0,
  })

  const rawEvents = useMemo(
    () => sortAndDedupe(query.data?.pages.flatMap((page) => page.events) ?? [])
      .slice(0, FEED_PAGE_SIZE * 6),
    [query.data],
  )
  const events = useModerationFilter(rawEvents)
  const requestNextPage = useFilteredPageFill({
    visibleCount: events.length,
    pageCount: query.data?.pages.length ?? 0,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
    resetKey: `${normalizedTags.join('|')}|${relays.join('|')}`,
  })
  const [liveEvents, setLiveEvents] = useState<Event[]>([])
  const [liveError, setLiveError] = useState('')
  const liveRef = useRef<Event[]>([])
  const liveIds = useRef(new Set<string>())
  const seenIds = useRef(new Set<string>())
  const visibleLiveEvents = useModerationFilter(liveEvents)
  const tagsKey = normalizedTags.join('|')

  useEffect(() => {
    seenIds.current = new Set(rawEvents.map((event) => event.id))
  }, [rawEvents])

  useEffect(() => {
    liveRef.current = []
    liveIds.current.clear()
    setLiveError('')
    setLiveEvents([])
  }, [tagsKey, relays.join('|')])

  useEffect(() => {
    if (!enabled || !query.isSuccess || normalizedTags.length === 0) return
    const subscription = subscribeToLiveCountryHashtags(
      relays,
      normalizedTags,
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
  }, [enabled, normalizedTags, query.isSuccess, relays])

  const loadNewEvents = useCallback(() => {
    const bufferedEvents = liveRef.current
    const newEvents = bufferedEvents.filter((event) => !events.some((item) => item.id === event.id))
    if (newEvents.length > 0) {
      queryClient.setQueryData(queryKey, (current: typeof query.data) => {
        if (!current) return current
        const firstPage = current.pages[0]
        if (!firstPage) return current
        const merged = sortAndDedupe([...newEvents, ...firstPage.events])
        return {
          ...current,
          pages: [{ ...firstPage, events: merged.slice(0, FEED_PAGE_SIZE) }, ...current.pages.slice(1)],
        }
      })
    }
    for (const event of newEvents) seenIds.current.add(event.id)
    liveRef.current = []
    liveIds.current.clear()
    setLiveError('')
    setLiveEvents([])
  }, [events, queryClient, queryKey])

  const refreshFirstPage = useCallback(async () => {
    resetInfiniteQueryToFirstPage(queryClient, queryKey)
    const result = await query.refetch()
    if (result.isError) throw result.error ?? new Error('No se pudo actualizar este feed.')
    loadNewEvents()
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
