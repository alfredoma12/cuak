import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { Post } from './Post'
import { useImagePreferenceStore } from '../store/imagePreferenceStore'

vi.mock('../hooks/useNostrPublish', () => ({
  AuthenticationRequiredError: class extends Error {},
  useNostrPublish: () => ({ publish: vi.fn(), retry: vi.fn() }),
}))
vi.mock('../hooks/useNip05Verification', () => ({
  useNip05Verification: () => false,
}))
vi.mock('../hooks/useModeration', () => ({
  useModerationDecision: () => ({ action: 'show' }),
}))
vi.mock('./ModerationMenu', () => ({
  ModerationMenu: ({ children }: { children: ReactNode }) =>
    createElement('div', null, children),
}))

describe('identidad en publicaciones', () => {
  it('muestra el nombre y la foto del perfil en la publicación', () => {
    const author = 'a'.repeat(64)
    const event: Event = {
      id: 'b'.repeat(64),
      pubkey: author,
      created_at: 20,
      kind: 1,
      tags: [],
      content: 'Nota visible',
      sig: '',
    }
    const profile = {
      display_name: 'Post Author',
      picture: 'https://images.example/post.png',
    }
    const queryClient = new QueryClient()
    useImagePreferenceStore.setState({ loadExternalImagesAutomatically: true })
    const markup = renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          MemoryRouter,
          null,
          createElement(Post, {
            event,
            profile,
            profiles: { [author]: profile },
            interactive: false,
          }),
        ),
      ),
    )
    queryClient.clear()

    expect(markup).toContain('>Post Author</strong>')
    expect(markup).toContain('src="https://images.example/post.png"')
  })
})
