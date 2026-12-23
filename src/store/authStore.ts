import { create } from 'zustand'
import type { SimplePool } from 'nostr-tools/pool'
import type { BunkerPointer, BunkerSigner } from 'nostr-tools/nip46'
import {
  readSharedAuthLogoutEpoch,
  type SharedLogoutEpoch,
} from '../lib/auth/sessionPersistence'

export type AuthMethod = 'local' | 'nip07' | 'nip46'
export const UNKNOWN_SHARED_AUTH_EPOCH = 'unknown'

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
  localGeneration?: number
  sharedLogoutEpoch?: SharedLogoutEpoch | null
}

interface AuthState {
  session: AuthSession | null
  readOnly: boolean
  setSession: (session: AuthSession) => void
  enterReadOnly: () => void
  clearSession: () => void
}

let authSessionGeneration = 0
let sharedAuthLogoutEpoch: SharedLogoutEpoch | null = null
export function getAuthSessionGeneration(): number {
  return authSessionGeneration
}

export function isAuthSessionGenerationCurrent(generation: number): boolean {
  return generation === authSessionGeneration
}

export function setSharedAuthLogoutEpoch(epoch: SharedLogoutEpoch | null): void {
  sharedAuthLogoutEpoch = epoch
}

export function getSharedAuthLogoutEpoch(): SharedLogoutEpoch | null {
  return sharedAuthLogoutEpoch
}

export function setCrossTabLogoutSyncAvailable(available: boolean): void {
  void available
}

export async function isSharedAuthLogoutEpochCurrent(
  epoch: SharedLogoutEpoch | null,
): Promise<boolean> {
  if (epoch === null || epoch === UNKNOWN_SHARED_AUTH_EPOCH) return false
  try {
    return (await readSharedAuthLogoutEpoch()) === epoch
  } catch {
    return false
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  readOnly: false,
  setSession: (session) => {
    const generation = ++authSessionGeneration
    const hasSharedEpoch = Object.prototype.hasOwnProperty.call(
      session,
      'sharedLogoutEpoch',
    )
    set({
      session: {
        ...session,
        localGeneration: generation,
        sharedLogoutEpoch: hasSharedEpoch
          ? session.sharedLogoutEpoch
          : sharedAuthLogoutEpoch,
      },
      readOnly: false,
    })
  },
  enterReadOnly: () => {
    authSessionGeneration += 1
    set({ session: null, readOnly: true })
  },
  clearSession: () => {
    authSessionGeneration += 1
    set({ session: null, readOnly: false })
  },
}))

export function setAuthSessionForGeneration(
  session: AuthSession,
  expectedGeneration: number,
  sharedEpoch: SharedLogoutEpoch | null,
): boolean {
  if (!isAuthSessionGenerationCurrent(expectedGeneration)) return false
  useAuthStore.getState().setSession({
    ...session,
    sharedLogoutEpoch: sharedEpoch,
  })
  return true
}

export async function isAuthSessionCurrent(session: AuthSession): Promise<boolean> {
  if (
    (useAuthStore.getState().session !== null &&
      useAuthStore.getState().session !== session) ||
    session.localGeneration !== authSessionGeneration
  ) return false

  return isSharedAuthLogoutEpochCurrent(session.sharedLogoutEpoch ?? null)
}

export async function assertAuthSessionCurrent(session: AuthSession): Promise<void> {
  if (await isAuthSessionCurrent(session)) return
  if (useAuthStore.getState().session === session) {
    await invalidateAuthSession()
  }
  throw new Error('No se pudo confirmar que la sesión siga vigente. Vuelve a iniciar sesión.')
}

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

export async function invalidateAuthSession(): Promise<void> {
  const session = useAuthStore.getState().session
  authSessionGeneration += 1
  useAuthStore.getState().clearSession()
  await disposeAuthSession(session)
}
