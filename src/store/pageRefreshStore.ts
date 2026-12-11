import { create } from 'zustand'

export type PageRefreshStatus =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'updated'; message: string }
  | { state: 'error'; message: string }

type RefreshHandler = () => Promise<void>

interface PageRefreshState {
  statuses: Record<string, PageRefreshStatus>
  register: (key: string, handler: RefreshHandler) => () => void
  refresh: (key: string) => Promise<boolean>
}

const handlers = new Map<string, Set<RefreshHandler>>()
const lastRefreshAt = new Map<string, number>()
const refreshing = new Set<string>()
const MIN_REFRESH_INTERVAL = 3_000

export const usePageRefreshStore = create<PageRefreshState>((set) => ({
  statuses: {},
  register: (key, handler) => {
    const registered = handlers.get(key) ?? new Set<RefreshHandler>()
    registered.add(handler)
    handlers.set(key, registered)
    return () => {
      registered.delete(handler)
      if (registered.size === 0) handlers.delete(key)
    }
  },
  refresh: async (key) => {
    const now = Date.now()
    const lastRefresh = lastRefreshAt.get(key)
    if (
      refreshing.has(key) ||
      (lastRefresh !== undefined && now - lastRefresh < MIN_REFRESH_INTERVAL)
    ) return false

    const registered = [...(handlers.get(key) ?? [])]
    if (registered.length === 0) return false

    refreshing.add(key)
    lastRefreshAt.set(key, now)
    set((state) => ({
      statuses: { ...state.statuses, [key]: { state: 'loading' } },
    }))
    try {
      await Promise.all(registered.map((handler) => handler()))
      set((state) => ({
        statuses: {
          ...state.statuses,
          [key]: { state: 'updated', message: 'Actualizado' },
        },
      }))
      return true
    } catch (error) {
      set((state) => ({
        statuses: {
          ...state.statuses,
          [key]: {
            state: 'error',
            message: error instanceof Error ? error.message : 'No se pudo actualizar.',
          },
        },
      }))
      return true
    } finally {
      refreshing.delete(key)
    }
  },
}))
