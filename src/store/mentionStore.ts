import { create } from 'zustand'

export interface MentionCandidate {
  pubkey: string
  npub: string
  name: string
}

interface MentionState {
  candidates: MentionCandidate[]
  setCandidates: (candidates: MentionCandidate[]) => void
}

export const useMentionStore = create<MentionState>((set) => ({
  candidates: [],
  setCandidates: (candidates) => set({ candidates }),
}))
