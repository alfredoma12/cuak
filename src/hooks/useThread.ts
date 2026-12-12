import { useQuery } from '@tanstack/react-query'
import { decode } from 'nostr-tools/nip19'
import type { Event } from 'nostr-tools/pure'
import { isValidSignedEvent } from '../lib/nostr/validation'
import { fetchThread, type ThreadData, type ThreadFetchOptions } from '../lib/nostr/events'
import { useRelayStore } from '../store/relayStore'

export interface ThreadNavigationContext extends ThreadFetchOptions {
  fromNotification?: boolean
  notificationCreatedAt?: number
}

function decodeThreadPointer(value: string) {
  if (/^[0-9a-f]{64}$/i.test(value)) return { id: value.toLowerCase(), relayHints: [], authorPubkey: undefined }
  const decoded = decode(value)
  if (decoded.type === 'note') {
    return { id: decoded.data, relayHints: [], authorPubkey: undefined }
  }
  if (decoded.type === 'nevent') {
    return {
      id: decoded.data.id,
      relayHints: decoded.data.relays ?? [],
      authorPubkey: decoded.data.author,
    }
  }
  throw new Error('El enlace no contiene un identificador de nota válido.')
}

export function decodeEventId(value: string): string {
  return decodeThreadPointer(value).id
}

export function useThread(
  encodedId: string | undefined,
  navigationContext: ThreadNavigationContext = {},
) {
  const relays = useRelayStore((state) => state.readRelays)
  let eventId: string | null = null
  let decodeError = ''
  let relayHints: string[] = []
  let pointerAuthor: string | undefined
  try {
    if (encodedId) {
      const pointer = decodeThreadPointer(encodedId)
      eventId = pointer.id
      relayHints = pointer.relayHints
      pointerAuthor = pointer.authorPubkey
    }
  } catch (error) {
    decodeError =
      error instanceof Error ? error.message : 'El identificador de nota no es válido.'
  }

  const query = useQuery({
    queryKey: [
      'nostr-thread',
      eventId,
      relays,
      navigationContext.seedEvent?.id ?? '',
      navigationContext.authorPubkey ?? pointerAuthor ?? '',
      navigationContext.notificationPubkey ?? '',
    ],
    queryFn: ({ signal }) => {
      if (!eventId) throw new Error(decodeError || 'El enlace no contiene una nota.')
      if (relays.length === 0 && relayHints.length === 0) {
        throw new Error('Agrega al menos un relay en Ajustes o usa un enlace con pistas de relay.')
      }
      const options: ThreadFetchOptions = {
        ...navigationContext,
        relayHints,
        authorPubkey: navigationContext.authorPubkey ?? pointerAuthor,
      }
      return fetchThread(relays, eventId, signal, options)
    },
    initialData: (): ThreadData | undefined => {
      const seed = navigationContext.seedEvent as Event | undefined
      if (!seed || seed.id !== eventId || !isValidSignedEvent(seed)) return undefined
      return { target: seed, ancestors: [], replies: [] }
    },
    initialDataUpdatedAt: 0,
    enabled: Boolean(eventId),
    staleTime: 30_000,
    retry: 1,
  })

  if (decodeError) {
    return {
      ...query,
      isPending: false,
      isError: true,
      error: new Error(decodeError),
    }
  }
  return query
}
