import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface CountryPreferenceState {
  myCountry: string | null
  followedHashtags: string[]
  setMyCountry: (code: string | null) => void
  toggleFollowedHashtag: (hashtag: string) => void
}

export const useCountryPreferenceStore = create<CountryPreferenceState>()(
  persist(
    (set) => ({
      myCountry: null,
      followedHashtags: [],
      setMyCountry: (myCountry) => set({ myCountry }),
      toggleFollowedHashtag: (value) => {
        const hashtag = value.replace(/^#/, '').trim().toLowerCase()
        if (!/^[\p{L}\p{N}_-]{1,64}$/u.test(hashtag)) return
        set((state) => ({
          followedHashtags: state.followedHashtags.includes(hashtag)
            ? state.followedHashtags.filter((tag) => tag !== hashtag)
            : [...state.followedHashtags, hashtag],
        }))
      },
    }),
    {
      name: 'cuak-country-preferences',
      partialize: (state) => ({
        myCountry: state.myCountry,
        followedHashtags: state.followedHashtags,
      }),
    },
  ),
)
