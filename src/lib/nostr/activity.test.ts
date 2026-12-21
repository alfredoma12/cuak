import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import type { Filter } from 'nostr-tools/filter'
import { RELAY_RETRY_BASE_DELAY_MS } from '../../config/relays'

const mocks = vi.hoisted(() => ({
  subscribeToEventFilter: vi.fn(),
}))

vi.mock('./events', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./events')>()
  return {
    ...actual,
    subscribeToEventFilter: mocks.subscribeToEventFilter,
  }
})

import { subscribeToLiveNotifications } from './activity'

const registrations: Array<{
  filter: Filter
  onFailure: (message: string) => void
  close: ReturnType<typeof vi.fn>
}> = []

beforeEach(() => {
  registrations.length = 0
  mocks.subscribeToEventFilter.mockReset()
  mocks.subscribeToEventFilter.mockImplementation(
    (
      _relays: string[],
      filter: Filter,
      _onEvent: (event: Event) => void,
      onFailure: (message: string) => void,
    ) => {
      const close = vi.fn()
      registrations.push({ filter, onFailure, close })
      return { close }
    },
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe('suscripción de notificaciones en vivo', () => {
  it('filtra por destinatario y usa la última lectura como since', () => {
    const close = subscribeToLiveNotifications(
      ['wss://relay.example'],
      'a'.repeat(64),
      123,
      vi.fn(),
      vi.fn(),
    )

    expect(registrations[0].filter).toMatchObject({
      kinds: [1, 3, 6, 7],
      '#p': ['a'.repeat(64)],
      since: 123,
    })
    close.close()
  })

  it('reconecta tras un fallo con backoff y cancela el reintento al cerrar', async () => {
    vi.useFakeTimers()
    const close = subscribeToLiveNotifications(
      ['wss://relay.example'],
      'a'.repeat(64),
      0,
      vi.fn(),
      vi.fn(),
    )
    registrations[0].onFailure('relay offline')
    expect(registrations[0].close).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(RELAY_RETRY_BASE_DELAY_MS)
    expect(registrations).toHaveLength(2)

    registrations[1].onFailure('relay offline')
    close.close()
    await vi.advanceTimersByTimeAsync(RELAY_RETRY_BASE_DELAY_MS * 2)
    expect(registrations).toHaveLength(2)
  })
})
