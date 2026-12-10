import { create } from 'zustand'

export type HomeFeedTab = 'forYou' | 'following'

interface HomeFeedState {
  activeTab: HomeFeedTab
  setActiveTab: (tab: HomeFeedTab) => void
}

export const useHomeFeedStore = create<HomeFeedState>((set) => ({
  activeTab: 'forYou',
  setActiveTab: (activeTab) => set({ activeTab }),
}))
