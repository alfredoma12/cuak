export const OWN_RELAY = ''

export const DEFAULT_RELAYS = [
  ...(OWN_RELAY ? [OWN_RELAY] : []),
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
] as const

export const FEED_PAGE_SIZE = 30
export const MAX_LIVE_EVENTS = 100
export const RELAY_CONNECTION_TIMEOUT_MS = 4_500
export const RELAY_EOSE_TIMEOUT_MS = 5_000
export const RELAY_RETRY_BASE_DELAY_MS = 2_000
export const MAX_RETRY_DELAY_MS = 60_000
export const MAX_CONSECUTIVE_RELAY_FAILURES = 5
export const RELAY_CIRCUIT_BREAKER_PAUSE_MS = 5 * 60_000
export const MAX_FUTURE_SKEW_SECONDS = 5 * 60
export const CONTACT_LIST_READ_QUORUM = 2
