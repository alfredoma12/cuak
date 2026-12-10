import { SimplePool } from 'nostr-tools/pool'
import { RELAY_CONNECTION_TIMEOUT_MS } from '../../config/relays'
import { normalizeRelayUrl } from './relayUrl'
import { useRelayStatusStore } from '../../store/relayStore'

type EnsureRelayParams = Parameters<SimplePool['ensureRelay']>[1]
type RelayConnection = ReturnType<SimplePool['ensureRelay']>

class SharedConnectionPool extends SimplePool {
  private readonly pendingConnections = new Map<string, RelayConnection>()

  override ensureRelay(url: string, params?: EnsureRelayParams): RelayConnection {
    const key = normalizeRelayUrl(url) ?? url
    const pending = this.pendingConnections.get(key)
    if (pending) return pending

    const connection = super.ensureRelay(url, params)
    this.pendingConnections.set(key, connection)
    const clearPending = () => {
      if (this.pendingConnections.get(key) === connection) {
        this.pendingConnections.delete(key)
      }
    }
    void connection.then(clearPending, clearPending)
    return connection
  }
}

export const nostrPool = new SharedConnectionPool({ enableReconnect: false })

nostrPool.maxWaitForConnection = RELAY_CONNECTION_TIMEOUT_MS
nostrPool.allowConnectingToRelay = (url) => {
  const status = useRelayStatusStore.getState().statuses[normalizeRelayUrl(url) ?? url]
  if (!status) return true
  if (status.state === 'unavailable') return false
  return status.retryAt === undefined || status.retryAt <= Date.now()
}

