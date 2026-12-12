import { describe, expect, it } from 'vitest'
import type { ModerationReason } from './engine'
import { getModerationCounters, recordModerationDecision, resetModerationCounters } from './stats'

const reasons: ModerationReason[] = [
  'cuak_rules',
  'blocked_user',
  'muted_user',
  'muted_word',
  'muted_hashtag',
  'unreadable_content',
  'spam_hashtags',
  'spam_mentions',
  'spam_no_profile',
  'country_hashtag_spam',
  'sensitive_content',
  'unknown_media',
]

describe('contadores de moderación', () => {
  it('cuenta una vez por evento y regla, incluidas las advertencias', () => {
    resetModerationCounters()
    for (const [index, reason] of reasons.entries()) {
      const decision = reason === 'sensitive_content' || reason === 'unknown_media'
        ? { action: 'warn' as const, reason, label: 'aviso' }
        : { action: 'hide' as const, reason }
      recordModerationDecision(`evento-${index}`, decision)
      recordModerationDecision(`evento-${index}`, decision)
    }

    expect(getModerationCounters()).toMatchObject(
      Object.fromEntries(reasons.map((reason) => [reason, 1])),
    )
    resetModerationCounters()
  })
})
