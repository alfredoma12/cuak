import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { Thread } from './Thread'

const { mockUseThread } = vi.hoisted(() => ({ mockUseThread: vi.fn() }))
vi.mock('../hooks/useThread', () => ({ useThread: mockUseThread }))
vi.mock('../hooks/useProfiles', () => ({
  useProfiles: () => ({ data: {}, profilePresenceByPubkey: {} }),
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
vi.mock('../components/Post', () => ({
  Post: ({ event }: { event: Event }) => createElement('article', null, event.content),
}))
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
})
