import { finalizeEvent } from 'nostr-tools/pure'
import { describe, expect, it, vi } from 'vitest'
import { getLocalProfileEvents, saveLocalProfileEvent } from './localProfileEvents'

describe('publicaciones propias locales', () => {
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
    vi.unstubAllGlobals()
  })
})
