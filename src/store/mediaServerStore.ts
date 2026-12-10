import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_MEDIA_SERVERS } from '../config/media'
import { normalizeMediaServerUrl } from '../lib/media/serverUrl'
import type { MediaServer, MediaServerProtocol } from '../lib/media/types'

interface MediaServerState {
  servers: MediaServer[]
  addServer: (url: string, protocol: MediaServerProtocol) => void
  removeServer: (id: string) => void
}

export const useMediaServerStore = create<MediaServerState>()(
  persist(
    (set, get) => ({
      servers: DEFAULT_MEDIA_SERVERS,
      addServer: (input, protocol) => {
        const url = normalizeMediaServerUrl(input, protocol)
        const id = `${protocol}:${url}`
        if (get().servers.some((server) => server.id === id)) {
          throw new Error('Ese servidor ya está en la lista.')
        }
        set((state) => ({ servers: [...state.servers, { id, url, protocol }] }))
      },
      removeServer: (id) =>
        set((state) => ({
          servers: state.servers.filter((server) => server.id !== id),
        })),
    }),
    {
      name: 'cuak-media-servers',
      partialize: (state) => ({ servers: state.servers }),
    },
  ),
)
