import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface NotificationState {
  lastReadByPubkey: Record<string, number>
  markRead: (pubkey: string, timestamp?: number) => void
}

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set) => ({
      lastReadByPubkey: {},
      markRead: (pubkey, timestamp = Date.now()) =>
        set((state) => ({
          lastReadByPubkey: {
            ...state.lastReadByPubkey,
            [pubkey]: timestamp,
          },
        })),
    }),
    {
      name: 'cuak-notifications',
      partialize: (state) => ({ lastReadByPubkey: state.lastReadByPubkey }),
    },
  ),
)
