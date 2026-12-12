import { verifyEvent, type Event } from 'nostr-tools/pure'
import { MAX_FUTURE_SKEW_SECONDS } from '../../config/relays'

export function isValidSignedEvent(event: Event, now = Date.now()): boolean {
  if (
    !Number.isSafeInteger(event.created_at) ||
    event.created_at < 0 ||
    event.created_at > Math.floor(now / 1000) + MAX_FUTURE_SKEW_SECONDS
  ) {
    return false
  }

  try {
    return verifyEvent(event)
  } catch {
    return false
  }
}

export function isDisplayableEvent(event: Event, now = Date.now()): boolean {
  return event.kind === 1 && isValidSignedEvent(event, now)
}

export function isRootPost(event: Event): boolean {
  if (event.tags.some((tag) => tag[0] === 'q')) return true
  const eTags = event.tags.filter((tag) => tag[0] === 'e' && tag[1])
  if (eTags.some((tag) => tag[3] === 'root' || tag[3] === 'reply')) return false
  const unmarked = eTags.filter((tag) => !tag[3])
  return unmarked.length === 0
}
