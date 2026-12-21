import type { Event } from 'nostr-tools/pure'
import type { Filter } from 'nostr-tools/filter'
import {
  FEED_PAGE_SIZE,
  MAX_LIVE_EVENTS,
  MAX_RETRY_DELAY_MS,
  RELAY_RETRY_BASE_DELAY_MS,
} from '../../config/relays'
import { isDisplayableEvent, isRootPost } from './validation'
import {
  fetchEventsByFilter,
  subscribeToEventFilter,
  type FeedPage,
} from './events'

export async function fetchHashtagPage(
  relays: string[],
  tag: string,
  until?: number,
  signal?: AbortSignal,
): Promise<FeedPage> {
  const normalizedTag = tag.replace(/^#/, '').trim().toLowerCase()
  if (!/^[\p{L}\p{N}_-]{1,64}$/u.test(normalizedTag)) {
    throw new Error('El hashtag no es válido.')
  }

  const sourceEvents = await fetchEventsByFilter(
    relays,
    {
      kinds: [1],
      '#t': [normalizedTag],
      limit: FEED_PAGE_SIZE,
      ...(until === undefined ? {} : { until }),
    },
    signal,
  )
  const events = sourceEvents
    .filter(
      (event) =>
        event.kind === 1 &&
        isDisplayableEvent(event) &&
        isRootPost(event) &&
        event.tags.some(
          (entry) =>
            entry[0] === 't' &&
            entry[1]?.replace(/^#/, '').trim().toLowerCase() === normalizedTag,
        ),
    )
    .slice(0, FEED_PAGE_SIZE)
  const last = sourceEvents.at(-1)
  return {
    events,
    nextUntil: sourceEvents.length >= FEED_PAGE_SIZE && last
      ? last.created_at - 1
      : undefined,
  }
}

export async function fetchCountryHashtagPage(
  relays: string[],
  tags: string[],
  until?: number,
  signal?: AbortSignal,
): Promise<FeedPage> {
  const normalizedTags = [...new Set(
    tags.map((tag) => tag.replace(/^#/, '').trim().toLowerCase())
      .filter((tag) => /^[\p{L}\p{N}_-]{1,64}$/u.test(tag)),
  )]
  if (normalizedTags.length === 0) return { events: [], nextUntil: undefined }

  const groups: string[][] = []
  for (let index = 0; index < normalizedTags.length; index += 20) {
    groups.push(normalizedTags.slice(index, index + 20))
  }
  const pages = await Promise.all(groups.map((group) =>
    fetchEventsByFilter(relays, {
      kinds: [1],
      '#t': group,
      limit: FEED_PAGE_SIZE,
      ...(until === undefined ? {} : { until }),
    }, signal),
  ))
  const sourceEvents = [...new Map(pages.flat().map((event) => [event.id, event])).values()]
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
  const allowedTags = new Set(normalizedTags)
  const events = sourceEvents.filter((event) =>
    event.kind === 1 &&
    isDisplayableEvent(event) &&
    isRootPost(event) &&
    event.tags.some((tag) =>
      tag[0] === 't' &&
      allowedTags.has((tag[1] ?? '').replace(/^#/, '').trim().toLowerCase()),
    ),
  ).slice(0, FEED_PAGE_SIZE)
  const cursorEvent = sourceEvents[FEED_PAGE_SIZE - 1]
  return {
    events,
    nextUntil: sourceEvents.length >= FEED_PAGE_SIZE && cursorEvent
      ? cursorEvent.created_at - 1
      : undefined,
  }
}

export function subscribeToLiveCountryHashtags(
  relays: string[],
  tags: string[],
  since: number,
  onEvent: (event: Event) => void,
  onFailure: (message: string) => void,
) {
  const uniqueTags = [...new Set(tags.map((tag) => tag.replace(/^#/, '').trim().toLowerCase()))]
  const subscriptions: ReturnType<typeof subscribeToEventFilter>[] = []
  for (let index = 0; index < uniqueTags.length; index += 20) {
    const tagGroup = uniqueTags.slice(index, index + 20)
    if (tagGroup.length === 0) continue
    subscriptions.push(subscribeToEventFilter(
      relays,
      { kinds: [1], '#t': tagGroup, since, limit: MAX_LIVE_EVENTS },
      (event) => {
        if (
          isDisplayableEvent(event) &&
          isRootPost(event) &&
          event.tags.some((tag) =>
            tag[0] === 't' &&
            tagGroup.includes((tag[1] ?? '').replace(/^#/, '').trim().toLowerCase()),
          )
        ) onEvent(event)
      },
      onFailure,
    ))
  }
  return { close: () => subscriptions.forEach((subscription) => subscription.close()) }
}

export async function fetchNotificationPage(
  relays: string[],
  pubkey: string,
  until?: number,
  signal?: AbortSignal,
): Promise<FeedPage> {
  if (!/^[0-9a-f]{64}$/i.test(pubkey)) {
    throw new Error('La clave pública para notificaciones no es válida.')
  }
  const filter: Filter = {
    kinds: [1, 3, 6, 7],
    '#p': [pubkey.toLowerCase()],
    limit: FEED_PAGE_SIZE,
    ...(until === undefined ? {} : { until }),
  }
  const sourceEvents = await fetchEventsByFilter(relays, filter, signal)
  const events = sourceEvents
    .filter(
      (event) =>
        event.pubkey.toLowerCase() !== pubkey.toLowerCase() &&
        [1, 3, 6, 7].includes(event.kind) &&
        event.tags.some(
          (tag) => tag[0] === 'p' && tag[1]?.toLowerCase() === pubkey.toLowerCase(),
        ),
    )
    .slice(0, FEED_PAGE_SIZE)
  const last = events.at(-1)
  return {
    events,
    nextUntil: events.length >= FEED_PAGE_SIZE && last
      ? last.created_at - 1
      : undefined,
  }
}

export function subscribeToLiveHashtag(
  relays: string[],
  tag: string,
  since: number,
  onEvent: (event: Event) => void,
  onFailure: (message: string) => void,
) {
  const normalizedTag = tag.replace(/^#/, '').trim().toLowerCase()
  const filter: Filter = {
    kinds: [1],
    '#t': [normalizedTag],
    since,
    limit: MAX_LIVE_EVENTS,
  }
  return subscribeToEventFilter(relays, filter, (event) => {
    if (
      isDisplayableEvent(event) &&
      isRootPost(event) &&
      event.tags.some(
        (entry) =>
          entry[0] === 't' &&
          entry[1]?.replace(/^#/, '').trim().toLowerCase() === normalizedTag,
      )
    ) {
      onEvent(event)
    }
  }, onFailure)
}

export function subscribeToLiveNotifications(
  relays: string[],
  pubkey: string,
  since: number,
  onEvent: (event: Event) => void,
  onFailure: (message: string) => void,
) {
  const filter: Filter = {
    kinds: [1, 3, 6, 7],
    '#p': [pubkey],
    since,
    limit: MAX_LIVE_EVENTS,
  }
  let closedByCaller = false
  let retryCount = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let subscription: ReturnType<typeof subscribeToEventFilter> | undefined

  const connect = () => {
    if (closedByCaller) return
    subscription = subscribeToEventFilter(
      relays,
      filter,
      (event) => {
        retryCount = 0
        if (
          event.pubkey.toLowerCase() !== pubkey.toLowerCase() &&
          [1, 3, 6, 7].includes(event.kind) &&
          event.tags.some(
            (tag) => tag[0] === 'p' && tag[1]?.toLowerCase() === pubkey.toLowerCase(),
          )
        ) {
          onEvent(event)
        }
      },
      (message) => {
        if (closedByCaller || retryTimer !== undefined) return
        onFailure(message)
        const delay = Math.min(
          MAX_RETRY_DELAY_MS,
          RELAY_RETRY_BASE_DELAY_MS * 2 ** retryCount,
        )
        retryCount += 1
        subscription?.close('reconnecting')
        retryTimer = setTimeout(() => {
          retryTimer = undefined
          connect()
        }, delay)
      },
    )
  }

  connect()
  return {
    close() {
      closedByCaller = true
      if (retryTimer !== undefined) clearTimeout(retryTimer)
      subscription?.close('closed by caller')
    },
  }
}
