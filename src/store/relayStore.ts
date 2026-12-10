import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_RELAYS } from '../config/relays'
import { normalizeRelayUrl } from '../lib/nostr/relayUrl'

export type RelayConnectionState =
  | 'connecting'
  | 'connected'
  | 'retrying'
  | 'unavailable'

export interface RelayStatus {
  state: RelayConnectionState
  message?: string
  retryAt?: number
  consecutiveFailures?: number
}

interface RelayState {
  relays: string[]
  userRelayPubkey: string | null
  userReadRelays: string[]
  userWriteRelays: string[]
  readRelays: string[]
  writeRelays: string[]
  monitorRelays: string[]
  addRelay: (value: string) => void
  removeRelay: (url: string) => void
  setUserRelayList: (pubkey: string, read: string[], write: string[]) => void
  clearUserRelayList: () => void
}

interface RelayStatusState {
  statuses: Record<string, RelayStatus>
  setStatus: (url: string, status: RelayStatus) => void
  removeStatus: (url: string) => void
}

export const useRelayStore = create<RelayState>()(
  persist(
    (set) => ({
      relays: [...DEFAULT_RELAYS],
      userRelayPubkey: null,
      userReadRelays: [],
      userWriteRelays: [],
      readRelays: [...DEFAULT_RELAYS],
      writeRelays: [...DEFAULT_RELAYS],
      monitorRelays: [...DEFAULT_RELAYS],
      addRelay: (value) => {
        const url = normalizeRelayUrl(value)
        if (!url) throw new Error('Escribe una dirección wss:// válida.')
        set((state) =>
          state.relays.includes(url)
            ? state
            : {
                relays: [...state.relays, url],
                readRelays: [...new Set([...state.relays, url, ...state.userReadRelays])],
                writeRelays: [...new Set([...state.relays, url, ...state.userWriteRelays])],
                monitorRelays: [...new Set([
                  ...state.relays,
                  url,
                  ...state.userReadRelays,
                  ...state.userWriteRelays,
                ])],
              },
        )
      },
      removeRelay: (url) =>
        set((state) => {
          const relays = state.relays.filter((relay) => relay !== url)
          return {
            relays,
            readRelays: [...new Set([...relays, ...state.userReadRelays])],
            writeRelays: [...new Set([...relays, ...state.userWriteRelays])],
            monitorRelays: [...new Set([
              ...relays,
              ...state.userReadRelays,
              ...state.userWriteRelays,
            ])],
          }
        }),
      setUserRelayList: (pubkey, read, write) =>
        set((state) => {
          if (state.userRelayPubkey && state.userRelayPubkey !== pubkey) return state
          return {
            userRelayPubkey: pubkey,
            userReadRelays: read,
            userWriteRelays: write,
            readRelays: [...new Set([...state.relays, ...read])],
            writeRelays: [...new Set([...state.relays, ...write])],
            monitorRelays: [...new Set([...state.relays, ...read, ...write])],
          }
        }),
      clearUserRelayList: () =>
        set((state) => ({
          userRelayPubkey: null,
          userReadRelays: [],
          userWriteRelays: [],
          readRelays: [...state.relays],
          writeRelays: [...state.relays],
          monitorRelays: [...state.relays],
        })),
    }),
    {
      name: 'cuak-relays',
      partialize: (state) => ({ relays: state.relays }),
      merge: (persisted, current) => {
        if (typeof persisted !== 'object' || persisted === null || !('relays' in persisted)) {
          return current
        }
        const storedRelays = persisted.relays
        if (!Array.isArray(storedRelays)) return current
        const validRelays = storedRelays.flatMap((relay) => {
          if (typeof relay !== 'string') return []
          const normalized = normalizeRelayUrl(relay)
          return normalized && normalized !== 'wss://relay.nostr.band'
            ? [normalized]
            : []
        })
        const relays = [...new Set(validRelays)]
        const configured = relays.length ? relays : [...DEFAULT_RELAYS]
        return {
          ...current,
          relays: configured,
          userRelayPubkey: null,
          userReadRelays: [],
          userWriteRelays: [],
          readRelays: configured,
          writeRelays: configured,
          monitorRelays: configured,
        }
      },
    },
  ),
)

export const useRelayStatusStore = create<RelayStatusState>((set) => ({
  statuses: {},
  setStatus: (url, status) =>
    set((state) => ({
      statuses: { ...state.statuses, [url]: status },
    })),
  removeStatus: (url) =>
    set((state) => {
      const { [url]: _removed, ...statuses } = state.statuses
      return { statuses }
    }),
}))
