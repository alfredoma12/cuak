import { finalizeEvent } from 'nostr-tools/pure'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_FUTURE_SKEW_SECONDS } from '../../config/relays'
import { getLocalProfileEvents, saveLocalProfileEvent } from './localProfileEvents'

describe('publicaciones propias locales', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('conserva eventos firmados para hidratar el perfil tras recargar', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    const event = finalizeEvent({
      kind: 1,
      created_at: 1,
      tags: [],
      content: 'nota propia',
    }, new Uint8Array(32).fill(1))

    expect(saveLocalProfileEvent(event)).toBe(true)
    expect(getLocalProfileEvents(event.pubkey)).toEqual([event])
  })

  it('rechaza eventos firmados con una fecha demasiado futura', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    const event = finalizeEvent({
      kind: 1,
      created_at: Math.floor(Date.now() / 1000) + MAX_FUTURE_SKEW_SECONDS + 1,
      tags: [],
      content: 'nota futura',
    }, new Uint8Array(32).fill(1))

    expect(saveLocalProfileEvent(event)).toBe(false)
    expect(getLocalProfileEvents(event.pubkey)).toEqual([])
  })
})
