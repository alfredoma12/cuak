import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import type { Event } from 'nostr-tools/pure'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MAX_LIVE_EVENTS } from '../config/relays'
import {
  fetchNotificationPage,
  subscribeToLiveNotifications,
} from '../lib/nostr/activity'
import { type FeedPage } from '../lib/nostr/events'
import {
  countUnreadNotifications,
  sortAndDedupeNotificationEvents,
} from '../lib/nostr/notifications'
import { useNotificationStore } from '../store/notificationStore'
import { useNotificationPreferenceStore } from '../store/notificationPreferenceStore'
import { useRelayStore } from '../store/relayStore'
import { useModerationFilter } from './useModeration'
import { resetInfiniteQueryToFirstPage } from '../lib/nostr/feedCache'

const NEVER_SUPPRESSED = () => false

function systemNotificationText(event: Event): string {
  if (event.kind === 3) return 'Tienes un nuevo seguidor.'
  if (event.kind === 6) return 'Hay un repost nuevo.'
  if (event.kind === 7) return 'Tienes un Me gusta nuevo.'
  if (event.tags.some((tag) => tag[0] === 'q')) return 'Alguien citó una publicación tuya.'
  if (event.tags.some((tag) => tag[0] === 'e' && tag[3] !== 'mention')) {
    return 'Tienes una respuesta nueva.'
  }
  return 'Tienes una mención nueva.'
}

export function useNotifications(
  pubkey: string | undefined,
  isSuppressed: (authorPubkey: string) => boolean = NEVER_SUPPRESSED,
) {
  const relays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const markReadInStore = useNotificationStore((state) => state.markRead)
  const systemNotificationsEnabled = useNotificationPreferenceStore(
    (state) => state.systemNotificationsEnabled,
  )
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
  const previousVisibleLiveIds = useRef(new Set<string>())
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
    () => sortAndDedupeNotificationEvents(query.data?.pages.flatMap((page) => page.events) ?? [])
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
    for (const event of rawEvents) seenIds.current.add(event.id)
    while (seenIds.current.size > MAX_LIVE_EVENTS * 20) {
      const oldest = seenIds.current.values().next().value
      if (oldest === undefined) break
      seenIds.current.delete(oldest)
    }
  }, [rawEvents])

  useEffect(() => {
    liveRef.current = []
    liveIds.current.clear()
    seenIds.current.clear()
    previousVisibleLiveIds.current.clear()
    setLiveEvents([])
    setLiveError('')
  }, [relayKey])

  useEffect(() => {
    if (!pubkey || relays.length === 0) return
    const subscription = subscribeToLiveNotifications(
      relays,
      pubkey,
      lastReadAt
        ? Math.floor(lastReadAt / 1000)
        : Math.floor(Date.now() / 1000) - 1,
      (event) => {
        if (
          seenIds.current.has(event.id) ||
          liveIds.current.has(event.id) ||
          isSuppressed(event.pubkey)
        ) {
          return
        }
        seenIds.current.add(event.id)
        const next = sortAndDedupeNotificationEvents([...liveRef.current, event])
          .slice(0, MAX_LIVE_EVENTS)
        liveRef.current = next
        liveIds.current = new Set(next.map((item) => item.id))
        setLiveEvents(next)
      },
      setLiveError,
    )
    return () => subscription.close()
  }, [isSuppressed, lastReadAt, pubkey, relayKey, relays])

  useEffect(() => {
    const currentIds = new Set(visibleLiveEvents.map((event) => event.id))
    const newEvents = visibleLiveEvents.filter(
      (event) => !previousVisibleLiveIds.current.has(event.id),
    )
    previousVisibleLiveIds.current = currentIds
    if (
      !systemNotificationsEnabled ||
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) return

    for (const event of newEvents) {
      try {
        new Notification('Cuak', { body: systemNotificationText(event) })
      } catch (error) {
        if (import.meta.env.DEV) {
          console.warn('[Cuak dev] No se pudo mostrar el aviso del sistema.', error)
        }
      }
    }
  }, [systemNotificationsEnabled, visibleLiveEvents])

  const loadNewEvents = useCallback(() => {
    const bufferedEvents = liveRef.current
    if (bufferedEvents.length === 0) return
    queryClient.setQueryData<InfiniteData<FeedPage, number | undefined>>(
      queryKey,
      (current) => {
        if (!current || current.pages.length === 0) return current
        const firstPage = current.pages[0]
        const firstEvents = sortAndDedupeNotificationEvents([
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
    () => countUnreadNotifications([...events, ...visibleLiveEvents], lastReadAt),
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
