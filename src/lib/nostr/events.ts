import { verifyEvent, type Event } from 'nostr-tools/pure'
import type { Filter } from 'nostr-tools/filter'
import { FEED_PAGE_SIZE, RELAY_EOSE_TIMEOUT_MS } from '../../config/relays'
import { nostrPool } from './pool'
import {
  isDisplayableEvent,
  isRootPost,
  isValidSignedEvent,
} from './validation'
import { getLocalProfileEvents } from './localProfileEvents'
import { fetchRelayList } from './nip65'
import { normalizePublicRelayUrl } from './relayUrl'
import { buildProfileRelayPlan } from './profileRelays'

export interface FeedPage {
  events: Event[]
  nextUntil: number | undefined
}

export interface EventEngagements {
  replies: number
  reposts: number
  likes: number
  liked: boolean
  reposted: boolean
  likeEventId?: string
  repostEventId?: string
}

export interface VerifiedProfile {
  profile: Record<string, unknown>
  event: Event
}

export interface ThreadData {
  target: Event
  ancestors: Event[]
  replies: Event[]
  missingAncestorIds?: string[]
  partialError?: string
}

export interface ThreadFetchOptions {
  relayHints?: string[]
  authorPubkey?: string
  notificationPubkey?: string
  seedEvent?: Event
}

export function queryRelay(
  relay: string,
  filter: Filter,
  signal?: AbortSignal,
): Promise<Event[]> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Consulta cancelada.', 'AbortError'))
      return
    }

    const events: Event[] = []
    let closeReasons: { url: string; reason: string }[] = []
    let receivedEose = false
    let settled = false
    let received = 0
    let rejectedSignature = 0
    let rejectedValidity = 0
    let closer: ReturnType<typeof nostrPool.subscribeMany> | undefined
    const finish = (complete: () => void) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      if (import.meta.env.DEV) {
        console.debug('[Cuak dev] Consulta Nostr', {
          relays: [relay],
          filter: describeFilter(filter),
          received,
          discarded: {
            signature: rejectedSignature,
            validity: rejectedValidity,
          },
        })
      }
      complete()
    }
    const resolveAfterClose = () => {
      window.setTimeout(() => {
        if (settled) return
        void closer?.close()
        const failures = closeReasons.filter(
          ({ reason }) =>
            !reason.toLowerCase().includes('closed automatically') &&
            !reason.toLowerCase().includes('eose'),
        )
        if (!receivedEose) {
          finish(() => reject(new Error(`El relay ${relay} no completó la consulta antes del límite de espera.`)))
        } else if (events.length === 0 && failures.length > 0) {
          finish(() =>
            reject(new Error(failures[0].reason || `No se pudo consultar ${relay}.`)),
          )
        } else {
          finish(() => resolve(events))
        }
      }, 0)
    }

    const onAbort = () => {
      if (settled) return
      void closer?.close('request cancelled')
      finish(() => reject(new DOMException('Consulta cancelada.', 'AbortError')))
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    closer = nostrPool.subscribeMany([relay], filter, {
      maxWait: RELAY_EOSE_TIMEOUT_MS,
      onevent(event) {
        received += 1
        const failure = eventValidationFailure(event)
        if (!failure) events.push(event)
        else if (failure === 'signature') rejectedSignature += 1
        else rejectedValidity += 1
      },
      oneose() {
        receivedEose = true
        resolveAfterClose()
      },
      onclose(reasons) {
        closeReasons = reasons
        resolveAfterClose()
      },
    })
  })
}

export function subscribeToEventFilter(
  relays: string[],
  filter: Filter,
  onEvent: (event: Event) => void,
  onFailure: (message: string) => void,
) {
  let closedByCaller = false
  const subscription = nostrPool.subscribeMany(relays, filter, {
    maxWait: RELAY_EOSE_TIMEOUT_MS,
    onevent(event) {
      if (isCurrentAndVerified(event)) onEvent(event)
    },
    onclose(reasons) {
      const failedRelays = reasons.filter(
        ({ reason }) =>
          !reason.toLowerCase().includes('closed automatically') &&
          !reason.toLowerCase().includes('eose'),
      )
      if (!closedByCaller && failedRelays.length >= relays.length) {
        onFailure(
          'No hay relays disponibles para recibir notificaciones en tiempo real. Se intentará reconectar.',
        )
      }
    },
  })
  return {
    close(reason?: string) {
      closedByCaller = true
      subscription.close(reason)
    },
  }
}

export async function fetchFeedPage(
  relays: string[],
  until?: number,
  signal?: AbortSignal,
): Promise<FeedPage> {
  if (relays.length === 0) throw new Error('Agrega al menos un relay en Ajustes.')
  const filter: Filter = {
    kinds: [1, 6],
    limit: FEED_PAGE_SIZE,
    ...(until === undefined ? {} : { until }),
  }
  const results = await Promise.allSettled(
    relays.map((url) => queryRelay(url, filter, signal)),
  )

  if (signal?.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
  const successful = results.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : [],
  )
  if (successful.length === 0 && results.every((result) => result.status === 'rejected')) {
    const firstError = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    )?.reason
    throw firstError instanceof Error
      ? firstError
      : new Error('No se pudo consultar ninguno de los relays configurados.')
  }

  const unique = new Map<string, Event>()
  for (const event of successful) {
    const validRoot = isDisplayableEvent(event) && isRootPost(event)
    const validRepost =
      event.kind === 6 &&
      isValidSignedEvent(event) &&
      getEmbeddedRepost(event) !== null
    if (!validRoot && !validRepost) continue
    unique.set(event.id, event)
  }
  const events = [...unique.values()]
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
    .slice(0, FEED_PAGE_SIZE)
  const last = events.at(-1)

  return {
    events,
    nextUntil: events.length >= FEED_PAGE_SIZE && last
      ? last.created_at - 1
      : undefined,
  }
}

export async function fetchAuthorFeedPage(
  relays: string[],
  authors: string[],
  until?: number,
  signal?: AbortSignal,
): Promise<FeedPage> {
  if (relays.length === 0) throw new Error('Agrega al menos un relay en Ajustes.')
  const selectedAuthors = [...new Set(authors)].slice(-500)
  if (selectedAuthors.length === 0) {
    return { events: [], nextUntil: undefined }
  }
  const authorBatches = Array.from(
    { length: Math.ceil(selectedAuthors.length / 100) },
    (_, index) => selectedAuthors.slice(index * 100, index * 100 + 100),
  )
  const results = await Promise.allSettled(
    relays.flatMap((relay) =>
      authorBatches.map((batch) =>
        queryRelay(
          relay,
          {
            kinds: [1, 6],
            authors: batch,
            limit: FEED_PAGE_SIZE,
            ...(until === undefined ? {} : { until }),
          },
          signal,
        ),
      ),
    ),
  )
  if (signal?.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
  const successful = results.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : [],
  )
  if (successful.length === 0 && results.every((result) => result.status === 'rejected')) {
    const firstError = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    )?.reason
    throw firstError instanceof Error
      ? firstError
      : new Error('No se pudo consultar ninguno de los relays configurados.')
  }
  const rawEvents = [...new Map(successful.map((event) => [event.id, event])).values()]
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
  const unique = new Map<string, Event>()
  for (const event of rawEvents) {
    const validRoot = isDisplayableEvent(event) && isRootPost(event)
    const validRepost =
      event.kind === 6 &&
      isValidSignedEvent(event) &&
      getEmbeddedRepost(event) !== null
    if (validRoot || validRepost) unique.set(event.id, event)
  }
  const events = [...unique.values()]
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
    .slice(0, FEED_PAGE_SIZE)
  const last = rawEvents.at(-1)
  return {
    events,
    nextUntil: rawEvents.length >= FEED_PAGE_SIZE && last
      ? last.created_at - 1
      : undefined,
  }
}

export function subscribeToLiveFeed(
  relays: string[],
  since: number,
  onEvent: (event: Event) => void,
  onFailure: (message: string) => void,
  authors?: string[],
) {
  let closedByCaller = false
  const subscription = nostrPool.subscribeMany(
    relays,
    {
      kinds: [1, 6],
      since,
      limit: FEED_PAGE_SIZE,
      ...(authors ? { authors: [...new Set(authors)].slice(-500) } : {}),
    },
    {
      maxWait: RELAY_EOSE_TIMEOUT_MS,
      onevent(event) {
        const validRoot = isDisplayableEvent(event) && isRootPost(event)
        const validRepost =
          event.kind === 6 &&
          isValidSignedEvent(event) &&
          getEmbeddedRepost(event) !== null
        if (validRoot || validRepost) onEvent(event)
      },
      onclose(reasons) {
        const failedRelays = reasons.filter(
          ({ reason }) =>
            !reason.toLowerCase().includes('closed automatically') &&
            !reason.toLowerCase().includes('eose'),
        )
        if (!closedByCaller && failedRelays.length >= relays.length) {
          onFailure(
            'No hay relays disponibles para recibir publicaciones en tiempo real. Se intentará reconectar.',
          )
        }
      },
    },
  )
  return {
    close(reason?: string) {
      closedByCaller = true
      subscription.close(reason)
    },
  }
}

export async function fetchProfileFeedPage(
  relays: string[],
  pubkey: string,
  tab: 'posts' | 'replies' | 'media' | 'likes',
  until?: number,
  signal?: AbortSignal,
  additionalRelays: string[] = [],
): Promise<FeedPage> {
  if (relays.length === 0) throw new Error('Agrega al menos un relay en Ajustes.')
  if (!/^[0-9a-f]{64}$/i.test(pubkey)) {
    throw new Error('La clave pública del perfil no está en formato hexadecimal válido.')
  }
  const publicAdditionalRelays = additionalRelays.flatMap((relay) => {
    const normalized = normalizePublicRelayUrl(relay)
    return normalized ? [normalized] : []
  }).slice(0, 5)
  const profileRelays = [...new Set([...relays, ...publicAdditionalRelays])]
  const kinds = tab === 'posts' ? [1, 6] : tab === 'likes' ? [7] : [1]
  const { events: queriedEvents } = await fetchEventsByFilterQuorum(
    profileRelays,
    {
      kinds,
      authors: [pubkey],
      limit: FEED_PAGE_SIZE,
      ...(until === undefined ? {} : { until }),
    },
    2,
    signal,
  )
  const matchingEvents = queriedEvents.filter((event) =>
    event.pubkey.toLowerCase() === pubkey.toLowerCase() && kinds.includes(event.kind),
  )
  const sourceEvents = [...new Map([
    ...matchingEvents,
    ...getLocalProfileEvents(pubkey).filter((event) =>
      until === undefined || event.created_at <= until,
    ),
  ].map((event) => [event.id, event])).values()]
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
  const sourcePage = sourceEvents.slice(0, FEED_PAGE_SIZE)
  const relayPage = matchingEvents.slice(0, FEED_PAGE_SIZE)
  let events: Event[]

  if (tab === 'likes') {
    const likedIds = sourcePage
      .filter((event) => event.kind === 7 && event.content === '+')
      .map((event) => event.tags.find((tag) => tag[0] === 'e')?.[1])
      .filter((id): id is string => Boolean(id))
    const referenced = await fetchEventsByIds(profileRelays, likedIds, signal)
    const byId = new Map(
      referenced.filter((event) => event.kind === 1).map((event) => [event.id, event]),
    )
    events = [...new Set(likedIds)].flatMap((id) => {
      const event = byId.get(id)
      return event ? [event] : []
    })
  } else {
    events = sourcePage.filter((event) => {
      if (tab === 'posts') {
        return event.kind === 6
          ? isValidSignedEvent(event) && getEmbeddedRepost(event) !== null
          : event.kind === 1 && isProfileRootPost(event)
      }
      if (tab === 'replies') return event.kind === 1 && isProfileReply(event)
      return event.kind === 1 && /https:\/\/[^\s<>"')]+?\.(?:jpe?g|png|webp|gif)(?:[?#][^\s<>"')]*)?/i.test(event.content)
    })
  }

  events = [...new Map(events.map((event) => [event.id, event])).values()]
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
    .slice(0, FEED_PAGE_SIZE)
  const last = relayPage.at(-1)
  return {
    events,
    nextUntil: matchingEvents.length >= FEED_PAGE_SIZE && last
      ? last.created_at - 1
      : undefined,
  }
}

export function isProfileReply(event: Event): boolean {
  if (event.kind !== 1 || event.tags.some((tag) => tag[0] === 'q')) return false
  const eTags = event.tags.filter((tag) => tag[0] === 'e' && tag[1])
  if (eTags.some((tag) => tag[3] === 'root' || tag[3] === 'reply')) return true
  return eTags.some((tag) => !tag[3])
}

export function isProfileRootPost(event: Event): boolean {
  return event.kind === 1 && !isProfileReply(event)
}

export async function fetchLatestReplaceableEvent(
  relays: string[],
  pubkey: string,
  kind: number,
  signal?: AbortSignal,
): Promise<Event | null> {
  const events = await fetchEventsByFilter(
    relays,
    { kinds: [kind], authors: [pubkey], limit: 20 },
    signal,
  )
  return events
    .filter((event) => event.kind === kind && event.pubkey === pubkey)
    .sort((a, b) => b.created_at - a.created_at)[0] ?? null
}

export function getEmbeddedRepost(event: Event): Event | null {
  if (event.kind !== 6 || !isValidSignedEvent(event)) return null
  try {
    const referencedId = event.tags.find((tag) => tag[0] === 'e' && tag[1])?.[1]
    const referencedPubkey = event.tags.find((tag) => tag[0] === 'p' && tag[1])?.[1]
    if (!referencedId || !referencedPubkey) return null

    const candidate: unknown = JSON.parse(event.content)
    if (!isEventShape(candidate)) return null
    const currentTime = Math.floor(Date.now() / 1000)
    if (
      candidate.kind !== 1 ||
      candidate.id.toLowerCase() !== referencedId.toLowerCase() ||
      candidate.pubkey.toLowerCase() !== referencedPubkey.toLowerCase() ||
      candidate.created_at < 0 ||
      candidate.created_at > currentTime + 300 ||
      !isRootPost(candidate)
    ) {
      return null
    }
    return verifyEvent(candidate) ? candidate : null
  } catch {
    return null
  }
}

function isEventShape(value: unknown): value is Event {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.pubkey === 'string' &&
    Number.isSafeInteger(candidate.created_at) &&
    typeof candidate.kind === 'number' &&
    Array.isArray(candidate.tags) &&
    candidate.tags.every(
      (tag) => Array.isArray(tag) && tag.every((part) => typeof part === 'string'),
    ) &&
    typeof candidate.content === 'string' &&
    typeof candidate.sig === 'string'
  )
}

export async function fetchEventsByFilter(
  relays: string[],
  filter: Filter,
  signal?: AbortSignal,
): Promise<Event[]> {
  if (relays.length === 0) return []
  const results = await Promise.allSettled(
    relays.map((relay) => queryRelay(relay, filter, signal)),
  )
  if (signal?.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
  if (results.every((result) => result.status === 'rejected')) {
    const firstError = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    )?.reason
    throw firstError instanceof Error
      ? firstError
      : new Error('No se pudo consultar ninguno de los relays configurados.')
  }
  const unique = new Map<string, Event>()
  for (const result of results) {
    if (result.status !== 'fulfilled') continue
    for (const event of result.value) unique.set(event.id, event)
  }
  return [...unique.values()].sort(
    (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
  )
}

export async function fetchEventsByFilterQuorum(
  relays: string[],
  filter: Filter,
  quorum: number,
  signal?: AbortSignal,
): Promise<{ events: Event[]; respondedRelays: number }> {
  const uniqueRelays = [...new Set(relays)]
  if (!Number.isSafeInteger(quorum) || quorum < 1) {
    throw new Error('El quórum de relays debe ser un entero positivo.')
  }
  if (uniqueRelays.length === 0) {
    throw new Error('Agrega al menos un relay en Ajustes.')
  }
  const results = await Promise.allSettled(
    uniqueRelays.map((relay) => queryRelay(relay, filter, signal)),
  )
  if (signal?.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
  const responded = results.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : [],
  )
  const respondedRelays = results.filter((result) => result.status === 'fulfilled').length
  if (respondedRelays < quorum) {
    throw new Error(
      `Solo ${respondedRelays} relay(s) completaron la consulta; se necesitan ${quorum} respuestas EOSE para alcanzar el quórum. Reintenta.`,
    )
  }
  const events = [...new Map(responded.map((event) => [event.id, event])).values()]
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
  return { events, respondedRelays }
}

export async function fetchEventsByIds(
  relays: string[],
  ids: string[],
  signal?: AbortSignal,
): Promise<Event[]> {
  const uniqueIds = [...new Set(ids)].filter((id) => /^[0-9a-f]{64}$/i.test(id))
  if (uniqueIds.length === 0) return []
  return fetchEventsByFilter(relays, {
    ids: uniqueIds,
    limit: uniqueIds.length,
  }, signal)
}

export async function fetchThread(
  relays: string[],
  eventId: string,
  signal?: AbortSignal,
  options: ThreadFetchOptions = {},
): Promise<ThreadData> {
  let targetRelays = [...new Set([
    ...relays,
    ...(options.relayHints ?? []).flatMap((relay) => {
      const safeRelay = normalizePublicRelayUrl(relay)
      return safeRelay ? [safeRelay] : []
    }),
  ])]
  const knownAuthors = [...new Set([
    options.authorPubkey ?? '',
    options.notificationPubkey ?? '',
  ].filter((pubkey) => /^[0-9a-f]{64}$/i.test(pubkey)))]
  const knownAuthorLists = await Promise.allSettled(
    knownAuthors.map((pubkey) => fetchRelayList(relays, pubkey, signal)),
  )
  const knownAuthorRelays = knownAuthorLists.flatMap((result) =>
    result.status === 'fulfilled'
      ? [...result.value.read, ...result.value.write].slice(0, 5)
      : [],
  )
  targetRelays = [...new Set([...targetRelays, ...knownAuthorRelays])]
  let target: Event | undefined
  try {
    const matches = await fetchEventsByIds(targetRelays, [eventId], signal)
    target = matches.find((event) => event.id === eventId)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (!options.seedEvent) throw error
  }
  if (!target && options.seedEvent?.id === eventId && isValidSignedEvent(options.seedEvent)) {
    target = options.seedEvent
  }
  if (!target || target.kind !== 1) {
    throw new Error('No se pudo cargar esta publicación todavía.')
  }
  const authors = [...new Set([...knownAuthors, target.pubkey])]
  const authorLists = await Promise.allSettled(
    authors.map((pubkey) => fetchRelayList(relays, pubkey, signal)),
  )
  const authorRelays = authorLists.flatMap((result) =>
    result.status === 'fulfilled'
      ? [...result.value.read, ...result.value.write].slice(0, 5)
      : [],
  )
  targetRelays = [...new Set([...targetRelays, ...authorRelays])]
  if (!options.seedEvent || target.id !== options.seedEvent.id) {
    try {
      const expandedEvents = await fetchEventsByIds(targetRelays, [eventId], signal)
      const fromExpandedRelays = expandedEvents.find((event) => event.id === eventId)
      if (fromExpandedRelays) target = fromExpandedRelays
    } catch {
      // The verified event already found remains usable while references are retried.
    }
  }

  const eTags = target.tags.filter(
    (tag) => tag[0] === 'e' && tag[1] && tag[3] !== 'mention',
  )
  const rootId = eTags.find((tag) => tag[3] === 'root')?.[1] ?? eTags[0]?.[1]
  const replyId =
    eTags.find((tag) => tag[3] === 'reply')?.[1] ??
    (eTags.length > 1 ? eTags[eTags.length - 1]?.[1] : undefined)
  const ancestorIds = [...new Set([rootId, replyId])]
    .filter((id): id is string => Boolean(id) && id !== target.id)
  const replyFilter: Filter = {
    kinds: [1],
    '#e': [...new Set([target.id, rootId].filter((id): id is string => Boolean(id)))],
    limit: 200,
  }
  const [ancestorResult, repliesResult] = await Promise.allSettled([
    fetchEventsByIds(targetRelays, ancestorIds, signal),
    fetchEventsByFilter(targetRelays, replyFilter, signal),
  ])
  const ancestors = ancestorResult.status === 'fulfilled' ? ancestorResult.value : []
  const replies = repliesResult.status === 'fulfilled' ? repliesResult.value : []
  const foundAncestorIds = new Set(ancestors.map((event) => event.id))
  const ancestorIdSet = new Set(ancestorIds)
  return {
    target,
    ancestors: ancestors.sort(
      (a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id),
    ),
    replies: replies
      .filter((event) =>
        event.kind === 1 &&
        event.id !== target.id &&
        !ancestorIdSet.has(event.id) &&
        [target.id, rootId].includes(getReplyTargetId(event) ?? ''),
      )
      .sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id)),
    missingAncestorIds: ancestorIds.filter((id) => !foundAncestorIds.has(id)),
    partialError: ancestorResult.status === 'rejected' || repliesResult.status === 'rejected'
      ? 'No se pudo cargar todo el hilo todavía.'
      : undefined,
  }
}

function getReplyTargetId(event: Event): string | undefined {
  const eTags = event.tags.filter(
    (tag) => tag[0] === 'e' && tag[1] && tag[3] !== 'mention',
  )
  return (
    eTags.find((tag) => tag[3] === 'reply')?.[1] ??
    eTags.at(-1)?.[1]
  )
}

export async function fetchEventEngagements(
  relays: string[],
  eventIds: string[],
  currentPubkey?: string,
  signal?: AbortSignal,
): Promise<Record<string, EventEngagements>> {
  const ids = [...new Set(eventIds)].filter((id) => /^[0-9a-f]{64}$/i.test(id))
  if (ids.length === 0) return {}
  const idSet = new Set(ids)
  const relatedEvents = await fetchEventsByFilter(relays, {
    kinds: [1, 6, 7],
    '#e': ids,
    limit: Math.min(ids.length * 40, 1_000),
  }, signal)
  const interactionIds = relatedEvents.map((event) => event.id)
  const deletionEvents =
    interactionIds.length > 0
      ? await fetchEventsByFilter(
          relays,
          {
            kinds: [5],
            '#e': interactionIds,
            limit: Math.min(interactionIds.length * 2, 1_000),
          },
          signal,
        )
      : []
  const deletedEventIdsByAuthor = new Map<string, Set<string>>()
  for (const deletion of deletionEvents) {
    const deletedIds = deletedEventIdsByAuthor.get(deletion.pubkey) ?? new Set<string>()
    for (const tag of deletion.tags) {
      if (tag[0] === 'e' && tag[1]) deletedIds.add(tag[1])
    }
    deletedEventIdsByAuthor.set(deletion.pubkey, deletedIds)
  }
  const replyCounts = new Map<string, Set<string>>()
  const repostCounts = new Map<string, Set<string>>()
  const likeCounts = new Map<string, Set<string>>()
  const results: Record<string, EventEngagements> = {}
  for (const id of ids) {
    results[id] = {
      replies: 0,
      reposts: 0,
      likes: 0,
      liked: false,
      reposted: false,
    }
  }

  for (const event of relatedEvents) {
    if (deletedEventIdsByAuthor.get(event.pubkey)?.has(event.id)) {
      continue
    }
    const referencedIds = [...new Set(
      event.tags
        .filter((tag) => tag[0] === 'e' && idSet.has(tag[1]))
        .map((tag) => tag[1]),
    )]
    for (const id of referencedIds) {
      if (event.kind === 1 && getReplyTargetId(event) === id) {
        const authors = replyCounts.get(id) ?? new Set<string>()
        authors.add(event.id)
        replyCounts.set(id, authors)
      } else if (event.kind === 6) {
        const authors = repostCounts.get(id) ?? new Set<string>()
        authors.add(event.pubkey)
        repostCounts.set(id, authors)
        if (event.pubkey === currentPubkey && !results[id].reposted) {
          results[id].reposted = true
          results[id].repostEventId = event.id
        }
      } else if (event.kind === 7 && event.content === '+') {
        const authors = likeCounts.get(id) ?? new Set<string>()
        authors.add(event.pubkey)
        likeCounts.set(id, authors)
        if (event.pubkey === currentPubkey && !results[id].liked) {
          results[id].liked = true
          results[id].likeEventId = event.id
        }
      }
    }
  }
  for (const id of ids) {
    results[id].replies = replyCounts.get(id)?.size ?? 0
    results[id].reposts = repostCounts.get(id)?.size ?? 0
    results[id].likes = likeCounts.get(id)?.size ?? 0
  }
  return results
}

export async function fetchProfiles(
  relays: string[],
  pubkeys: string[],
  signal?: AbortSignal,
): Promise<Record<string, VerifiedProfile>> {
  const uniquePubkeys = [...new Set(pubkeys.map((pubkey) => pubkey.toLowerCase()))]
  if (uniquePubkeys.length === 0 || relays.length === 0) return {}
  const requestedPubkeys = new Set(uniquePubkeys)
  const relayLists = await Promise.allSettled(
    relays.map((relay) =>
      queryRelay(
        relay,
        {
          kinds: [10002],
          authors: uniquePubkeys,
          limit: Math.min(uniquePubkeys.length * 2, 500),
        },
        signal,
      ),
    ),
  )
  if (signal?.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')

  const latestRelayLists = new Map<string, Event>()
  for (const result of relayLists) {
    if (result.status !== 'fulfilled') continue
    for (const event of result.value) {
      if (event.kind !== 10002 || !requestedPubkeys.has(event.pubkey)) continue
      const previous = latestRelayLists.get(event.pubkey)
      if (!previous || isPreferredReplaceableEvent(event, previous)) {
        latestRelayLists.set(event.pubkey, event)
      }
    }
  }

  const results = await Promise.allSettled(
    [...buildProfileRelayPlan(relays, uniquePubkeys, latestRelayLists)].map(([relay, authors]) =>
      queryRelay(
        relay,
        {
          kinds: [0],
          authors: [...authors],
          limit: Math.min(authors.size * 2, 200),
        },
        signal,
      ),
    ),
  )
  if (signal?.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')

  const latest = new Map<string, Event>()
  for (const result of results) {
    if (result.status !== 'fulfilled') continue
    for (const event of result.value) {
      if (
        event.kind !== 0 ||
        !requestedPubkeys.has(event.pubkey) ||
        !Number.isSafeInteger(event.created_at) ||
        event.created_at < 0 ||
        event.created_at > Math.floor(Date.now() / 1000) + 300 ||
        !verifyProfileEvent(event)
      ) {
        continue
      }
      const previous = latest.get(event.pubkey)
      if (!previous || isPreferredReplaceableEvent(event, previous)) {
        latest.set(event.pubkey, event)
      }
    }
  }

  const profiles: Record<string, VerifiedProfile> = {}
  for (const [pubkey, event] of latest) {
    try {
      const parsed: unknown = JSON.parse(event.content)
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        profiles[pubkey] = {
          profile: parsed as Record<string, unknown>,
          event,
        }
      }
    } catch {
      // Invalid profile JSON is ignored; the post still renders with its public key.
    }
  }
  return profiles
}

function isPreferredReplaceableEvent(candidate: Event, current: Event): boolean {
  return candidate.created_at > current.created_at ||
    (candidate.created_at === current.created_at &&
      candidate.id.localeCompare(current.id) > 0)
}

function verifyProfileEvent(event: Event): boolean {
  try {
    return verifyEvent(event)
  } catch {
    return false
  }
}

function isCurrentAndVerified(event: Event): boolean {
  return eventValidationFailure(event) === null
}

function eventValidationFailure(event: Event): 'signature' | 'validity' | null {
  if (
    !Number.isSafeInteger(event.created_at) ||
    event.created_at < 0 ||
    event.created_at > Math.floor(Date.now() / 1000) + 300
  ) return 'validity'
  try {
    return verifyEvent(event) ? null : 'signature'
  } catch {
    return 'signature'
  }
}

function describeFilter(filter: Filter): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  if (filter.kinds) result.kinds = filter.kinds
  if (filter.limit !== undefined) result.limit = filter.limit
  if (filter.until !== undefined) result.until = filter.until
  if (filter.since !== undefined) result.since = filter.since
  if (filter.authors) {
    result.authorCount = filter.authors.length
    result.authorEncoding = 'hex'
  }
  if (filter.ids) result.idCount = filter.ids.length
  const tagFilters = Object.keys(filter).filter((key) => key.startsWith('#'))
  if (tagFilters.length) result.tagFilters = tagFilters
  return result
}

