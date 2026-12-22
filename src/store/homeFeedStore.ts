import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type HomeFeedTab = 'world' | 'following' | 'latinAmerica' | 'myCountry'

interface HomeFeedState {
  activeTab: HomeFeedTab
  setActiveTab: (tab: HomeFeedTab) => void
}

const homeFeedTabs: HomeFeedTab[] = ['latinAmerica', 'following', 'world', 'myCountry']

export function migrateHomeFeedState(
  persistedState: unknown,
  currentState: HomeFeedState,
  version = 0,
): HomeFeedState {
  if (typeof persistedState !== 'object' || persistedState === null || !('activeTab' in persistedState)) {
    return currentState
  }
  const savedTab = persistedState.activeTab
  const isLegacyWorldDefault = version < 1 &&
    (savedTab === 'world' || savedTab === 'forYou' || savedTab === 'para-ti')
  const migratedTab = isLegacyWorldDefault
    ? 'latinAmerica'
    : homeFeedTabs.find((tab) => tab === savedTab)
  const activeTab = migratedTab ?? currentState.activeTab
  return { ...currentState, activeTab }
}

export const useHomeFeedStore = create<HomeFeedState>()(
  persist(
    (set) => ({
      activeTab: 'latinAmerica',
      setActiveTab: (activeTab) => set({ activeTab }),
    }),
    {
      name: 'cuak-home-feed-preferences',
      version: 1,
      migrate: (persistedState, version) =>
        migrateHomeFeedState(
          persistedState,
          { activeTab: 'latinAmerica', setActiveTab: () => undefined },
          version,
        ),
      partialize: (state) => ({ activeTab: state.activeTab }),
      merge: (persistedState, currentState) =>
        migrateHomeFeedState(persistedState, currentState, 1),
    },
  ),
)
