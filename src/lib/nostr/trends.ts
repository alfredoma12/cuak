import type { Event } from 'nostr-tools/pure'
import type { Filter } from 'nostr-tools/filter'
import { queryRelay } from './events'

export type TrendLanguage = 'all' | 'spanish'

export interface TrendingHashtag {
  tag: string
  postCount: number
  authorCount: number
}

const TREND_EVENT_LIMIT = 500
const MAX_CONCURRENT_TREND_RELAYS = 5
const SPANISH_WORDS = new Set([
  'a', 'al', 'algo', 'como', 'con', 'cuando', 'de', 'del', 'donde', 'el',
  'ella', 'en', 'es', 'esta', 'este', 'esto', 'fue', 'gracias', 'hay',
  'hola', 'la', 'las', 'le', 'los', 'más', 'mi', 'muy', 'no', 'o', 'para',
  'pero', 'por', 'porque', 'que', 'se', 'sin', 'sobre', 'su', 'también',
  'un', 'una', 'y', 'ya',
])
const DISTINCTIVE_SPANISH_WORDS = new Set([
  'buenas', 'buenos', 'estamos', 'estoy', 'gracias', 'hoy', 'hola',
  'mañana', 'puedo', 'quiero',
])

export function isSpanishContent(content: string): boolean {
  if (/[ñÑ¿¡áéíóúÁÉÍÓÚüÜ]/u.test(content)) return true
  const words = content.toLowerCase().match(/\p{L}+/gu) ?? []
  if (words.some((word) => DISTINCTIVE_SPANISH_WORDS.has(word))) return true
  let matches = 0
  for (const word of words) {
    if (SPANISH_WORDS.has(word) && ++matches >= 2) return true
  }
  return false
}

export function calculateTrendingHashtags(
  events: Event[],
  language: TrendLanguage = 'all',
): TrendingHashtag[] {
  const seenEvents = new Set<string>()
  const authorsByTag = new Map<string, Set<string>>()
  const postsByTag = new Map<string, number>()

  for (const event of events) {
    if (event.kind !== 1 || seenEvents.has(event.id)) continue
    seenEvents.add(event.id)
    if (language === 'spanish' && !isSpanishContent(event.content)) {
      continue
    }
    const tagsInEvent = new Set(
      event.tags
        .filter((tag) => tag[0] === 't' && typeof tag[1] === 'string')
        .map((tag) => tag[1].trim().replace(/^#/, '').toLowerCase())
        .filter((tag) => /^[\p{L}\p{N}_-]{1,64}$/u.test(tag)),
    )
    for (const tag of tagsInEvent) {
      const authors = authorsByTag.get(tag) ?? new Set<string>()
      authors.add(event.pubkey)
      authorsByTag.set(tag, authors)
      postsByTag.set(tag, (postsByTag.get(tag) ?? 0) + 1)
    }
  }

  return [...authorsByTag.entries()]
    .filter(([, authors]) => authors.size >= 3)
    .map(([tag, authors]) => ({
      tag,
      authorCount: authors.size,
      postCount: postsByTag.get(tag) ?? 0,
    }))
    .sort(
      (a, b) =>
        b.postCount - a.postCount ||
        b.authorCount - a.authorCount ||
        a.tag.localeCompare(b.tag),
    )
    .slice(0, 10)
}

export async function fetchTrendingEvents(
  relays: string[],
  signal?: AbortSignal,
  now = Date.now(),
): Promise<Event[]> {
  const selectedRelays = [...new Set(relays)].slice(0, TREND_EVENT_LIMIT)
  if (selectedRelays.length === 0) {
    throw new Error('Agrega al menos un relay en Ajustes para calcular tendencias.')
  }
  const baseLimit = Math.floor(TREND_EVENT_LIMIT / selectedRelays.length)
  const remainder = TREND_EVENT_LIMIT % selectedRelays.length
  const results: PromiseSettledResult<Event[]>[] = new Array(selectedRelays.length)
  let nextRelayIndex = 0

  const workers = Array.from(
    { length: Math.min(MAX_CONCURRENT_TREND_RELAYS, selectedRelays.length) },
    async () => {
      while (nextRelayIndex < selectedRelays.length) {
        const index = nextRelayIndex
        nextRelayIndex += 1
        const filter: Filter = {
          kinds: [1],
          since: Math.floor(now / 1000) - 24 * 60 * 60,
          limit: baseLimit + (index < remainder ? 1 : 0),
        }
        try {
          results[index] = {
            status: 'fulfilled',
            value: await queryRelay(selectedRelays[index], filter, signal),
          }
        } catch (reason) {
          results[index] = { status: 'rejected', reason }
        }
      }
    },
  )
  await Promise.all(workers)
  if (signal?.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
  const successful = results.flatMap((result) =>
    result?.status === 'fulfilled' ? result.value : [],
  )
  if (successful.length === 0 && results.every((result) => result?.status === 'rejected')) {
    const firstError = results.find(
      (result): result is PromiseRejectedResult => result?.status === 'rejected',
    )?.reason
    throw firstError instanceof Error
      ? firstError
      : new Error('No se pudo consultar ninguno de los relays para tendencias.')
  }
  const since = Math.floor(now / 1000) - 24 * 60 * 60
  const nowSeconds = Math.floor(now / 1000)
  return [...new Map(successful.map((event) => [event.id, event])).values()]
    .filter(
      (event) =>
        event.kind === 1 &&
        event.created_at >= since &&
        event.created_at <= nowSeconds,
    )
    .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
    .slice(0, TREND_EVENT_LIMIT)
}
