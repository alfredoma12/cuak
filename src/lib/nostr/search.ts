import type { Event } from 'nostr-tools/pure'
import type { Filter } from 'nostr-tools/filter'
import { SEARCH_FALLBACK_RELAYS } from '../../config/searchRelays'
import { fetchEventsByFilter } from './events'

export type SearchResultKind = 'posts' | 'people'

export interface Nip50SearchResult {
  supported: boolean
  events: Event[]
  usedRelays: string[]
  fallbackUsed: boolean
  unknownRelays: string[]
}

export type Nip50SupportStatus = 'supported' | 'unsupported' | 'unknown'

export interface Nip50RelayPlan {
  usedRelays: string[]
  fallbackUsed: boolean
  unknownRelays: string[]
}

interface RelaySearchSupport {
  expiresAt: number
  status: Nip50SupportStatus
}

export interface SearchProfile {
  pubkey: string
  createdAt: number
  metadata: Record<string, unknown>
}

const relaySearchSupportCache = new Map<string, RelaySearchSupport>()
const NIP11_CACHE_TTL_MS = 60 * 60_000
const MAX_NIP11_CONCURRENCY = 5

export function selectNip50Relays(
  configuredRelays: string[],
  supportStatuses: Nip50SupportStatus[],
  fallbackRelays: string[] = SEARCH_FALLBACK_RELAYS,
) {
  const supportedRelays = [...new Set(configuredRelays)].filter(
    (_, index) => supportStatuses[index] === 'supported',
  )
  const fallbackUsed = supportedRelays.length === 0
  const usedRelays = [...new Set(fallbackUsed ? fallbackRelays : supportedRelays)]
    .filter((relay) => {
      try {
        return new URL(relay).protocol === 'wss:'
      } catch {
        return false
      }
    })
  return {
    usedRelays,
    fallbackUsed,
    unknownRelays: [...new Set(configuredRelays)].filter(
      (_, index) => supportStatuses[index] === 'unknown',
    ),
  }
}

export function parseSearchProfiles(events: Event[]): SearchProfile[] {
  const latest = new Map<string, Event>()
  for (const event of events) {
    if (event.kind !== 0) continue
    const previous = latest.get(event.pubkey)
    if (!previous || previous.created_at < event.created_at) {
      latest.set(event.pubkey, event)
    }
  }

  const profiles: SearchProfile[] = []
  for (const event of latest.values()) {
    try {
      const metadata: unknown = JSON.parse(event.content)
      if (typeof metadata === 'object' && metadata !== null && !Array.isArray(metadata)) {
        profiles.push({
          pubkey: event.pubkey,
          createdAt: event.created_at,
          metadata: metadata as Record<string, unknown>,
        })
      }
    } catch {
      continue
    }
  }
  return profiles.sort((a, b) => b.createdAt - a.createdAt)
}

export async function fetchNip50Search(
  relays: string[],
  search: string,
  resultKind: SearchResultKind,
  signal?: AbortSignal,
  onRelayPlan?: (plan: Nip50RelayPlan) => void,
): Promise<Nip50SearchResult> {
  if (signal?.aborted) throw new DOMException('Búsqueda cancelada.', 'AbortError')
  const query = search.trim()
  if (!query) {
    return {
      supported: true,
      events: [],
      usedRelays: [],
      fallbackUsed: false,
      unknownRelays: [],
    }
  }
  if (query.length > 200) {
    throw new Error('La búsqueda debe tener 200 caracteres o menos.')
  }

  const uniqueRelays = [...new Set(relays)]
  const supportResults = await mapWithConcurrency(
    uniqueRelays,
    MAX_NIP11_CONCURRENCY,
    (relay) => getRelaySearchSupport(relay, signal),
  )
  if (signal?.aborted) throw new DOMException('Búsqueda cancelada.', 'AbortError')
  const relayPlan = selectNip50Relays(
    uniqueRelays,
    supportResults.map((result) => result.status),
  )
  onRelayPlan?.(relayPlan)
  if (relayPlan.usedRelays.length === 0) {
    return {
      supported: false,
      events: [],
      ...relayPlan,
    }
  }

  const filter: Filter & { search: string } = {
    kinds: [resultKind === 'posts' ? 1 : 0],
    search: query,
    limit: 30,
  }
  return {
    supported: true,
    events: await fetchEventsByFilter(relayPlan.usedRelays, filter, signal),
    ...relayPlan,
  }
}

async function getRelaySearchSupport(
  relay: string,
  signal?: AbortSignal,
): Promise<Pick<RelaySearchSupport, 'status'>> {
  if (signal?.aborted) throw new DOMException('Búsqueda cancelada.', 'AbortError')
  const cached = relaySearchSupportCache.get(relay)
  if (cached && cached.expiresAt > Date.now()) return cached
  const result = await fetchRelaySearchSupport(relay, signal)
  relaySearchSupportCache.set(relay, {
    ...result,
    expiresAt: Date.now() + NIP11_CACHE_TTL_MS,
  })
  return result
}

async function fetchRelaySearchSupport(
  relay: string,
  signal?: AbortSignal,
): Promise<Pick<RelaySearchSupport, 'status'>> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  const timeout = window.setTimeout(abort, 5_000)

  try {
    const endpoint = new URL(relay)
    if (endpoint.protocol !== 'wss:') {
      return { status: 'unknown' }
    }
    endpoint.protocol = 'https:'
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: 'application/nostr+json' },
      credentials: 'omit',
      mode: 'cors',
      redirect: 'error',
    })
    if (!response.ok) return { status: 'unknown' }
    const body = await response.text()
    if (body.length > 128 * 1024) return { status: 'unknown' }
    const parsed: unknown = JSON.parse(body)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { status: 'unknown' }
    }
    const supportedNips = (parsed as Record<string, unknown>).supported_nips
    if (!Array.isArray(supportedNips)) return { status: 'unknown' }
    return {
      status: supportedNips.some((nip) => nip === 50)
        ? 'supported'
        : 'unsupported',
    }
  } catch (reason) {
    if (signal?.aborted) throw reason
    return { status: 'unknown' }
  } finally {
    window.clearTimeout(timeout)
    signal?.removeEventListener('abort', abort)
  }
}

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  mapper: (value: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length)
  let cursor = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async () => {
      while (cursor < values.length) {
        const index = cursor
        cursor += 1
        results[index] = await mapper(values[index])
      }
    }),
  )
  return results
}
