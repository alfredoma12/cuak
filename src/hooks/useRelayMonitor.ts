import { useEffect } from 'react'
import {
  MAX_CONSECUTIVE_RELAY_FAILURES,
  MAX_RETRY_DELAY_MS,
  RELAY_CIRCUIT_BREAKER_PAUSE_MS,
  RELAY_CONNECTION_TIMEOUT_MS,
  RELAY_RETRY_BASE_DELAY_MS,
} from '../config/relays'
import { nostrPool } from '../lib/nostr/pool'
import { useRelayStatusStore, useRelayStore } from '../store/relayStore'

function wait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const timeout = window.setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, milliseconds)
    const abort = () => {
      window.clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      resolve()
    }
    signal.addEventListener('abort', abort, { once: true })
  })
}

function getRetryDelay(failures: number) {
  const exponentialDelay = Math.min(
    RELAY_RETRY_BASE_DELAY_MS * 2 ** (failures - 1),
    MAX_RETRY_DELAY_MS,
  )
  const jitteredDelay = exponentialDelay * (0.8 + Math.random() * 0.4)
  return Math.min(Math.round(jitteredDelay), MAX_RETRY_DELAY_MS)
}

export function RelayConnectionMonitor() {
  const relays = useRelayStore((state) => state.monitorRelays)
  const relayKey = relays.join('|')

  useEffect(() => {
    let active = true
    const controllers = new Map<string, AbortController>()
    const statusStore = useRelayStatusStore.getState()
    const previousStatuses = statusStore.statuses
    const previousRelays = Object.keys(previousStatuses)
    for (const previous of previousRelays) {
      if (!relays.includes(previous)) {
        nostrPool.close([previous])
        statusStore.removeStatus(previous)
      }
    }

    for (const relay of relays) {
      const previousStatus = previousStatuses[relay]
      if (!previousStatus) {
        statusStore.setStatus(relay, { state: 'connecting' })
      }
      const controller = new AbortController()
      controllers.set(relay, controller)

      void (async () => {
        let failures = previousStatus?.consecutiveFailures ?? 0
        const retryAt = previousStatus?.retryAt
        if (
          (previousStatus?.state === 'retrying' ||
            previousStatus?.state === 'unavailable') &&
          retryAt !== undefined
        ) {
          await wait(Math.max(0, retryAt - Date.now()), controller.signal)
        }

        while (active && !controller.signal.aborted) {
          statusStore.setStatus(relay, {
            state: 'connecting',
            consecutiveFailures: failures,
          })
          try {
            await nostrPool.ensureRelay(relay, {
              connectionTimeout: RELAY_CONNECTION_TIMEOUT_MS,
            })
            if (!active || controller.signal.aborted) return
            failures = 0
            statusStore.setStatus(relay, {
              state: 'connected',
              consecutiveFailures: failures,
            })
            await wait(15_000, controller.signal)
            if (!active || controller.signal.aborted) return
            if (!controller.signal.aborted) {
              const status = nostrPool.listConnectionStatus().get(relay)
              if (status === false || status === undefined) {
                statusStore.setStatus(relay, { state: 'connecting' })
              }
            }
          } catch {
            if (!active || controller.signal.aborted) return
            failures = Math.min(failures + 1, MAX_CONSECUTIVE_RELAY_FAILURES)
            const unavailable = failures >= MAX_CONSECUTIVE_RELAY_FAILURES
            const delay = unavailable
              ? RELAY_CIRCUIT_BREAKER_PAUSE_MS
              : getRetryDelay(failures)
            statusStore.setStatus(relay, {
              state: unavailable ? 'unavailable' : 'retrying',
              consecutiveFailures: failures,
              retryAt: Date.now() + delay,
              message: unavailable
                ? 'Cinco intentos fallidos; se reintentará en unos minutos.'
                : 'Conexión temporalmente interrumpida; reintento programado.',
            })
            await wait(delay, controller.signal)
          }
        }
      })()
    }

    return () => {
      active = false
      for (const controller of controllers.values()) controller.abort()
    }
  }, [relayKey])

  return null
}
