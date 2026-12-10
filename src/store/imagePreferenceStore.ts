import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface ImagePreferenceState {
  loadExternalImagesAutomatically: boolean
  setLoadExternalImagesAutomatically: (enabled: boolean) => void
}

export const useImagePreferenceStore = create<ImagePreferenceState>()(
  persist(
    (set) => ({
      loadExternalImagesAutomatically: true,
      setLoadExternalImagesAutomatically: (enabled) =>
        set({ loadExternalImagesAutomatically: enabled }),
    }),
    { name: 'cuak-image-preferences' },
  ),
)
