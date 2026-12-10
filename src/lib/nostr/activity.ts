import type { Event } from 'nostr-tools/pure'
import type { Filter } from 'nostr-tools/filter'
import { FEED_PAGE_SIZE, MAX_LIVE_EVENTS } from '../../config/relays'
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
  return subscribeToEventFilter(
    relays,
    {
      kinds: [1, 3, 6, 7],
      '#p': [pubkey],
      since,
      limit: MAX_LIVE_EVENTS,
    },
    (event) => {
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
    onFailure,
  )
}
