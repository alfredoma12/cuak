import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ContactList } from '../lib/nostr/contacts'

interface ContactStoreState {
  lists: Record<string, ContactList>
  setList: (pubkey: string, list: ContactList) => void
}

export const useContactStore = create<ContactStoreState>()(
  persist(
    (set) => ({
      lists: {},
      setList: (pubkey, list) =>
        set((state) => ({ lists: { ...state.lists, [pubkey]: list } })),
    }),
    {
      name: 'cuak-contact-lists',
      partialize: (state) => ({ lists: state.lists }),
    },
  ),
)
