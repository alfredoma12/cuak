import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { CountryFeedPanel } from './CountryFeedPanel'

const { feed } = vi.hoisted(() => ({
  feed: {
    events: [] as Event[],
    liveEvents: [] as Event[],
    isPending: false,
    isError: false,
    isSuccess: true,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    liveError: '',
    fetchNextPage: vi.fn(),
    refreshFirstPage: vi.fn(),
    loadNewEvents: vi.fn(),
  },
}))

vi.mock('../hooks/useCountryHashtagFeed', () => ({
  useCountryHashtagFeed: () => feed,
}))
vi.mock('../hooks/useProfiles', () => ({
  useProfiles: () => ({ data: {}, profilePresenceByPubkey: {} }),
}))
vi.mock('../hooks/useEngagements', () => ({
  useEngagements: () => ({ engagements: {} }),
}))
vi.mock('../hooks/useReferencedEvents', () => ({
  useReferencedEvents: () => ({ data: [] }),
}))

function renderPanel() {
  return renderToString(
    createElement(
      MemoryRouter,
      null,
      createElement(CountryFeedPanel, {
        onBrowseWorld: () => undefined,
        showLatinAmericaHint: true,
        tags: ['argentina'],
        title: 'Latinoamérica',
      }),
    ),
  )
}

describe('aviso del feed Latinoamérica', () => {
  it('muestra el enlace a Mundo cuando quedan menos de diez notas', () => {
    feed.events = Array.from({ length: 9 }, (_, index) => ({
      id: String(index),
      pubkey: 'pubkey',
      kind: 1,
      content: '',
      created_at: 1,
      sig: '',
      tags: [],
    }))

    const markup = renderPanel()

    expect(markup).toContain('Latinoamérica se llena con los hashtags de país.')
    expect(markup).toMatch(/href="\/"[^>]*>Mundo<\/a>/)
  })

  it('no muestra el aviso cuando quedan diez notas', () => {
    feed.events = Array.from({ length: 10 }, (_, index) => ({
      id: String(index),
      pubkey: 'pubkey',
      kind: 1,
      content: '',
      created_at: 1,
      sig: '',
      tags: [],
    }))

    expect(renderPanel()).not.toContain('Latinoamérica se llena con los hashtags de país.')
  })
})
