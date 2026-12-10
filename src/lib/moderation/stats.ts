import { useSyncExternalStore } from 'react'
import type { ModerationDecision } from './engine'

export type SpamFilterReason = 'spam_hashtags' | 'spam_mentions' | 'spam_no_profile'
export type ModerationCounters = Record<SpamFilterReason, number>

const hiddenIds: Record<SpamFilterReason, Set<string>> = {
  spam_hashtags: new Set(),
  spam_mentions: new Set(),
  spam_no_profile: new Set(),
}
const listeners = new Set<() => void>()
let snapshot: ModerationCounters = {
  spam_hashtags: 0,
  spam_mentions: 0,
  spam_no_profile: 0,
}

function isSpamFilterReason(reason: string): reason is SpamFilterReason {
  return reason === 'spam_hashtags' ||
    reason === 'spam_mentions' ||
    reason === 'spam_no_profile'
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return snapshot
}

export function recordModerationDecision(eventId: string, decision: ModerationDecision): void {
  if (decision.action !== 'hide' || !isSpamFilterReason(decision.reason)) return
  const reason = decision.reason
  if (hiddenIds[reason].has(eventId)) return
  hiddenIds[reason].add(eventId)
  snapshot = {
    ...snapshot,
    [reason]: hiddenIds[reason].size,
  }
  for (const listener of listeners) listener()
}

export function useModerationCounters(): ModerationCounters {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
