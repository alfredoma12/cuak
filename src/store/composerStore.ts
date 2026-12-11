import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Event } from 'nostr-tools/pure'

export type ComposerIntent =
  | { kind: 'note' }
  | { kind: 'reply'; event: Event }
  | { kind: 'quote'; event: Event }

interface ComposerState {
  intent: ComposerIntent | null
  draft: string
  openComposer: (intent: ComposerIntent) => void
  closeComposer: () => void
  setDraft: (draft: string) => void
}

export const useComposerStore = create<ComposerState>()(
  persist(
    (set) => ({
      intent: null,
      draft: '',
      openComposer: (intent) => set({ intent }),
      closeComposer: () => set({ intent: null, draft: '' }),
      setDraft: (draft) => set({ draft }),
    }),
    {
      name: 'cuak-composer-draft',
      partialize: (state) => ({ draft: state.draft }),
    },
  ),
)
