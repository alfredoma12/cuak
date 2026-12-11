import type { Event } from 'nostr-tools/pure'
import { getEmbeddedRepost } from './events'

const URL_PATTERN = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s<>()]+/giu
const BARE_DOMAIN_PATTERN = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>()]*)?/giu
const NOSTR_REFERENCE_PATTERN = /\bnostr:[^\s<>()]+/giu
const HASHTAG_PATTERN = /#[\p{L}\p{N}_-]+/gu
const NIP04_IV_SUFFIX = /\?iv=[A-Za-z0-9+/]+={0,2}$/i
const BASE64_CHARACTER = /[A-Za-z0-9+/=]/g
const HEX_ONLY = /^[0-9a-f]+$/i

export function isGarbageContent(content: string): boolean {
  const rawTrimmed = content.trim()
  const remaining = content
    .replace(URL_PATTERN, '')
    .replace(BARE_DOMAIN_PATTERN, '')
    .replace(NOSTR_REFERENCE_PATTERN, '')
    .replace(HASHTAG_PATTERN, '')
    .trim()

  if (!remaining) return false
  if (NIP04_IV_SUFFIX.test(remaining)) return true
  if (HEX_ONLY.test(remaining) && remaining.length >= 32) return true
  for (const candidate of [remaining, rawTrimmed]) {
    if (!/^(?:\{|\[)/.test(candidate)) continue
    try {
      JSON.parse(candidate)
      return true
    } catch {
      // Continue with the content heuristics for incomplete JSON-like text.
    }
  }
  if (remaining.length > 40) {
    const letters = remaining.match(/\p{L}/gu)?.length ?? 0
    const spaces = remaining.match(/\s/gu)?.length ?? 0
    if ((letters + spaces) / remaining.length < 0.3) return true
  }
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
