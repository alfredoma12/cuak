import { describe, expect, it } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { calculateTrendingHashtags } from './trends'

function note(
  id: string,
  pubkey: string,
  tags: string[][],
): Event {
  return {
    id,
    pubkey,
    created_at: 1,
    kind: 1,
    tags,
    content: '',
    sig: '',
  }
}

describe('cálculo de tendencias', () => {
  it('normaliza mayúsculas y cuenta publicaciones y autores distintos', () => {
    const first = note('a', 'author-1', [['t', 'Nostr'], ['t', 'NOSTR']])
    const events = [
      first,
      note('b', 'author-1', [['t', '#nostr']]),
      note('c', 'author-2', [['t', 'nostr']]),
      note('d', 'author-3', [['t', 'NOSTR']]),
      first,
    ]

    expect(calculateTrendingHashtags(events)).toEqual([
      { tag: 'nostr', postCount: 4, authorCount: 3 },
    ])
  })

  it('excluye hashtags usados por menos de tres autores', () => {
    const events = [
      note('a', 'author-1', [['t', 'spam']]),
      note('b', 'author-2', [['t', 'spam']]),
      note('c', 'author-1', [['t', 'solo']]),
      note('d', 'author-1', [['t', 'solo']]),
    ]

    expect(calculateTrendingHashtags(events)).toEqual([])
  })

  it('devuelve como máximo las diez tendencias principales', () => {
    const events = Array.from({ length: 11 }, (_, tagIndex) =>
      Array.from({ length: 3 }, (_, authorIndex) =>
        note(
          `${tagIndex}-${authorIndex}`,
          `author-${authorIndex}`,
          [['t', `topic${tagIndex}`]],
        ),
      ),
    ).flat()

    expect(calculateTrendingHashtags(events)).toHaveLength(10)
  })

  it('filtra por español', () => {
    const events = [
      note('es-1', 'author-1', [['t', 'cuak']]),
      note('es-2', 'author-2', [['t', 'cuak']]),
      note('es-3', 'author-3', [['t', 'cuak']]),
      note('en-1', 'author-4', [['t', 'cuak']]),
      note('en-2', 'author-5', [['t', 'cuak']]),
      note('en-3', 'author-6', [['t', 'cuak']]),
    ]
    events[0].content = '¡Qué bonito!'
    events[1].content = 'Una nota para todos'
    events[2].content = 'Hola, gracias por leer'
    events[3].content = 'A post about this topic'
    events[4].content = 'Another post about a topic'
    events[5].content = 'A third English post'

    expect(calculateTrendingHashtags(events, 'spanish')).toEqual([
      { tag: 'cuak', postCount: 3, authorCount: 3 },
    ])
  })
})
