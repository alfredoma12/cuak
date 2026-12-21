import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { Thread } from './Thread'
import { useImagePreferenceStore } from '../store/imagePreferenceStore'

const { mockUseThread } = vi.hoisted(() => ({ mockUseThread: vi.fn() }))
vi.mock('../hooks/useThread', () => ({ useThread: mockUseThread }))
vi.mock('../hooks/useProfiles', () => ({
  useProfiles: (pubkeys: string[]) => ({
    data: Object.fromEntries(pubkeys.map((pubkey) => [pubkey, {
      display_name: 'Thread Author',
      picture: 'https://images.example/thread.png',
    }])),
    profilePresenceByPubkey: {},
  }),
}))
vi.mock('../hooks/useEngagements', () => ({
  useEngagements: () => ({ engagements: {} }),
}))
vi.mock('../hooks/useReferencedEvents', () => ({
  useReferencedEvents: () => ({ data: [] }),
}))
vi.mock('../hooks/useModeration', () => ({
  useModerationFilter: (events: Event[]) => events,
}))
vi.mock('../components/Post', async () => {
  const { Avatar } = await import('../components/Avatar')
  const { getProfileDisplayName, getProfilePicture } =
    await import('../lib/display/profileText')
  const { createElement: create } = await import('react')
  return {
    Post: ({ event, profile }: { event: Event; profile?: Record<string, unknown> }) =>
      createElement(
        'article',
        null,
        create(Avatar, {
          name: getProfileDisplayName(profile, event.pubkey),
          picture: getProfilePicture(profile),
        }),
        getProfileDisplayName(profile, event.pubkey),
        event.content,
      ),
  }
})
vi.mock('../store/authStore', () => ({
  useAuthStore: (selector: (state: { session?: undefined }) => unknown) =>
    selector({ session: undefined }),
}))
vi.mock('../store/notificationStore', () => ({
  useNotificationStore: (selector: (state: { markRead: () => void }) => unknown) =>
    selector({ markRead: () => undefined }),
}))

function renderThread() {
  const queryClient = new QueryClient()
  const html = renderToString(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        MemoryRouter,
        { initialEntries: ['/nota/missing-event'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/nota/:id', element: createElement(Thread) }),
        ),
      ),
    ),
  )
  queryClient.clear()
  return html
}

describe('estado de hilo sin evento', () => {
  afterEach(() => vi.clearAllMocks())

  it('muestra el error claro, Reintentar y el enlace para abrir el hilo', () => {
    mockUseThread.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      error: new Error('No se pudo cargar esta publicación todavía.'),
      isFetching: false,
      refetch: vi.fn(),
    })

    const html = renderThread()
    expect(html).toContain('No se pudo cargar esta publicación todavía')
    expect(html).toContain('Reintentar')
    expect(html).toContain('Abrir hilo igualmente')
  })

  it('muestra el perfil del autor en una publicación del hilo', () => {
    const target: Event = {
      id: 'a'.repeat(64),
      pubkey: 'b'.repeat(64),
      created_at: 20,
      kind: 1,
      tags: [],
      content: 'Nota del hilo',
      sig: '',
    }
    useImagePreferenceStore.setState({ loadExternalImagesAutomatically: true })
    mockUseThread.mockReturnValue({
      data: { target, ancestors: [], replies: [] },
      isPending: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    })

    const html = renderThread()

    expect(html).toContain('Thread Author')
    expect(html).toContain('src="https://images.example/thread.png"')
  })
})
