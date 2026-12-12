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

export function useModerationContext(
  profilePresence: ProfilePresence = 'unknown',
  viewedProfilePubkey?: string,
) {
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
      viewedProfilePubkey ?? '',
      hideUnreadableContent,
      !session || contacts.isSuccess,
      [...followingPubkeys].sort().join(','),
      profilePresence,
    ].join(':')
    return {
      pubkey: session?.pubkey,
      viewedProfilePubkey,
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
    viewedProfilePubkey,
  ])
}

export function useModerationFilter<T extends Event>(
  events: readonly T[],
  profilePresenceByPubkey?: Readonly<Record<string, ProfilePresence>>,
  viewedProfilePubkey?: string,
  keepHiddenNotes = false,
): T[] {
  const baseContext = useModerationContext('unknown', viewedProfilePubkey)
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
    if (import.meta.env.DEV) {
      const discarded: Record<string, number> = {}
      for (const { decision } of evaluated) {
        if (decision.action === 'hide') {
          discarded[decision.reason] = (discarded[decision.reason] ?? 0) + 1
        }
      }
      console.debug('[Cuak dev] Moderación', {
        received: events.length,
        discarded,
      })
    }
  }, [evaluated])

  return useMemo(
    () =>
      evaluated
        .filter(({ event, decision }) =>
          decision.action !== 'hide' ||
          (keepHiddenNotes && [1, 6].includes(event.kind)),
        )
        .map(({ event }) => event),
    [evaluated, keepHiddenNotes],
  )
}

export function useModerationDecision(
  event: Event,
  profilePresence: ProfilePresence = 'unknown',
  viewedProfilePubkey?: string,
): ModerationDecision {
  const context = useModerationContext(profilePresence, viewedProfilePubkey)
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
