import { finalizeEvent, type Event } from 'nostr-tools/pure'
import type { Filter } from 'nostr-tools/filter'
import { afterEach, describe, expect, it, vi } from 'vitest'

declare global {
  var __cuakIncomingEvents: Event[]
  var __cuakEventRelays: Record<string, string[]>
}

vi.mock('./pool', () => ({
  nostrPool: {
    subscribeMany: (
      relays: string[],
      filter: Filter,
      handlers: {
        onevent: (event: Event) => void
        oneose?: () => void
      },
    ) => {
      for (const event of globalThis.__cuakIncomingEvents ?? []) {
        if (filter.kinds && !filter.kinds.includes(event.kind)) continue
        if (filter.authors && !filter.authors.includes(event.pubkey)) continue
        if (filter.ids && !filter.ids.includes(event.id)) continue
        const eventRelays = globalThis.__cuakEventRelays?.[event.id]
        if (eventRelays && !eventRelays.some((relay) => relays.includes(relay))) continue
        handlers.onevent({
          id: event.id,
          pubkey: event.pubkey,
          created_at: event.created_at,
          kind: event.kind,
          tags: event.tags.map((tag) => [...tag]),
          content: event.content,
          sig: event.sig,
        })
      }
      handlers.oneose?.()
      return { close: () => undefined }
    },
  },
}))

import {
  fetchEventsByFilter,
  fetchFeedPage,
  fetchProfiles,
  subscribeToEventFilter,
} from './events'

const privateKey = new Uint8Array(32).fill(3)

function signedEvent(
  kind: number,
  content: string,
  tags: string[][] = [],
  createdAt = Math.floor(Date.now() / 1000),
): Event {
  return finalizeEvent({ kind, created_at: createdAt, tags, content }, privateKey)
}

describe('validación de eventos recibidos', () => {
  afterEach(() => {
    globalThis.__cuakIncomingEvents = []
    globalThis.__cuakEventRelays = {}
    vi.unstubAllGlobals()
  })

  it('descarta firmas inválidas en consultas y suscripciones', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout })
    const valid = signedEvent(1, 'nota original')
    const forged = { ...valid, content: 'contenido alterado' }
    globalThis.__cuakIncomingEvents = [forged]

    await expect(
      fetchEventsByFilter(['wss://relay.example'], { kinds: [1] }),
    ).resolves.toEqual([])

    const onEvent = vi.fn()
    const subscription = subscribeToEventFilter(
      ['wss://relay.example'],
      { kinds: [1] },
      onEvent,
      vi.fn(),
    )
    expect(onEvent).not.toHaveBeenCalled()
    subscription.close()
  })

  it('rechaza timestamps futuros más allá del margen permitido', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout })
    globalThis.__cuakIncomingEvents = [
      signedEvent(1, 'nota futura', [], Math.floor(Date.now() / 1000) + 301),
    ]

    await expect(
      fetchEventsByFilter(['wss://relay.example'], { kinds: [1] }),
    ).resolves.toEqual([])
  })

  it('no muestra un repost cuyo evento embebido tiene firma falsificada', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout })
    const signedInner = signedEvent(1, 'nota original')
    const forgedInner = { ...signedInner, content: 'contenido falsificado' }
    const repost = signedEvent(6, JSON.stringify(forgedInner), [
      ['e', forgedInner.id],
      ['p', forgedInner.pubkey],
    ])
    globalThis.__cuakIncomingEvents = [repost]

    await expect(fetchFeedPage(['wss://relay.example'])).resolves.toMatchObject({
      events: [],
    })
  })

  it('acepta reposts con evento embebido firmado y válido', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout })
    const inner = signedEvent(1, 'nota original')
    const repost = signedEvent(6, JSON.stringify(inner), [
      ['e', inner.id],
      ['p', inner.pubkey],
    ])
    globalThis.__cuakIncomingEvents = [repost]

    await expect(fetchFeedPage(['wss://relay.example'])).resolves.toMatchObject({
      events: [repost],
    })
  })

  it('resuelve empates kind 0 por ID independientemente del orden de respuesta', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout })
    const createdAt = Math.floor(Date.now() / 1000) - 1
    const first = signedEvent(0, JSON.stringify({ name: 'Primer perfil' }), [], createdAt)
    const second = signedEvent(0, JSON.stringify({ name: 'Segundo perfil' }), [], createdAt)
    const expected = first.id.localeCompare(second.id) > 0 ? first : second
    const relays = ['wss://relay-one.example', 'wss://relay-two.example']

    globalThis.__cuakIncomingEvents = [first, second]
    const firstResult = await fetchProfiles(relays, [first.pubkey])
    globalThis.__cuakIncomingEvents = [second, first]
    const secondResult = await fetchProfiles(relays, [first.pubkey])

    expect(firstResult[first.pubkey]?.event.id).toBe(expected.id)
    expect(secondResult[first.pubkey]?.event.id).toBe(expected.id)
  })

  it('usa por ID el kind 10002 elegido cuando varias respuestas empatan en fecha', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout })
    const createdAt = Math.floor(Date.now() / 1000) - 1
    const firstRelay = signedEvent(10002, '', [
      ['r', 'wss://profile-one.example', 'write'],
    ], createdAt)
    const secondRelay = signedEvent(10002, '', [
      ['r', 'wss://profile-two.example', 'write'],
    ], createdAt)
    const expectedRelayList = firstRelay.id.localeCompare(secondRelay.id) > 0
      ? firstRelay
      : secondRelay
    const profileRelay = expectedRelayList.tags[0]?.[1] ?? ''
    const profile = signedEvent(0, JSON.stringify({ name: 'Perfil del relay elegido' }), [], createdAt)
    globalThis.__cuakIncomingEvents = [firstRelay, secondRelay, profile]
    globalThis.__cuakEventRelays = { [profile.id]: [profileRelay] }

    const profiles = await fetchProfiles(
      ['wss://relay-main.example'],
      [profile.pubkey],
    )

    expect(profiles[profile.pubkey]?.profile).toEqual({ name: 'Perfil del relay elegido' })
    expect(profiles[profile.pubkey]?.event.id).toBe(profile.id)
  })
})
