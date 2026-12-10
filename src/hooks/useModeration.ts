import { useEffect, useMemo } from 'react'
import type { Event } from 'nostr-tools/pure'
import { useContacts } from './useContacts'
import { useAuthStore } from '../store/authStore'
import { useModerationStore } from '../store/moderationStore'
import { usePrivacyPreferenceStore } from '../store/privacyPreferenceStore'
import { useProfiles } from './useProfiles'
import {
  evaluateModeration,
  evaluateAuthorModeration,
  type ModerationContext,
  type ModerationDecision,
  type ProfilePresence,
} from '../lib/moderation/engine'
import { recordModerationDecision } from '../lib/moderation/stats'
import { MODERATION_LIST_LIMITS } from '../config/moderation'

export function useModerationContext(profilePresence: ProfilePresence = 'unknown') {
  const session = useAuthStore((state) => state.session)
  const moderation = useModerationStore()
  const hideUnreadableContent = usePrivacyPreferenceStore(
    (state) => state.hideUnreadableContent,
  )
  const contacts = useContacts(session?.pubkey)
  const followingPubkeys = useMemo(
    () => new Set(contacts.data?.pubkeys.map((pubkey) => pubkey.toLowerCase()) ?? []),
    [contacts.data?.pubkeys],
  )

  return useMemo<ModerationContext>(() => {
    const cacheKey = [
      moderation.revision,
      session?.pubkey ?? '',
      hideUnreadableContent,
      !session || contacts.isSuccess,
      [...followingPubkeys].sort().join(','),
      profilePresence,
    ].join(':')
    return {
      pubkey: session?.pubkey,
      mutedPubkeys: new Set(
        moderation.mutedPubkeys.slice(0, MODERATION_LIST_LIMITS.entries)
          .map((pubkey) => pubkey.toLowerCase()),
      ),
      blockedPubkeys: new Set(
        moderation.blockedPubkeys.slice(0, MODERATION_LIST_LIMITS.entries)
          .map((pubkey) => pubkey.toLowerCase()),
      ),
      mutedWords: moderation.mutedWords
        .slice(0, MODERATION_LIST_LIMITS.entries)
        .filter((word) => word.length <= MODERATION_LIST_LIMITS.wordCharacters),
      mutedHashtags: new Set(
        moderation.mutedHashtags.slice(0, MODERATION_LIST_LIMITS.entries)
          .map((tag) => tag.toLowerCase()),
      ),
      followingPubkeys,
      followingLoaded: !session || contacts.isSuccess,
      hideUnreadableContent,
      hideHashtagSpam: moderation.hideHashtagSpam,
      hideUnknownMentionSpam: moderation.hideUnknownMentionSpam,
      hideNoProfileSpam: moderation.hideNoProfileSpam,
      sensitiveContentMode: moderation.sensitiveContentMode,
      hideUnknownMedia: moderation.hideUnknownMedia,
      profilePresence,
      cacheKey,
    }
  }, [
    contacts.isSuccess,
    followingPubkeys,
    hideUnreadableContent,
    moderation.blockedPubkeys,
    moderation.hideHashtagSpam,
    moderation.hideNoProfileSpam,
    moderation.hideUnknownMedia,
    moderation.hideUnknownMentionSpam,
    moderation.mutedHashtags,
    moderation.mutedPubkeys,
    moderation.mutedWords,
    moderation.revision,
    moderation.sensitiveContentMode,
    profilePresence,
    session?.pubkey,
  ])
}

export function useModerationFilter<T extends Event>(
  events: readonly T[],
  profilePresenceByPubkey?: Readonly<Record<string, ProfilePresence>>,
): T[] {
  const baseContext = useModerationContext()
  const checkProfilePresence = useModerationStore((state) => state.hideNoProfileSpam)
  const authorsToCheck = useMemo(
    () => checkProfilePresence
      ? [...new Set(events.map((event) => event.pubkey))]
      : [],
    [checkProfilePresence, events],
  )
  const profileQuery = useProfiles(authorsToCheck, 500)
  const resolvedPresence = useMemo(
    () => ({
      ...profileQuery.profilePresenceByPubkey,
      ...profilePresenceByPubkey,
    }),
    [profilePresenceByPubkey, profileQuery.profilePresenceByPubkey],
  )
  const evaluated = useMemo(
    () =>
      events.map((event) => {
        const profilePresence = resolvedPresence[event.pubkey] ?? 'unknown'
        const context: ModerationContext = profilePresence === baseContext.profilePresence
          ? baseContext
          : {
              ...baseContext,
              profilePresence,
              cacheKey: `${baseContext.cacheKey}:${profilePresence}`,
            }
        return { event, decision: evaluateModeration(event, context) }
      }),
    [baseContext, events, resolvedPresence],
  )

  useEffect(() => {
    for (const { event, decision } of evaluated) {
      recordModerationDecision(event.id, decision)
    }
  }, [evaluated])

  return useMemo(
    () =>
      evaluated
        .filter(({ event, decision }) =>
          decision.action !== 'hide' ||
          (decision.reason === 'cuak_rules' && [1, 6].includes(event.kind)),
        )
        .map(({ event }) => event),
    [evaluated],
  )
}

export function useModerationDecision(
  event: Event,
  profilePresence: ProfilePresence = 'unknown',
): ModerationDecision {
  const context = useModerationContext(profilePresence)
  const decision = useMemo(
    () => evaluateModeration(event, context),
    [context, event],
  )
  useEffect(() => {
    recordModerationDecision(event.id, decision)
  }, [decision, event.id])
  return decision
}

export function useModeratedAuthor(pubkey: string): ModerationDecision {
  const context = useModerationContext()
  return useMemo(
    () => evaluateAuthorModeration(pubkey, context),
    [context, pubkey],
  )
}
