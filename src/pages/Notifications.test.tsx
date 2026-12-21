import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { NotificationRow } from './Notifications'
import { useImagePreferenceStore } from '../store/imagePreferenceStore'

vi.mock('../components/Post', () => ({
  Post: ({ event }: { event: Event }) => createElement('article', null, event.content),
}))

describe('identidad en notificaciones', () => {
  it('muestra el nombre y el avatar del autor de una mención', () => {
    const author = 'a'.repeat(64)
    const event: Event = {
      id: 'b'.repeat(64),
      pubkey: author,
      created_at: 20,
      kind: 1,
      tags: [['p', 'f'.repeat(64)]],
      content: 'Hola',
      sig: '',
    }
    useImagePreferenceStore.setState({ loadExternalImagesAutomatically: true })
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(NotificationRow, {
          entry: {
            type: 'post',
            id: event.id,
            event,
            activity: 'mention',
            createdAt: event.created_at,
          },
          profiles: {
            [author]: {
              display_name: 'Alfredo',
              picture: 'https://images.example/avatar.png',
            },
          },
          referencedEvents: {},
          engagements: {},
          onRequireAuth: () => undefined,
          profilePresenceByPubkey: {},
        }),
      ),
    )

    expect(markup).toContain('>Alfredo</a>')
    expect(markup).toContain('src="https://images.example/avatar.png"')
  })
})
