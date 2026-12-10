import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { MODERATION_DEFAULTS } from '../config/moderation'

interface PrivacyPreferenceState {
  verifyNip05Automatically: boolean
  trendLanguage: 'all' | 'spanish'
  hideUnreadableContent: boolean
  setVerifyNip05Automatically: (enabled: boolean) => void
  setTrendLanguage: (language: 'all' | 'spanish') => void
  setHideUnreadableContent: (enabled: boolean) => void
}

export const usePrivacyPreferenceStore = create<PrivacyPreferenceState>()(
  persist(
    (set) => ({
      verifyNip05Automatically: true,
      trendLanguage: 'spanish',
      hideUnreadableContent: MODERATION_DEFAULTS.hideUnreadableContent,
      setVerifyNip05Automatically: (enabled) =>
        set({ verifyNip05Automatically: enabled }),
      setTrendLanguage: (trendLanguage) => set({ trendLanguage }),
      setHideUnreadableContent: (hideUnreadableContent) =>
        set({ hideUnreadableContent }),
    }),
    { name: 'cuak-privacy-preferences' },
  ),
)
