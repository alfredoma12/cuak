import { finalizeEvent, verifyEvent, type Event, type EventTemplate, type VerifiedEvent } from 'nostr-tools/pure'
import type { WindowNostr } from 'nostr-tools/nip07'
import { nostrPool } from './pool'
import {
  assertAuthSessionCurrent,
  type AuthSession,
} from '../../store/authStore'

declare global {
  interface Window {
    nostr?: WindowNostr
  }
}

export class PublishFailure extends Error {
  constructor(
    message: string,
    readonly event: VerifiedEvent,
  ) {
    super(message)
    this.name = 'PublishFailure'
  }
}

function plainEvent(event: Event): Event {
  return {
    id: event.id,
    pubkey: event.pubkey,
    created_at: event.created_at,
    kind: event.kind,
    tags: event.tags.map((tag) => [...tag]),
    content: event.content,
    sig: event.sig,
  }
}

export async function signEvent(
  session: AuthSession,
  template: EventTemplate,
): Promise<VerifiedEvent> {
  await assertAuthSessionCurrent(session)
  let event: VerifiedEvent
  if (session.method === 'local') {
    if (!session.privateKey) {
      throw new Error('Desbloquea tu cuenta antes de firmar.')
    }
    event = finalizeEvent(template, session.privateKey)
  } else if (session.method === 'nip07') {
    if (!window.nostr) {
      throw new Error('No se encontró la extensión NIP-07 de esta sesión.')
    }
    event = await window.nostr.signEvent(template)
  } else {
    if (!session.bunkerSigner) {
      throw new Error('El firmante NIP-46 ya no está disponible.')
    }
    event = await session.bunkerSigner.signEvent(template)
  }

  if (event.pubkey !== session.pubkey || !verifyEvent(plainEvent(event))) {
    throw new Error('El firmante devolvió un evento inválido.')
  }
  await assertAuthSessionCurrent(session)
  return event
}

export async function sendSignedEvent(
  relays: string[],
  event: VerifiedEvent,
  session: AuthSession,
): Promise<void> {
  await assertAuthSessionCurrent(session)
  if (relays.length === 0) {
    throw new PublishFailure('Configura al menos un relay para publicar.', event)
  }
  if (!verifyEvent(plainEvent(event))) {
    throw new Error('No se publicará un evento con una firma inválida.')
  }

  const results = await Promise.allSettled(
    nostrPool.publish(relays, event, { maxWait: 5_000 }),
  )
  if (!results.some((result) => result.status === 'fulfilled')) {
    throw new PublishFailure(
      'Ningún relay aceptó la publicación. Puedes intentarlo de nuevo.',
      event,
    )
  }
}
