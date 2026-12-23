const CHANNEL_NAME = 'cuak-auth-logout'
const STORAGE_SIGNAL_KEY = 'cuak.auth-logout'
const MESSAGE_TYPE = 'cuak-auth-logout'
const MAX_SEEN_MESSAGES = 32

interface LogoutMessage {
  type: typeof MESSAGE_TYPE
  id: string
}

interface LogoutChannel {
  onmessage: ((event: { data: unknown }) => void) | null
  postMessage: (message: LogoutMessage) => void
  close: () => void
}

export interface AuthLogoutSync {
  transportAvailable: boolean
  broadcastLogout: () => boolean
  close: () => void
}

interface AuthLogoutSyncOptions {
  createChannel?: () => LogoutChannel | null
  subscribeStorage?: (listener: (value: string) => void) => () => void
  writeStorageSignal?: (value: string) => boolean
  storageTransportAvailable?: boolean
  createMessageId?: () => string
}

function createBrowserChannel(): LogoutChannel | null {
  try {
    if (typeof BroadcastChannel !== 'function') return null
    const nativeChannel = new BroadcastChannel(CHANNEL_NAME)
    let onmessage: LogoutChannel['onmessage'] = null
    return {
      get onmessage() {
        return onmessage
      },
      set onmessage(handler) {
        onmessage = handler
        nativeChannel.onmessage = handler
          ? (event) => handler({ data: event.data })
          : null
      },
      postMessage: (message) => nativeChannel.postMessage(message),
      close: () => nativeChannel.close(),
    }
  } catch {
    return null
  }
}

function subscribeToStorage(listener: (value: string) => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_SIGNAL_KEY && event.newValue) {
      listener(event.newValue)
    }
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

function writeStorageSignal(value: string): boolean {
  try {
    localStorage.setItem(STORAGE_SIGNAL_KEY, value)
    try {
      localStorage.removeItem(STORAGE_SIGNAL_KEY)
    } catch {
      // The write already dispatched the cross-tab signal.
    }
    return true
  } catch {
    return false
  }
}

function probeStorageTransport(): boolean {
  if (typeof window === 'undefined') return false
  try {
    localStorage.setItem('cuak.auth-logout-probe', createMessageId())
    localStorage.removeItem('cuak.auth-logout-probe')
    return true
  } catch {
    return false
  }
}

function createMessageId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function parseLogoutMessage(value: unknown): LogoutMessage | null {
  let message = value
  if (typeof message === 'string') {
    try {
      message = JSON.parse(message) as unknown
    } catch {
      return null
    }
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    return null
  }
  const record = message as Record<string, unknown>
  const keys = Object.keys(record)
  if (
    keys.length !== 2 ||
    !keys.includes('type') ||
    !keys.includes('id') ||
    record.type !== MESSAGE_TYPE ||
    typeof record.id !== 'string' ||
    record.id.length === 0 ||
    record.id.length > 128
  ) return null
  return { type: MESSAGE_TYPE, id: record.id }
}

export function createAuthLogoutSync(
  onLogout: () => void,
  options: AuthLogoutSyncOptions = {},
): AuthLogoutSync {
  let channel: LogoutChannel | null = null
  try {
    channel = (options.createChannel ?? createBrowserChannel)()
  } catch {
    channel = null
  }

  const seenMessages = new Set<string>()
  const receive = (value: unknown) => {
    const message = parseLogoutMessage(value)
    if (!message || seenMessages.has(message.id)) return
    seenMessages.add(message.id)
    if (seenMessages.size > MAX_SEEN_MESSAGES) {
      const oldest = seenMessages.values().next().value
      if (typeof oldest === 'string') seenMessages.delete(oldest)
    }
    onLogout()
  }
  if (channel) {
    channel.onmessage = (event) => receive(event.data)
  }

  let unsubscribeStorage: () => void = () => undefined
  let storageListenerAvailable = true
  try {
    unsubscribeStorage = (options.subscribeStorage ?? subscribeToStorage)(
      (value) => receive(value),
    )
  } catch {
    storageListenerAvailable = false
    unsubscribeStorage = () => undefined
  }

  return {
    transportAvailable: Boolean(channel) ||
      (options.storageTransportAvailable ??
        (storageListenerAvailable && probeStorageTransport())),
    broadcastLogout() {
      const message: LogoutMessage = {
        type: MESSAGE_TYPE,
        id: (options.createMessageId ?? createMessageId)(),
      }
      let sent = false
      if (channel) {
        try {
          channel.postMessage(message)
          sent = true
        } catch {
          channel = null
        }
      }
      try {
        if ((options.writeStorageSignal ?? writeStorageSignal)(JSON.stringify(message))) {
          sent = true
        }
      } catch {
        // A failed fallback must not undo the local logout.
      }
      return sent
    },
    close() {
      unsubscribeStorage()
      if (channel) {
        channel.onmessage = null
        try {
          channel.close()
        } catch {
          channel = null
          return
        }
        channel = null
      }
    },
  }
}
