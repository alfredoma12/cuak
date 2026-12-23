import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAuthLogoutSync } from './sessionLogoutSync'
import { invalidateAuthSession, useAuthStore } from '../../store/authStore'

interface FakeChannel {
  onmessage: ((event: { data: unknown }) => void) | null
  postMessage: (message: unknown) => void
  close: () => void
}

function createChannelHub() {
  const channels = new Set<FakeChannel>()
  const sentMessages: unknown[] = []
  return {
    sentMessages,
    createChannel: () => {
      const channel: FakeChannel = {
        onmessage: null,
        postMessage(message) {
          sentMessages.push(message)
          for (const peer of channels) {
            if (peer !== channel) peer.onmessage?.({ data: message })
          }
        },
        close() {
          channels.delete(channel)
        },
      }
      channels.add(channel)
      return channel
    },
  }
}

function createStorageHub() {
  const clients: Array<{
    listener: ((value: string) => void) | null
    written: string[]
  }> = []
  return {
    createClient() {
      const client = {
        listener: null as ((value: string) => void) | null,
        written: [] as string[],
      }
      clients.push(client)
      return {
        written: client.written,
        subscribeStorage(listener: (value: string) => void) {
          client.listener = listener
          return () => {
            client.listener = null
          }
        },
        writeStorageSignal(value: string) {
          client.written.push(value)
          for (const peer of clients) {
            if (peer !== client) peer.listener?.(value)
          }
          return true
        },
      }
    },
  }
}

afterEach(() => {
  useAuthStore.getState().clearSession()
})

describe('propagación del cierre de sesión', () => {
  it('invalida la sesión de la pestaña B al cerrar sesión en la pestaña A', async () => {
    const channelHub = createChannelHub()
    const storageHub = createStorageHub()
    const tabAStorage = storageHub.createClient()
    const tabBStorage = storageHub.createClient()
    const onTabBLogout = vi.fn(() => {
      void invalidateAuthSession()
    })
    useAuthStore.getState().setSession({
      pubkey: 'a'.repeat(64),
      npub: 'npub1test',
      displayName: 'Cuenta',
      method: 'nip07',
      privateKey: null,
      backupConfirmed: true,
    })
    const tabA = createAuthLogoutSync(vi.fn(), {
      createChannel: channelHub.createChannel,
      ...tabAStorage,
    })
    const tabB = createAuthLogoutSync(onTabBLogout, {
      createChannel: channelHub.createChannel,
      ...tabBStorage,
    })

    expect(tabA.broadcastLogout()).toBe(true)
    await vi.waitFor(() => {
      expect(useAuthStore.getState().session).toBeNull()
    })
    expect(onTabBLogout).toHaveBeenCalledTimes(1)

    tabA.close()
    tabB.close()
  })

  it('no transmite claves ni secretos en el aviso de cierre', () => {
    const channelHub = createChannelHub()
    const storageHub = createStorageHub()
    const storage = storageHub.createClient()
    const sync = createAuthLogoutSync(vi.fn(), {
      createChannel: channelHub.createChannel,
      ...storage,
      createMessageId: () => 'logout-message-1',
    })

    sync.broadcastLogout()

    expect(channelHub.sentMessages).toEqual([
      { type: 'cuak-auth-logout', id: 'logout-message-1' },
    ])
    expect(storage.written).toEqual([
      JSON.stringify({ type: 'cuak-auth-logout', id: 'logout-message-1' }),
    ])
    expect(JSON.stringify(channelHub.sentMessages)).not.toMatch(
      /privateKey|clientKey|token|nsec|secret/i,
    )
    expect(JSON.stringify(storage.written)).not.toMatch(
      /privateKey|clientKey|token|nsec|secret/i,
    )
    sync.close()
  })

  it('usa el evento de almacenamiento cuando BroadcastChannel no está disponible', () => {
    const storageHub = createStorageHub()
    const tabAStorage = storageHub.createClient()
    const tabBStorage = storageHub.createClient()
    const onTabBLogout = vi.fn()
    const tabA = createAuthLogoutSync(vi.fn(), {
      createChannel: () => null,
      storageTransportAvailable: true,
      ...tabAStorage,
      createMessageId: () => 'fallback-message',
    })
    const tabB = createAuthLogoutSync(onTabBLogout, {
      createChannel: () => null,
      storageTransportAvailable: true,
      ...tabBStorage,
    })

    expect(tabA.broadcastLogout()).toBe(true)
    expect(onTabBLogout).toHaveBeenCalledTimes(1)

    tabA.close()
    tabB.close()
  })

  it('ignora mensajes repetidos recibidos por ambos mecanismos', () => {
    const channelHub = createChannelHub()
    const storageHub = createStorageHub()
    const tabAStorage = storageHub.createClient()
    const tabBStorage = storageHub.createClient()
    const onTabBLogout = vi.fn()
    const tabA = createAuthLogoutSync(vi.fn(), {
      createChannel: channelHub.createChannel,
      ...tabAStorage,
      createMessageId: () => 'same-message',
    })
    const tabB = createAuthLogoutSync(onTabBLogout, {
      createChannel: channelHub.createChannel,
      ...tabBStorage,
    })

    tabA.broadcastLogout()

    expect(onTabBLogout).toHaveBeenCalledTimes(1)
    tabA.close()
    tabB.close()
  })

  it('usa el respaldo si BroadcastChannel falla', () => {
    const storageHub = createStorageHub()
    const tabAStorage = storageHub.createClient()
    const tabBStorage = storageHub.createClient()
    const onTabBLogout = vi.fn()
    const tabA = createAuthLogoutSync(vi.fn(), {
      createChannel: () => ({
        onmessage: null,
        postMessage: () => {
          throw new Error('Canal no disponible')
        },
        close: () => undefined,
      }),
      ...tabAStorage,
    })
    const tabB = createAuthLogoutSync(onTabBLogout, {
      createChannel: () => null,
      ...tabBStorage,
    })

    expect(tabA.broadcastLogout()).toBe(true)
    expect(onTabBLogout).toHaveBeenCalledTimes(1)
    tabA.close()
    tabB.close()
  })

  it('deja de recibir avisos al cerrar la pestaña', () => {
    const channelHub = createChannelHub()
    const storageHub = createStorageHub()
    const tabAStorage = storageHub.createClient()
    const tabBStorage = storageHub.createClient()
    const onTabBLogout = vi.fn()
    const tabA = createAuthLogoutSync(vi.fn(), {
      createChannel: channelHub.createChannel,
      ...tabAStorage,
    })
    const tabB = createAuthLogoutSync(onTabBLogout, {
      createChannel: channelHub.createChannel,
      ...tabBStorage,
    })
    tabB.close()

    tabA.broadcastLogout()

    expect(onTabBLogout).not.toHaveBeenCalled()
    tabA.close()
  })

  it('marca la sincronización como no disponible si fallan ambos canales', () => {
    const sync = createAuthLogoutSync(vi.fn(), {
      createChannel: () => null,
      storageTransportAvailable: false,
      subscribeStorage: () => () => undefined,
      writeStorageSignal: () => false,
    })

    expect(sync.transportAvailable).toBe(false)
    expect(sync.broadcastLogout()).toBe(false)
    sync.close()
  })
})
