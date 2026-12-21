import { describe, expect, it } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import {
  countUnreadNotifications,
  groupNotifications,
  sortAndDedupeNotificationEvents,
} from './notifications'
import {
  evaluateModeration,
  filterModeratedEvents,
  type ModerationContext,
} from '../moderation/engine'

function moderationContext(overrides: Partial<ModerationContext>): ModerationContext {
  return {
    pubkey: 'f'.repeat(64),
    mutedPubkeys: new Set(),
    blockedPubkeys: new Set(),
    mutedWords: [],
    mutedHashtags: new Set(),
    followingPubkeys: new Set(),
    followingLoaded: true,
    hideUnreadableContent: true,
    hideHashtagSpam: false,
    hideUnknownMentionSpam: false,
    hideNoProfileSpam: false,
    sensitiveContentMode: 'prompt',
    hideUnknownMedia: false,
    cacheKey: `notifications-${Math.random()}`,
    ...overrides,
  }
}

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

  it('deduplica eventos repetidos al reconectar y agrupa likes de la misma nota', () => {
    const targetId = 'c'.repeat(64)
    const firstLike: Event = {
      id: '1'.repeat(64),
      pubkey: 'a'.repeat(64),
      created_at: 20,
      kind: 7,
      tags: [['e', targetId], ['p', 'f'.repeat(64)]],
      content: '+',
      sig: '',
    }
    const secondLike = {
      ...firstLike,
      id: '2'.repeat(64),
      pubkey: 'b'.repeat(64),
      created_at: 21,
    }
    const events = sortAndDedupeNotificationEvents([
      firstLike,
      secondLike,
      firstLike,
    ])
    const [entry] = groupNotifications(events)

    expect(events).toHaveLength(2)
    expect(entry).toMatchObject({
      type: 'activity',
      kind: 'like',
      targetId,
      events: [{ id: secondLike.id }, { id: firstLike.id }],
    })
  })

  it('cuenta los grupos no leídos que también usa la insignia', () => {
    const targetId = 'c'.repeat(64)
    const like: Event = {
      id: '1'.repeat(64),
      pubkey: 'a'.repeat(64),
      created_at: 20,
      kind: 7,
      tags: [['e', targetId], ['p', 'f'.repeat(64)]],
      content: '+',
      sig: '',
    }
    expect(countUnreadNotifications([like], 19_000)).toBe(1)
    expect(countUnreadNotifications([like], 20_000)).toBe(0)
  })

  it('no muestra ni cuenta menciones de autores silenciados o bloqueados', () => {
    const author = 'a'.repeat(64)
    const event: Event = {
      id: 'b'.repeat(64),
      pubkey: author,
      created_at: 30,
      kind: 1,
      tags: [['p', 'f'.repeat(64)]],
      content: 'Mención',
      sig: '',
    }

    for (const moderation of [
      { mutedPubkeys: new Set([author]) },
      { blockedPubkeys: new Set([author]) },
    ]) {
      const decision = evaluateModeration(event, moderationContext(moderation))
      const visibleEvents = filterModeratedEvents(
        [{ event, decision }],
        'notification',
        'f'.repeat(64),
      )

      expect(groupNotifications(visibleEvents)).toEqual([])
      expect(countUnreadNotifications(visibleEvents, 0)).toBe(0)
    }
  })
})
