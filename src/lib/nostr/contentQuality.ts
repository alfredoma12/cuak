import type { Event } from 'nostr-tools/pure'
import { getEmbeddedRepost } from './events'

const URL_PATTERN = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s<>()]+/giu
const BARE_DOMAIN_PATTERN = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>()]*)?/giu
const NOSTR_REFERENCE_PATTERN = /\bnostr:[^\s<>()]+/giu
const HASHTAG_PATTERN = /#[\p{L}\p{N}_-]+/gu
const NIP04_IV_SUFFIX = /\?iv=[A-Za-z0-9+/]+={0,2}$/i
const BASE64_CHARACTER = /[A-Za-z0-9+/=]/g

export function isGarbageContent(content: string): boolean {
  const remaining = content
    .replace(URL_PATTERN, '')
    .replace(BARE_DOMAIN_PATTERN, '')
    .replace(NOSTR_REFERENCE_PATTERN, '')
    .replace(HASHTAG_PATTERN, '')
    .trim()

  if (!remaining) return false
  if (NIP04_IV_SUFFIX.test(remaining)) return true
  if (remaining.length <= 80 || /^\p{L}+$/u.test(remaining)) return false

  const whitespaceCount = remaining.match(/\s/g)?.length ?? 0
  if (whitespaceCount * 100 >= remaining.length) return false

  const base64CharacterCount = remaining.match(BASE64_CHARACTER)?.length ?? 0
  return base64CharacterCount / remaining.length > 0.95
}

export function isUnreadableNote(event: Event, enabled: boolean): boolean {
  if (!enabled) return false
  const displayedEvent = event.kind === 6 ? getEmbeddedRepost(event) : event
  return Boolean(
    displayedEvent?.kind === 1 && isGarbageContent(displayedEvent.content),
  )
}

export function filterUnreadableNotes(
  events: Event[],
  enabled: boolean,
): Event[] {
  return enabled ? events.filter((event) => !isUnreadableNote(event, enabled)) : events
}
