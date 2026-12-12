import type { InfiniteData, QueryClient } from '@tanstack/react-query'
import { FEED_PAGE_SIZE } from '../../config/relays'
import type { Event } from 'nostr-tools/pure'
import type { FeedPage } from './events'

type FeedData = InfiniteData<FeedPage, number | undefined>

export function resetInfiniteQueryToFirstPage(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
) {
  const current = queryClient.getQueryData<InfiniteData<unknown, unknown>>(queryKey)
  if (!current || current.pages.length <= 1) return
  queryClient.setQueryData<InfiniteData<unknown, unknown>>(queryKey, {
    ...current,
    pages: current.pages.slice(0, 1),
    pageParams: current.pageParams.slice(0, 1),
  })
}

function sortAndDedupe(events: Event[]) {
  const unique = new Map<string, Event>()
  for (const event of events) unique.set(event.id, event)
  return [...unique.values()].sort(
    (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
  )
}

function repaginate(current: FeedData, allEvents: Event[]): FeedData {
  if (allEvents.length === 0) {
    return {
      ...current,
      pages: [{ events: [], nextUntil: current.pages[0]?.nextUntil }],
      pageParams: [undefined],
    }
  }
  const pages: FeedPage[] = []
  for (let index = 0; index < allEvents.length; index += FEED_PAGE_SIZE) {
    const events = allEvents.slice(index, index + FEED_PAGE_SIZE)
    const lastEvent = events.at(-1)
    pages.push({
      events,
      nextUntil: lastEvent ? lastEvent.created_at - 1 : undefined,
    })
  }
  if (pages.length > 0) {
    pages[pages.length - 1] = {
      ...pages[pages.length - 1],
      nextUntil: current.pages.at(-1)?.nextUntil,
    }
  }
  return {
    ...current,
    pages,
    pageParams: pages.map((_, index) =>
      index === 0 ? undefined : pages[index - 1].nextUntil,
    ),
  }
}

export function mergeFeedEvents(current: FeedData, incoming: Event[]): FeedData {
  if (current.pages.length === 0 || incoming.length === 0) return current
  const allEvents = sortAndDedupe([
    ...incoming,
    ...current.pages.flatMap((page) => page.events),
  ])
  return repaginate(current, allEvents)
}

export function updateProfileFeedCache(
  queryClient: QueryClient,
  relays: string[],
  pubkey: string,
  event: Event,
  add: boolean,
) {
  const tab = event.kind === 1 && event.tags.some((tag) =>
    tag[0] === 'e' && tag[1] && (tag[3] === 'root' || tag[3] === 'reply' || !tag[3]),
  ) && !event.tags.some((tag) => tag[0] === 'q')
    ? 'replies'
    : 'posts'
  const queryKey = ['nostr-profile-feed', relays, pubkey, tab] as const
  queryClient.setQueryData<FeedData>(queryKey, (current) => {
    const data = current ?? { pages: [{ events: [], nextUntil: undefined }], pageParams: [undefined] }
    const events = data.pages.flatMap((page) => page.events)
      .filter((item) => add || item.id !== event.id)
    if (add) events.push(event)
    return repaginate(data, sortAndDedupe(events))
  })
}

export function prependFeedEvents(
  queryClient: QueryClient,
  relays: string[],
  events: Event[],
  scope = 'global-feed',
  authors?: string[],
) {
  prependFeedEventsToQuery(
    queryClient,
    scope === 'global-feed' ? [scope, relays] : [scope, relays, authors ?? []],
    events,
  )
}

export function prependFeedEventsToQuery(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  events: Event[],
  maxEvents = Number.POSITIVE_INFINITY,
) {
  queryClient.setQueryData<FeedData>(
    queryKey,
    (current) => {
      if (!current || current.pages.length === 0 || events.length === 0) return current
      const merged = sortAndDedupe([
        ...events,
        ...current.pages.flatMap((page) => page.events),
      ]).slice(0, maxEvents)
      return repaginate(current, merged)
    },
  )
}

export function removeFeedEvent(
  queryClient: QueryClient,
  relays: string[],
  eventId: string,
  scope = 'global-feed',
  authors?: string[],
) {
  const queryKey = scope === 'global-feed' ? [scope, relays] : [scope, relays, authors ?? []]
  removeFeedEventFromQuery(queryClient, queryKey, eventId)
}

export function removeFeedEventFromQuery(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  eventId: string,
) {
  queryClient.setQueryData<FeedData>(queryKey, (current) => {
    if (!current || current.pages.length === 0) return current
    const events = current.pages
      .flatMap((page) => page.events)
      .filter((event) => event.id !== eventId)
    return repaginate(current, events)
  })
}
