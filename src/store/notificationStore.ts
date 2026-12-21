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
        set((state) => {
          const previous = state.lastReadByPubkey[pubkey] ?? 0
          const nextTimestamp = Math.max(previous, timestamp)
          if (previous === nextTimestamp) return state
          return {
            lastReadByPubkey: {
              ...state.lastReadByPubkey,
              [pubkey]: nextTimestamp,
            },
          }
        }),
    }),
    {
      name: 'cuak-notifications',
      partialize: (state) => ({ lastReadByPubkey: state.lastReadByPubkey }),
    },
  ),
)
