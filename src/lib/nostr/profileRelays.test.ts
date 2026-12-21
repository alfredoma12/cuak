import { describe, expect, it } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { buildProfileRelayPlan } from './profileRelays'

function relayList(pubkey: string, tags: string[][]): Event {
  return {
    id: 'a'.repeat(64),
    pubkey,
    created_at: 1,
    kind: 10002,
    tags,
    content: '',
    sig: '',
  }
}

describe('relays de perfiles', () => {
  it('usa relays de escritura públicos, con un máximo de cinco por autor', () => {
    const author = 'b'.repeat(64)
    const relays = Array.from({ length: 7 }, (_, index) => [
      'r',
      `wss://write${index}.example`,
      'write',
    ])
    relays.push(
      ['r', 'wss://read-only.example', 'read'],
      ['r', 'wss://127.0.0.1:8080', 'write'],
    )

    const plan = buildProfileRelayPlan(
      ['wss://configured.example'],
      [author],
      new Map([[author, relayList(author, relays)]]),
    )

    expect(plan.get('wss://configured.example')).toEqual(new Set([author]))
    expect([...plan.keys()]).toHaveLength(6)
    expect(plan.has('wss://read-only.example')).toBe(false)
    expect(plan.has('wss://127.0.0.1:8080')).toBe(false)
  })

  it('agrupa autores en el mismo relay adicional sin superar el límite individual', () => {
    const first = 'b'.repeat(64)
    const second = 'c'.repeat(64)
    const shared = 'wss://shared.example'
    const plan = buildProfileRelayPlan(
      ['wss://configured.example'],
      [first, second],
      new Map([
        [first, relayList(first, [['r', shared, 'write']])],
        [second, relayList(second, [['r', shared, 'write']])],
      ]),
    )

    expect(plan.get(shared)).toEqual(new Set([first, second]))
  })
})
