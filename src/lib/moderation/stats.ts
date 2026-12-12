import { useSyncExternalStore } from 'react'
import type { ModerationDecision } from './engine'
import type { ModerationReason } from './engine'

export type ModerationCounters = Record<ModerationReason, number>

const countedEventIds: Record<ModerationReason, Set<string>> = {
  cuak_rules: new Set(),
  blocked_user: new Set(),
  muted_user: new Set(),
  muted_word: new Set(),
  muted_hashtag: new Set(),
  unreadable_content: new Set(),
  spam_hashtags: new Set(),
  spam_mentions: new Set(),
  spam_no_profile: new Set(),
  country_hashtag_spam: new Set(),
  sensitive_content: new Set(),
  unknown_media: new Set(),
}
const listeners = new Set<() => void>()
const emptyCounters: ModerationCounters = {
  cuak_rules: 0,
  blocked_user: 0,
  muted_user: 0,
  muted_word: 0,
  muted_hashtag: 0,
  unreadable_content: 0,
  spam_hashtags: 0,
  spam_mentions: 0,
  spam_no_profile: 0,
  country_hashtag_spam: 0,
  sensitive_content: 0,
  unknown_media: 0,
}
let snapshot: ModerationCounters = { ...emptyCounters }

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return snapshot
}

export function recordModerationDecision(eventId: string, decision: ModerationDecision): void {
  if (decision.action === 'show') return
  const reason = decision.reason
  if (countedEventIds[reason].has(eventId)) return
  countedEventIds[reason].add(eventId)
  snapshot = {
    ...snapshot,
    [reason]: countedEventIds[reason].size,
  }
  for (const listener of listeners) listener()
}

export function useModerationCounters(): ModerationCounters {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function getModerationCounters(): ModerationCounters {
  return getSnapshot()
}

export function resetModerationCounters(): void {
  for (const ids of Object.values(countedEventIds)) ids.clear()
  snapshot = { ...emptyCounters }
  for (const listener of listeners) listener()
}
