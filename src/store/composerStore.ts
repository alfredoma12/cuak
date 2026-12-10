import { create } from 'zustand'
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

export const useComposerStore = create<ComposerState>((set) => ({
  intent: null,
  draft: '',
  openComposer: (intent) => set({ intent, draft: '' }),
  closeComposer: () => set({ intent: null, draft: '' }),
  setDraft: (draft) => set({ draft }),
}))
