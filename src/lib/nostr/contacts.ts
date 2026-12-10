import type { Event, EventTemplate } from 'nostr-tools/pure'
import { CONTACT_LIST_READ_QUORUM } from '../../config/relays'
import { fetchEventsByFilter, fetchEventsByFilterQuorum } from './events'

export interface ContactList {
  event: Event | null
  pubkeys: string[]
  tags: string[][]
  content: string
}

function parseContactList(event: Event | null): ContactList {
  const tags = event?.tags.map((tag) => [...tag]) ?? []
  const pubkeys = [...new Set(
    tags
      .filter((tag) => tag[0] === 'p' && /^[0-9a-f]{64}$/i.test(tag[1] ?? ''))
      .map((tag) => tag[1].toLowerCase()),
  )]
  return { event, pubkeys, tags, content: event?.content ?? '' }
}

export async function fetchContactList(
  relays: string[],
  pubkey: string,
  signal?: AbortSignal,
): Promise<ContactList> {
  const events = await fetchEventsByFilter(
    relays,
    { kinds: [3], authors: [pubkey], limit: 20 },
    signal,
  )
  const latest = events
    .filter((event) => event.kind === 3 && event.pubkey === pubkey)
    .sort((a, b) => b.created_at - a.created_at)[0] ?? null
  return parseContactList(latest)
}

export async function fetchContactListForUpdate(
  relays: string[],
  pubkey: string,
  quorum = CONTACT_LIST_READ_QUORUM,
): Promise<ContactList> {
  const { events } = await fetchEventsByFilterQuorum(
    relays,
    { kinds: [3], authors: [pubkey], limit: 20 },
    quorum,
  )
  const latest = events
    .filter((event) => event.kind === 3 && event.pubkey === pubkey)
    .sort((a, b) => b.created_at - a.created_at)[0] ?? null
  return parseContactList(latest)
}

export function createContactListUpdate(
  current: ContactList,
  targetPubkey: string,
  follow: boolean,
): EventTemplate | null {
  const target = targetPubkey.toLowerCase()
  const alreadyFollowing = current.pubkeys.includes(target)
  if (alreadyFollowing === follow) return null

  const tags: string[][] = []
  const seenPubkeys = new Set<string>()
  for (const tag of current.tags) {
    if (tag[0] !== 'p') {
      tags.push([...tag])
      continue
    }
    const pubkey = tag[1]?.toLowerCase()
    if (!pubkey || !/^[0-9a-f]{64}$/i.test(pubkey) || seenPubkeys.has(pubkey)) continue
    seenPubkeys.add(pubkey)
    if (follow || pubkey !== target) tags.push([...tag])
  }
  if (follow) tags.push(['p', target])

  return {
    kind: 3,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: current.content,
  }
}

export async function fetchFollowers(
  relays: string[],
  targetPubkey: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const candidates = await fetchEventsByFilter(
    relays,
    { kinds: [3], '#p': [targetPubkey], limit: 500 },
    signal,
  )
  const authorKeys = [...new Set(candidates.map((event) => event.pubkey))].slice(0, 500)
  if (authorKeys.length === 0) return []

  const latestEvents = await Promise.all(
    Array.from({ length: Math.ceil(authorKeys.length / 100) }, (_, index) =>
      fetchEventsByFilter(
        relays,
        {
          kinds: [3],
          authors: authorKeys.slice(index * 100, index * 100 + 100),
          limit: 200,
        },
        signal,
      ),
    ),
  )
  const latestByAuthor = new Map<string, Event>()
  for (const event of latestEvents.flat()) {
    const previous = latestByAuthor.get(event.pubkey)
    if (!previous || previous.created_at < event.created_at) {
      latestByAuthor.set(event.pubkey, event)
    }
  }
  return [...latestByAuthor.values()]
    .filter((event) =>
      event.tags.some(
        (tag) => tag[0] === 'p' && tag[1]?.toLowerCase() === targetPubkey.toLowerCase(),
      ),
    )
    .map((event) => event.pubkey)
    .sort()
}
