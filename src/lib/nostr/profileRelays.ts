import type { Event } from 'nostr-tools/pure'
import { normalizePublicRelayUrl } from './relayUrl'

export function buildProfileRelayPlan(
  configuredRelays: string[],
  pubkeys: string[],
  relayLists: Map<string, Event>,
): Map<string, Set<string>> {
  const plan = new Map(
    configuredRelays.map((relay) => [relay, new Set(pubkeys)] as const),
  )
  const configured = new Set(configuredRelays)

  for (const [pubkey, event] of relayLists) {
    const authorRelays = new Set<string>()
    for (const tag of event.tags) {
      if (tag[0] !== 'r' || !tag[1] || (tag[2] && tag[2] !== 'write')) continue
      const relay = normalizePublicRelayUrl(tag[1])
      if (!relay || configured.has(relay) || authorRelays.has(relay)) continue
      if (authorRelays.size >= 5) break
      const authors = plan.get(relay) ?? new Set<string>()
      authors.add(pubkey)
      plan.set(relay, authors)
      authorRelays.add(relay)
    }
  }
  return plan
}
