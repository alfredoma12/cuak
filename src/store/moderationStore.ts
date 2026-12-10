import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { MODERATION_DEFAULTS, MODERATION_LIST_LIMITS } from '../config/moderation'

export type ModerationSyncMode = 'encrypted' | 'public' | 'local'
export type SensitiveContentMode = 'prompt' | 'show'

export interface ModerationLists {
  mutedPubkeys: string[]
  blockedPubkeys: string[]
  mutedWords: string[]
  mutedHashtags: string[]
  unknownPublicTags: string[][]
  unknownPrivateTags: string[][]
}

export interface SyncedModerationLists {
  mutedPubkeys: string[]
  blockedPubkeys: string[]
  mutedWords: string[]
  mutedHashtags: string[]
}

interface ModerationState extends ModerationLists {
  lastSyncedLists: SyncedModerationLists
  syncMode: ModerationSyncMode
  sensitiveContentMode: SensitiveContentMode
  hideUnknownMedia: boolean
  hideHashtagSpam: boolean
  hideUnknownMentionSpam: boolean
  hideNoProfileSpam: boolean
  revision: number
  addMutedPubkey: (pubkey: string) => void
  removeMutedPubkey: (pubkey: string) => void
  addBlockedPubkey: (pubkey: string) => void
  removeBlockedPubkey: (pubkey: string) => void
  addMutedWord: (word: string) => void
  removeMutedWord: (word: string) => void
  addMutedHashtag: (hashtag: string) => void
  removeMutedHashtag: (hashtag: string) => void
  setSyncMode: (mode: ModerationSyncMode) => void
  setSensitiveContentMode: (mode: SensitiveContentMode) => void
  setHideUnknownMedia: (value: boolean) => void
  setSpamFilter: (filter: 'hashtags' | 'mentions' | 'noProfile', value: boolean) => void
  mergeRemoteLists: (lists: ModerationLists) => void
}

const unique = (values: string[]) => [...new Set(values)]
const validPubkey = (value: string) => /^[0-9a-f]{64}$/i.test(value)
const normalizeWord = (value: string) => value.trim().toLocaleLowerCase()
const normalizeHashtag = (value: string) =>
  value.trim().replace(/^#/, '').toLocaleLowerCase()

export const useModerationStore = create<ModerationState>()(
  persist(
    (set) => ({
      mutedPubkeys: [],
      blockedPubkeys: [],
      mutedWords: [],
      mutedHashtags: [],
      unknownPublicTags: [],
      unknownPrivateTags: [],
      lastSyncedLists: {
        mutedPubkeys: [],
        blockedPubkeys: [],
        mutedWords: [],
        mutedHashtags: [],
      },
      syncMode: MODERATION_DEFAULTS.syncMode,
      sensitiveContentMode: MODERATION_DEFAULTS.sensitiveContentMode,
      hideUnknownMedia: MODERATION_DEFAULTS.hideUnknownMedia,
      hideHashtagSpam: MODERATION_DEFAULTS.hideHashtagSpam,
      hideUnknownMentionSpam: MODERATION_DEFAULTS.hideUnknownMentionSpam,
      hideNoProfileSpam: MODERATION_DEFAULTS.hideNoProfileSpam,
      revision: 0,
      addMutedPubkey: (value) => {
        if (!validPubkey(value)) return
        set((state) => ({
          ...(state.mutedPubkeys.length >= MODERATION_LIST_LIMITS.entries
            ? {}
            : { mutedPubkeys: unique([...state.mutedPubkeys, value.toLowerCase()]) }),
          revision: state.revision + 1,
        }))
      },
      removeMutedPubkey: (value) =>
        set((state) => ({
          mutedPubkeys: state.mutedPubkeys.filter((item) => item !== value),
          revision: state.revision + 1,
        })),
      addBlockedPubkey: (value) => {
        if (!validPubkey(value)) return
        set((state) => ({
          ...(state.blockedPubkeys.length >= MODERATION_LIST_LIMITS.entries
            ? {}
            : { blockedPubkeys: unique([...state.blockedPubkeys, value.toLowerCase()]) }),
          revision: state.revision + 1,
        }))
      },
      removeBlockedPubkey: (value) =>
        set((state) => ({
          blockedPubkeys: state.blockedPubkeys.filter((item) => item !== value),
          revision: state.revision + 1,
        })),
      addMutedWord: (value) => {
        const word = normalizeWord(value)
        if (!word || word.length > MODERATION_LIST_LIMITS.wordCharacters) return
        set((state) => ({
          ...(state.mutedWords.length >= MODERATION_LIST_LIMITS.entries
            ? {}
            : { mutedWords: unique([...state.mutedWords, word]) }),
          revision: state.revision + 1,
        }))
      },
      removeMutedWord: (value) =>
        set((state) => ({
          mutedWords: state.mutedWords.filter((item) => item !== value),
          revision: state.revision + 1,
        })),
      addMutedHashtag: (value) => {
        const hashtag = normalizeHashtag(value)
        if (
          !new RegExp(`^[\\p{L}\\p{N}_-]{1,${MODERATION_LIST_LIMITS.hashtagCharacters}}$`, 'u')
            .test(hashtag)
        ) return
        set((state) => ({
          ...(state.mutedHashtags.length >= MODERATION_LIST_LIMITS.entries
            ? {}
            : { mutedHashtags: unique([...state.mutedHashtags, hashtag]) }),
          revision: state.revision + 1,
        }))
      },
      removeMutedHashtag: (value) =>
        set((state) => ({
          mutedHashtags: state.mutedHashtags.filter((item) => item !== value),
          revision: state.revision + 1,
        })),
      setSyncMode: (syncMode) =>
        set((state) => ({ syncMode, revision: state.revision + 1 })),
      setSensitiveContentMode: (sensitiveContentMode) =>
        set((state) => ({
          sensitiveContentMode,
          revision: state.revision + 1,
        })),
      setHideUnknownMedia: (hideUnknownMedia) =>
        set((state) => ({
          hideUnknownMedia,
          revision: state.revision + 1,
        })),
      setSpamFilter: (filter, value) =>
        set((state) => ({
          hideHashtagSpam: filter === 'hashtags' ? value : state.hideHashtagSpam,
          hideUnknownMentionSpam: filter === 'mentions' ? value : state.hideUnknownMentionSpam,
          hideNoProfileSpam: filter === 'noProfile' ? value : state.hideNoProfileSpam,
          revision: state.revision + 1,
        })),
      mergeRemoteLists: (lists) =>
        set((state) => ({
          mutedPubkeys: unique([...state.mutedPubkeys, ...lists.mutedPubkeys]),
          blockedPubkeys: unique([...state.blockedPubkeys, ...lists.blockedPubkeys]),
          mutedWords: unique([...state.mutedWords, ...lists.mutedWords]),
          mutedHashtags: unique([...state.mutedHashtags, ...lists.mutedHashtags]),
          unknownPublicTags: lists.unknownPublicTags,
          unknownPrivateTags: lists.unknownPrivateTags,
          lastSyncedLists: {
            mutedPubkeys: lists.mutedPubkeys,
            blockedPubkeys: lists.blockedPubkeys,
            mutedWords: lists.mutedWords,
            mutedHashtags: lists.mutedHashtags,
          },
          revision: state.revision + 1,
        })),
    }),
    {
      name: 'cuak-moderation',
      partialize: (state) => ({
        mutedPubkeys: state.mutedPubkeys,
        blockedPubkeys: state.blockedPubkeys,
        mutedWords: state.mutedWords,
        mutedHashtags: state.mutedHashtags,
        unknownPublicTags: state.unknownPublicTags,
        unknownPrivateTags: state.unknownPrivateTags,
        lastSyncedLists: state.lastSyncedLists,
        syncMode: state.syncMode,
        sensitiveContentMode: state.sensitiveContentMode,
        hideUnknownMedia: state.hideUnknownMedia,
        hideHashtagSpam: state.hideHashtagSpam,
        hideUnknownMentionSpam: state.hideUnknownMentionSpam,
        hideNoProfileSpam: state.hideNoProfileSpam,
        revision: state.revision,
      }),
    },
  ),
)
