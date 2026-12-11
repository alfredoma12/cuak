import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type InactivityTimeout = 15 | 60 | 0

interface SessionPreferenceState {
  keepSessionOnDevice: boolean
  inactivityTimeout: InactivityTimeout
  setKeepSessionOnDevice: (enabled: boolean) => void
  setInactivityTimeout: (timeout: InactivityTimeout) => void
}

export const useSessionPreferenceStore = create<SessionPreferenceState>()(
  persist(
    (set) => ({
      keepSessionOnDevice: false,
      inactivityTimeout: 15,
      setKeepSessionOnDevice: (keepSessionOnDevice) => set({ keepSessionOnDevice }),
      setInactivityTimeout: (inactivityTimeout) => set({ inactivityTimeout }),
    }),
    {
      name: 'cuak-session-preferences',
      partialize: (state) => ({
        keepSessionOnDevice: state.keepSessionOnDevice,
        inactivityTimeout: state.inactivityTimeout,
      }),
    },
  ),
)
