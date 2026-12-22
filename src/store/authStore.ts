import { create } from 'zustand'
import type { SimplePool } from 'nostr-tools/pool'
import type { BunkerPointer, BunkerSigner } from 'nostr-tools/nip46'

export type AuthMethod = 'local' | 'nip07' | 'nip46'

export interface AuthSession {
  pubkey: string
  npub: string
  displayName: string
  method: AuthMethod
  privateKey: Uint8Array | null
  backupConfirmed: boolean
  bunkerSigner?: BunkerSigner
  bunkerPool?: SimplePool
  bunkerClientKey?: Uint8Array
  bunkerRelays?: string[]
  bunkerConnection?: {
    uri: string
    bunkerPointer?: BunkerPointer
  }
}

interface AuthState {
  session: AuthSession | null
  readOnly: boolean
  setSession: (session: AuthSession) => void
  enterReadOnly: () => void
  clearSession: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  readOnly: false,
  setSession: (session) => set({ session, readOnly: false }),
  enterReadOnly: () => set({ session: null, readOnly: true }),
  clearSession: () => set({ session: null, readOnly: false }),
}))

export async function disposeAuthSession(
  session: AuthSession | null,
): Promise<void> {
  if (!session) return
  session.privateKey?.fill(0)
  session.bunkerClientKey?.fill(0)
  try {
    await session.bunkerSigner?.close()
  } finally {
    session.bunkerPool?.close(session.bunkerRelays ?? [])
  }
}
