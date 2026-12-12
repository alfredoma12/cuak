import { finalizeEvent, type Event } from 'nostr-tools/pure'
import type { Filter } from 'nostr-tools/filter'
import { afterEach, describe, expect, it, vi } from 'vitest'

declare global {
  var __cuakTestEvents: Event[]
}

vi.mock('./pool', () => ({
  nostrPool: {
    subscribeMany: (
      _relays: string[],
      filter: Filter,
      handlers: { onevent: (event: Event) => void; oneose: () => void },
    ) => {
      const events = globalThis.__cuakTestEvents ?? []
      window.setTimeout(() => {
        for (const event of events) {
          if (filter.kinds && !filter.kinds.includes(event.kind)) continue
          if (filter.authors && !filter.authors.includes(event.pubkey)) continue
          if (filter.ids && !filter.ids.includes(event.id)) continue
          const eventIds = filter['#e']
          if (
            eventIds &&
            !event.tags.some((tag) => tag[0] === 'e' && eventIds.includes(tag[1] ?? ''))
          ) continue
          handlers.onevent(event)
        }
        handlers.oneose()
      }, 0)
      return { close: () => undefined }
    },
  },
}))

import { fetchThread } from './events'
import { groupNotifications } from './notifications'

function signedNote(content: string, tags: string[][]): Event {
  return finalizeEvent({
    kind: 1,
    created_at: 1,
    tags,
    content,
  }, new Uint8Array(32).fill(2))
}

describe('carga de hilos desde notificaciones', () => {
  afterEach(() => {
    globalThis.__cuakTestEvents = []
    vi.unstubAllGlobals()
  })

  it('abre una respuesta destacada y carga la nota original', async () => {
    const root = signedNote('original', [])
    const response = signedNote('respuesta', [
      ['e', root.id, '', 'root'],
      ['e', root.id, '', 'reply'],
      ['p', root.pubkey],
    ])
    globalThis.__cuakTestEvents = [root, response]
    vi.stubGlobal('window', { setTimeout })
    const [entry] = groupNotifications([response])
    expect(entry?.type).toBe('post')
    if (!entry || entry.type !== 'post') throw new Error('Se esperaba una notificación de respuesta.')

    const thread = await fetchThread(
      ['wss://relay.example'],
      entry.event.id,
      undefined,
      { seedEvent: entry.event, notificationPubkey: entry.event.pubkey },
    )
    expect(thread.target.id).toBe(response.id)
    expect(thread.ancestors.map((event) => event.id)).toContain(root.id)
  })

  it('expone un evento faltante para que la vista pueda ofrecer reintento', async () => {
    globalThis.__cuakTestEvents = []
    vi.stubGlobal('window', { setTimeout })

    await expect(
      fetchThread(['wss://relay.example'], 'a'.repeat(64)),
    ).rejects.toThrow('No se pudo cargar esta publicación todavía.')
  })
})
