import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import type { Event } from 'nostr-tools/pure'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MAX_LIVE_EVENTS } from '../config/relays'
import {
  fetchNotificationPage,
  subscribeToLiveNotifications,
} from '../lib/nostr/activity'
import { type FeedPage } from '../lib/nostr/events'
import { groupNotifications } from '../lib/nostr/notifications'
import { useNotificationStore } from '../store/notificationStore'
import { useRelayStore } from '../store/relayStore'
import { useModerationFilter } from './useModeration'
import { resetInfiniteQueryToFirstPage } from '../lib/nostr/feedCache'

const NEVER_SUPPRESSED = () => false

function sortAndDedupe(events: Event[]): Event[] {
  const unique = new Map<string, Event>()
  for (const event of events) unique.set(event.id, event)
  return [...unique.values()].sort(
    (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
  )
}

export function useNotifications(
  pubkey: string | undefined,
  isSuppressed: (authorPubkey: string) => boolean = NEVER_SUPPRESSED,
) {
  const relays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const markReadInStore = useNotificationStore((state) => state.markRead)
  const lastReadAt = useNotificationStore((state) =>
    pubkey ? state.lastReadByPubkey[pubkey] ?? 0 : 0,
  )
  const queryKey = useMemo(
    () => ['nostr-notifications', relays, pubkey] as const,
    [pubkey, relays],
  )
  const [liveEvents, setLiveEvents] = useState<Event[]>([])
  const [liveError, setLiveError] = useState('')
  const liveRef = useRef<Event[]>([])
  const liveIds = useRef(new Set<string>())
  const seenIds = useRef(new Set<string>())
  const relayKey = `${relays.join('|')}|${pubkey ?? ''}`

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      fetchNotificationPage(relays, pubkey ?? '', pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextUntil,
    maxPages: 6,
    staleTime: 30_000,
    retry: 1,
    enabled: Boolean(pubkey && relays.length > 0),
  })

  const rawEvents = useMemo(
    () => sortAndDedupe(query.data?.pages.flatMap((page) => page.events) ?? [])
      .filter((event) => !isSuppressed(event.pubkey))
      .slice(0, 200),
    [isSuppressed, query.data],
  )
  const unsuppressedLiveEvents = useMemo(
    () => liveEvents.filter((event) => !isSuppressed(event.pubkey)),
    [isSuppressed, liveEvents],
  )
  const events = useModerationFilter(rawEvents, undefined, undefined, 'notification')
  const visibleLiveEvents = useModerationFilter(unsuppressedLiveEvents, undefined, undefined, 'notification')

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
    if (!pubkey || !query.isSuccess || relays.length === 0) return
    const subscription = subscribeToLiveNotifications(
      relays,
      pubkey,
      Math.floor(Date.now() / 1000) - 1,
      (event) => {
        if (
          seenIds.current.has(event.id) ||
          liveIds.current.has(event.id) ||
          isSuppressed(event.pubkey)
        ) {
          return
        }
        const next = sortAndDedupe([...liveRef.current, event]).slice(0, MAX_LIVE_EVENTS)
        liveRef.current = next
        liveIds.current = new Set(next.map((item) => item.id))
        setLiveEvents(next)
      },
      setLiveError,
    )
    return () => subscription.close()
  }, [isSuppressed, pubkey, query.isSuccess, relayKey, relays])

  const loadNewEvents = useCallback(() => {
    const bufferedEvents = liveRef.current
    if (bufferedEvents.length === 0) return
    queryClient.setQueryData<InfiniteData<FeedPage, number | undefined>>(
      queryKey,
      (current) => {
        if (!current || current.pages.length === 0) return current
        const firstPage = current.pages[0]
        const firstEvents = sortAndDedupe([
          ...bufferedEvents,
          ...firstPage.events,
        ]).slice(0, 30)
        return {
          ...current,
          pages: [{ ...firstPage, events: firstEvents }, ...current.pages.slice(1)],
        }
      },
    )
    for (const event of bufferedEvents) seenIds.current.add(event.id)
    liveRef.current = []
    liveIds.current.clear()
    setLiveEvents([])
    setLiveError('')
  }, [queryClient, queryKey])

  const refreshFirstPage = useCallback(async () => {
    resetInfiniteQueryToFirstPage(queryClient, queryKey)
    const result = await query.refetch()
    if (result.isError) throw result.error ?? new Error('No se pudieron actualizar las notificaciones.')
    loadNewEvents()
  }, [loadNewEvents, query.refetch, queryClient, queryKey])

  const markRead = useCallback(() => {
    if (pubkey) markReadInStore(pubkey)
  }, [markReadInStore, pubkey])

  const unreadCount = useMemo(
    () =>
      groupNotifications(sortAndDedupe([...events, ...visibleLiveEvents])).filter(
        (entry) => entry.createdAt * 1000 > lastReadAt,
      ).length,
    [events, lastReadAt, visibleLiveEvents],
  )

  return {
    ...query,
    events,
    liveEvents: visibleLiveEvents,
    liveError,
    loadNewEvents,
    refreshFirstPage,
    markRead,
    unreadCount,
  }
}

export type NotificationsFeed = ReturnType<typeof useNotifications>
