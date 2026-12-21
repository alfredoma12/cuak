import type { Event } from 'nostr-tools'
import { isGarbageContent } from '../nostr/contentQuality'
import { hasExcessCountryHashtags } from '../nostr/countryTags'
import {
  CUAK_BLOCKLIST,
  CUAK_NEVER_FILTER_CATEGORIES,
  MODERATION_LIST_LIMITS,
  MODERATION_SPAM_THRESHOLDS,
  type CuakBlocklistEntry,
} from '../../config/moderation'
import type { SensitiveContentMode } from '../../store/moderationStore'
import { isOfficialAccount } from '../../config/official'

export type ModerationReason =
  | 'cuak_rules'
  | 'blocked_user'
  | 'muted_user'
  | 'muted_word'
  | 'muted_hashtag'
  | 'unreadable_content'
  | 'spam_hashtags'
  | 'spam_mentions'
  | 'spam_no_profile'
  | 'country_hashtag_spam'
  | 'sensitive_content'
  | 'unknown_media'

export type ModerationDecision =
  | { action: 'show' }
  | { action: 'hide'; reason: ModerationReason }
  | { action: 'warn'; reason: 'sensitive_content' | 'unknown_media'; label: string }

export type ModerationSurface = 'feed' | 'profile' | 'thread' | 'notification'
export type ModerationPresentation = 'content' | 'drop' | 'marker' | 'cuak-marker' | 'own-unreadable'

export type ProfilePresence = 'present' | 'missing' | 'unknown'

export function getModerationPresentation(
  decision: ModerationDecision,
  surface: ModerationSurface,
  isOwnProfile: boolean,
): ModerationPresentation {
  if (decision.action !== 'hide') return 'content'
  if (surface === 'notification') return 'drop'
  if (decision.reason === 'unreadable_content') {
    return surface === 'profile' && isOwnProfile ? 'own-unreadable' : 'drop'
  }
  if (decision.reason === 'cuak_rules') {
    return surface === 'profile' || surface === 'thread' ? 'cuak-marker' : 'drop'
  }
  return surface === 'profile' || surface === 'thread'
    ? 'marker'
    : 'drop'
}

export function filterModeratedEvents<T extends Event>(
  evaluated: readonly { event: T; decision: ModerationDecision }[],
  surface: ModerationSurface,
  sessionPubkey?: string,
  viewedProfilePubkey?: string,
): T[] {
  return evaluated
    .filter(({ event, decision }) => {
      const isOwnProfile = Boolean(
        surface === 'profile' &&
        sessionPubkey &&
        viewedProfilePubkey?.toLowerCase() === sessionPubkey.toLowerCase() &&
        event.pubkey.toLowerCase() === sessionPubkey.toLowerCase(),
      )
      const presentation = getModerationPresentation(decision, surface, isOwnProfile)
      return presentation === 'content' ||
        (presentation !== 'drop' && [1, 6].includes(event.kind))
    })
    .map(({ event }) => event)
}

export interface ModerationContext {
  pubkey?: string
  viewedProfilePubkey?: string
  mutedPubkeys: ReadonlySet<string>
  blockedPubkeys: ReadonlySet<string>
  mutedWords: readonly string[]
  mutedHashtags: ReadonlySet<string>
  followingPubkeys: ReadonlySet<string>
  followingLoaded: boolean
  hideUnreadableContent: boolean
  hideHashtagSpam: boolean
  hideUnknownMentionSpam: boolean
  hideNoProfileSpam: boolean
  sensitiveContentMode: SensitiveContentMode
  hideUnknownMedia: boolean
  profilePresence?: ProfilePresence
  blocklist?: readonly CuakBlocklistEntry[]
  cacheKey: string
}

const decisions = new Map<string, ModerationDecision>()
const MAX_DECISIONS = 5000

function evictIfNeeded() {
  if (decisions.size < MAX_DECISIONS) return
  const firstKey = decisions.keys().next().value
  if (firstKey) decisions.delete(firstKey)
}

function isBlocklisted(event: Event, blocklist: readonly CuakBlocklistEntry[]): boolean {
  return blocklist.some(
    (entry: CuakBlocklistEntry) =>
      (entry.id && entry.id.toLowerCase() === event.id.toLowerCase()) ||
      (entry.pubkey && entry.pubkey.toLowerCase() === event.pubkey.toLowerCase()),
  )
}

function hasSensitiveWarning(event: Event): boolean {
  return event.tags.some((tag) => tag[0] === 'content-warning')
}

function hasMedia(event: Event): boolean {
  return event.tags.some((tag) => tag[0] === 'imeta') ||
    /https:\/\/[^\s)]+?\.(?:jpe?g|png|webp|gif)(?:[?#][^\s)]*)?/i.test(event.content)
}

function containsMutedWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`, 'iu').test(text)
}

function cacheKeyFor(event: Event, context: ModerationContext): string {
  const presence = context.profilePresence ?? 'unknown'
  return `${context.cacheKey}:${event.id}:${presence}`
}

export function evaluateModeration(event: Event, context: ModerationContext): ModerationDecision {
  const key = cacheKeyFor(event, context)
  const cached = decisions.get(key)
  if (cached) return cached

  let decision: ModerationDecision = { action: 'show' }
  const author = event.pubkey.toLowerCase()
  const spamExempt =
    !context.followingLoaded ||
    author === context.pubkey?.toLowerCase() ||
    author === context.viewedProfilePubkey?.toLowerCase() ||
    context.followingPubkeys.has(author) ||
    isOfficialAccount(author)

  if (isBlocklisted(event, context.blocklist ?? CUAK_BLOCKLIST)) {
    decision = { action: 'hide', reason: 'cuak_rules' }
  } else {
    const authorDecision = evaluateAuthorModeration(author, context)
    if (authorDecision.action !== 'show') {
      decision = authorDecision
    } else if (event.kind === 1) {
      const text = event.content.toLocaleLowerCase()
      if (
        context.mutedWords.some(
          (word) =>
            word.length <= MODERATION_LIST_LIMITS.wordCharacters &&
            word &&
            containsMutedWord(text, word),
        )
      ) {
        decision = { action: 'hide', reason: 'muted_word' }
      } else if (
        event.tags.some(
          (tag) => tag[0] === 't' && context.mutedHashtags.has((tag[1] ?? '').toLocaleLowerCase()),
        )
      ) {
        decision = { action: 'hide', reason: 'muted_hashtag' }
      } else if (context.hideUnreadableContent && isGarbageContent(event.content)) {
        decision = { action: 'hide', reason: 'unreadable_content' }
      } else if (!spamExempt && hasExcessCountryHashtags(event)) {
        decision = { action: 'hide', reason: 'country_hashtag_spam' }
      } else if (
        !spamExempt &&
        context.hideHashtagSpam &&
        event.tags.filter((tag) => tag[0] === 't').length > MODERATION_SPAM_THRESHOLDS.hashtags
      ) {
        decision = { action: 'hide', reason: 'spam_hashtags' }
      } else if (
        !spamExempt &&
        context.hideUnknownMentionSpam &&
        context.followingLoaded &&
        new Set(
          event.tags
            .filter((tag) => tag[0] === 'p')
            .map((tag) => tag[1]?.toLowerCase())
            .filter(
              (pubkey): pubkey is string =>
                Boolean(pubkey) &&
                pubkey !== context.pubkey &&
                !context.followingPubkeys.has(pubkey),
            ),
        ).size > MODERATION_SPAM_THRESHOLDS.unknownMentions
      ) {
        decision = { action: 'hide', reason: 'spam_mentions' }
      } else if (
        !spamExempt &&
        context.hideNoProfileSpam &&
        context.profilePresence === 'missing'
      ) {
        decision = { action: 'hide', reason: 'spam_no_profile' }
      } else if (hasSensitiveWarning(event) && context.sensitiveContentMode === 'prompt') {
        decision = {
          action: 'warn',
          reason: 'sensitive_content',
          label: event.tags.find((tag) => tag[0] === 'content-warning')?.[1]?.trim() ||
            'Esta publicación puede contener contenido sensible.',
        }
      } else if (
        context.hideUnknownMedia &&
        context.followingLoaded &&
        hasMedia(event) &&
        !context.followingPubkeys.has(author)
      ) {
        decision = {
          action: 'warn',
          reason: 'unknown_media',
          label: 'Medios de una cuenta que no sigues.',
        }
      }
    }
  }

  evictIfNeeded()
  decisions.set(key, decision)
  return decision
}

export function evaluateAuthorModeration(
  pubkey: string,
  context: ModerationContext,
): ModerationDecision {
  const normalized = pubkey.toLowerCase()
  if (CUAK_BLOCKLIST.some((entry) => entry.pubkey?.toLowerCase() === normalized)) {
    return { action: 'hide', reason: 'cuak_rules' }
  }
  if (context.blockedPubkeys.has(normalized)) return { action: 'hide', reason: 'blocked_user' }
  if (context.mutedPubkeys.has(normalized)) return { action: 'hide', reason: 'muted_user' }
  return { action: 'show' }
}

export function clearModerationDecisionCache(): void {
  decisions.clear()
}

export function getNeverFilteredCategories(): readonly string[] {
  return CUAK_NEVER_FILTER_CATEGORIES
}
