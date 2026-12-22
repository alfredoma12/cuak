import type { Event } from 'nostr-tools/pure'
import { isValidSignedEvent } from './validation'

const STORAGE_KEY = 'cuak-local-profile-events-v1'
const MAX_EVENTS = 50

function isStoredEvent(value: unknown): value is Event {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.id === 'string' &&
    /^[0-9a-f]{64}$/i.test(candidate.id) &&
    typeof candidate.pubkey === 'string' &&
    /^[0-9a-f]{64}$/i.test(candidate.pubkey) &&
    typeof candidate.created_at === 'number' &&
    Number.isSafeInteger(candidate.created_at) &&
    typeof candidate.kind === 'number' &&
    Array.isArray(candidate.tags) &&
    candidate.tags.every((tag) =>
      Array.isArray(tag) && tag.every((part) => typeof part === 'string'),
    ) &&
    typeof candidate.content === 'string' &&
    typeof candidate.sig === 'string' &&
    isValidSignedEvent(value as Event)
  )
}

function readStoredEvents(): Event[] {
  const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  return Array.isArray(parsed) ? parsed.filter(isStoredEvent) : []
}

export function saveLocalProfileEvent(event: Event): boolean {
  if (!isValidSignedEvent(event)) return false
  try {
    const events = readStoredEvents().filter((item) => item.id !== event.id)
    events.unshift(event)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(events.slice(0, MAX_EVENTS)))
    return true
  } catch {
    return false
  }
}

export function getLocalProfileEvents(pubkey: string): Event[] {
  try {
    return readStoredEvents().filter((event) => event.pubkey === pubkey && event.kind === 1)
  } catch {
    return []
  }
}
