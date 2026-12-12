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

  it('mantiene el id de la respuesta y el id objetivo de un like', () => {
    const targetId = 'c'.repeat(64)
    const responseId = 'd'.repeat(64)
    const reply: Event = {
      id: responseId,
      pubkey: 'a'.repeat(64),
      created_at: 30,
      kind: 1,
      tags: [
        ['e', targetId, '', 'root'],
        ['e', targetId, '', 'reply'],
        ['p', 'f'.repeat(64)],
      ],
      content: 'respuesta',
      sig: '',
    }
    const like: Event = {
      id: 'e'.repeat(64),
      pubkey: 'b'.repeat(64),
      created_at: 31,
      kind: 7,
      tags: [['e', targetId], ['p', 'f'.repeat(64)]],
      content: '+',
      sig: '',
    }
    const entries = groupNotifications([reply, like])

    expect(entries.find((entry) => entry.type === 'post')).toMatchObject({
      id: responseId,
      activity: 'reply',
      event: { id: responseId },
    })
    expect(entries.find((entry) => entry.type === 'activity')).toMatchObject({
      kind: 'like',
      targetId,
    })
  })
})
