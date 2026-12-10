import { describe, expect, it } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { groupNotifications } from './notifications'

function contactEvent(id: string, createdAt: number, pubkey: string): Event {
  return {
    id,
    pubkey,
    created_at: createdAt,
    kind: 3,
    tags: [['p', 'f'.repeat(64)]],
    content: '',
    sig: '',
  }
}

describe('agrupación de notificaciones', () => {
  it('conserva solo el kind 3 más reciente de cada autor', () => {
    const entries = groupNotifications([
      contactEvent('old', 10, 'a'.repeat(64)),
      contactEvent('new', 20, 'a'.repeat(64)),
      contactEvent('other', 15, 'b'.repeat(64)),
    ])

    expect(entries).toHaveLength(2)
    expect(entries.map((entry) => entry.id)).toEqual(['new', 'other'])
  })
})
