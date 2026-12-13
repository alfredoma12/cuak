import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type HomeFeedTab = 'world' | 'following' | 'latinAmerica' | 'myCountry'

interface HomeFeedState {
  activeTab: HomeFeedTab
  setActiveTab: (tab: HomeFeedTab) => void
}

const homeFeedTabs: HomeFeedTab[] = ['world', 'following', 'latinAmerica', 'myCountry']

export function migrateHomeFeedState(
  persistedState: unknown,
  currentState: HomeFeedState,
): HomeFeedState {
  if (typeof persistedState !== 'object' || persistedState === null || !('activeTab' in persistedState)) {
    return currentState
  }
  const savedTab = persistedState.activeTab
  const migratedTab = savedTab === 'forYou' || savedTab === 'para-ti'
    ? 'world'
    : homeFeedTabs.find((tab) => tab === savedTab)
  const activeTab = migratedTab ?? currentState.activeTab
  return { ...currentState, activeTab }
}

export const useHomeFeedStore = create<HomeFeedState>()(
  persist(
    (set) => ({
      activeTab: 'world',
      setActiveTab: (activeTab) => set({ activeTab }),
    }),
    {
      name: 'cuak-home-feed-preferences',
      partialize: (state) => ({ activeTab: state.activeTab }),
      merge: migrateHomeFeedState,
    },
  ),
)
