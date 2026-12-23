import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { EventTemplate, VerifiedEvent } from 'nostr-tools/pure'
import { signEvent, sendSignedEvent } from '../lib/nostr/publish'
import { useAuthStore, type AuthSession } from '../store/authStore'
import { useRelayStore } from '../store/relayStore'
import { fetchRelayList, normalizePublicRelayUrl } from '../lib/nostr/nip65'

export class AuthenticationRequiredError extends Error {
  constructor() {
    super('Inicia sesión antes de publicar.')
    this.name = 'AuthenticationRequiredError'
  }
}

export interface OptimisticPublishCallbacks {
  onOptimistic?: (event: VerifiedEvent) => void
  onRollback?: (event: VerifiedEvent) => void
  onWarning?: (message: string) => void
}

let publicationInFlight = false
let lastPublicationStartedAt = 0

function acquirePublicationLock(): () => void {
  const now = Date.now()
  if (publicationInFlight) {
    throw new Error('Ya hay una publicación en curso.')
  }
  if (now - lastPublicationStartedAt < 1_000) {
    throw new Error('Espera un segundo antes de publicar de nuevo.')
  }
  publicationInFlight = true
  lastPublicationStartedAt = now
  return () => {
    publicationInFlight = false
  }
}

export function useNostrPublish(sessionOverride?: AuthSession) {
  const activeSession = useAuthStore((state) => state.session)
  const session = sessionOverride ?? activeSession
  const readRelays = useRelayStore((state) => state.readRelays)
  const writeRelays = useRelayStore((state) => state.writeRelays)
  const queryClient = useQueryClient()

  const publishDestinations = useCallback(
    async (template: EventTemplate, onWarning?: (message: string) => void) => {
      const needsAuthorRelays =
        template.kind === 6 ||
        template.kind === 7 ||
        (template.kind === 1 &&
          template.tags.some((tag) => tag[0] === 'e' || tag[0] === 'q'))
      if (!needsAuthorRelays || !session) return writeRelays

      const quoteAuthor = template.tags.find(
        (tag) => tag[0] === 'q' && /^[0-9a-f]{64}$/i.test(tag[3] ?? ''),
      )?.[3]
      const isReply =
        template.kind === 1 && template.tags.some((tag) => tag[0] === 'e')
      const mentionedAuthors = template.tags
        .filter((tag) => tag[0] === 'p' && /^[0-9a-f]{64}$/i.test(tag[1] ?? ''))
        .map((tag) => tag[1])
        .filter((pubkey) => pubkey !== session.pubkey)
      const targetPubkey = quoteAuthor ?? (
        isReply ? mentionedAuthors.at(-1) : mentionedAuthors[0]
      )
      if (!targetPubkey) return writeRelays

      try {
        const targetList = await queryClient.fetchQuery({
          queryKey: ['nostr-relay-list', readRelays, targetPubkey],
          queryFn: ({ signal }) => fetchRelayList(readRelays, targetPubkey, signal),
          staleTime: 10 * 60_000,
          gcTime: 30 * 60_000,
        })
        const extras = [...new Set([...targetList.read, ...targetList.write])]
          .filter((relay) => !writeRelays.includes(relay))
          .map(normalizePublicRelayUrl)
          .filter((relay): relay is string => relay !== null)
          .slice(0, 5)
        return [...new Set([...writeRelays, ...extras])]
      } catch {
        onWarning?.('No se pudieron leer los relays NIP-65 del autor; se usaron tus relays de escritura.')
        return writeRelays
      }
    },
    [queryClient, readRelays, session, writeRelays],
  )

  const publish = useCallback(
    async (
      template: EventTemplate,
      callbacks: OptimisticPublishCallbacks = {},
    ): Promise<VerifiedEvent> => {
      if (!session) throw new AuthenticationRequiredError()
      const release = template.kind === 1 ? acquirePublicationLock() : () => {}
      try {
        const event = await signEvent(session, template)
        callbacks.onOptimistic?.(event)
        try {
          const destinations = await publishDestinations(template, callbacks.onWarning)
          await sendSignedEvent(destinations, event, session)
          return event
        } catch (error) {
          callbacks.onRollback?.(event)
          throw error
        }
      } finally {
        release()
      }
    },
    [publishDestinations, session],
  )

  const retry = useCallback(
    async (
      event: VerifiedEvent,
      callbacks: OptimisticPublishCallbacks = {},
    ): Promise<VerifiedEvent> => {
      if (!session) throw new AuthenticationRequiredError()
      const release = event.kind === 1 ? acquirePublicationLock() : () => {}
      try {
        if (event.pubkey !== session.pubkey) {
          throw new Error('No puedes reintentar un evento de otra cuenta.')
        }
        callbacks.onOptimistic?.(event)
        try {
          const destinations = await publishDestinations(event, callbacks.onWarning)
          await sendSignedEvent(destinations, event, session)
          return event
        } catch (error) {
          callbacks.onRollback?.(event)
          throw error
        }
      } finally {
        release()
      }
    },
    [publishDestinations, session],
  )

  return { publish, retry }
}
