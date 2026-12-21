import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface NotificationPreferenceState {
  systemNotificationsEnabled: boolean
  setSystemNotificationsEnabled: (enabled: boolean) => void
}

export const useNotificationPreferenceStore = create<NotificationPreferenceState>()(
  persist(
    (set) => ({
      systemNotificationsEnabled: false,
      setSystemNotificationsEnabled: (systemNotificationsEnabled) =>
        set({ systemNotificationsEnabled }),
    }),
    {
      name: 'cuak-notification-preferences',
      partialize: (state) => ({
        systemNotificationsEnabled: state.systemNotificationsEnabled,
      }),
    },
  ),
)
