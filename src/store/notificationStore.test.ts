import { afterEach, describe, expect, it } from 'vitest'
import { useNotificationStore } from './notificationStore'

afterEach(() => {
  useNotificationStore.setState({ lastReadByPubkey: {} })
})

describe('estado de lectura de notificaciones', () => {
  it('no retrocede la última lectura al abrir una notificación antigua', () => {
    const pubkey = 'a'.repeat(64)
    useNotificationStore.getState().markRead(pubkey, 20_000)
    useNotificationStore.getState().markRead(pubkey, 10_000)

    expect(useNotificationStore.getState().lastReadByPubkey[pubkey]).toBe(20_000)
  })
})
