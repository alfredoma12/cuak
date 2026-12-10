import { getPublicKey, verifyEvent, type Event, type EventTemplate } from 'nostr-tools/pure'
import { v2 as nip44 } from 'nostr-tools/nip44'
import type { AuthSession } from '../../store/authStore'
import type { ModerationLists, ModerationSyncMode } from '../../store/moderationStore'
import { MODERATION_LIST_LIMITS } from '../../config/moderation'

const PUBKEY_PATTERN = /^[0-9a-f]{64}$/i

export interface MuteListDocument extends ModerationLists {
  event: Event | null
  unreadablePrivateContent?: boolean
}

export class Nip44UnavailableError extends Error {
  constructor() {
    super('El método de sesión no admite NIP-44. Elige una lista pública o solo local.')
    this.name = 'Nip44UnavailableError'
  }
}

export function supportsNip44(session: AuthSession | null): boolean {
  if (!session) return false
  if (session.method === 'local') return Boolean(session.privateKey)
  if (session.method === 'nip07') {
    return Boolean(window.nostr?.nip44?.encrypt && window.nostr.nip44.decrypt)
  }
  return Boolean(
    typeof session.bunkerSigner?.nip44Encrypt === 'function' &&
    typeof session.bunkerSigner.nip44Decrypt === 'function',
  )
}

function validTag(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === 'string')
}

function normalizeTags(value: unknown): string[][] {
  if (!Array.isArray(value) || value.length > MODERATION_LIST_LIMITS.tags) {
    throw new Error('La lista de moderación NIP-51 no contiene un arreglo de etiquetas válido.')
  }
  if (!value.every(validTag)) {
    throw new Error('La lista NIP-51 contiene una etiqueta inválida.')
  }
  return value.map((tag) => [...tag])
}

function parseTags(tags: string[][]) {
  if (tags.length > MODERATION_LIST_LIMITS.tags) {
    throw new Error('La lista NIP-51 supera el número máximo de etiquetas permitido.')
  }
  const mutedPubkeys = new Set<string>()
  const blockedPubkeys = new Set<string>()
  const mutedWords = new Set<string>()
  const mutedHashtags = new Set<string>()
  const unknownTags: string[][] = []

  for (const tag of tags) {
    const [name, value] = tag
    if (name === 'p' && value && PUBKEY_PATTERN.test(value)) mutedPubkeys.add(value.toLowerCase())
    else if (name === 'blocked' && value && PUBKEY_PATTERN.test(value)) {
      blockedPubkeys.add(value.toLowerCase())
    } else if (
      name === 'word' &&
      value?.trim() &&
      value.length <= MODERATION_LIST_LIMITS.wordCharacters
    ) mutedWords.add(value.trim().toLowerCase())
    else if (
      name === 't' &&
      value?.trim() &&
      new RegExp(`^[\\p{L}\\p{N}_-]{1,${MODERATION_LIST_LIMITS.hashtagCharacters}}$`, 'u')
        .test(value.trim().replace(/^#/, ''))
    ) mutedHashtags.add(value.trim().replace(/^#/, '').toLowerCase())
    else unknownTags.push([...tag])
  }

  return {
    mutedPubkeys: [...mutedPubkeys],
    blockedPubkeys: [...blockedPubkeys],
    mutedWords: [...mutedWords],
    mutedHashtags: [...mutedHashtags],
    unknownTags,
  }
}

async function encryptForSelf(session: AuthSession, plaintext: string): Promise<string> {
  if (session.method === 'local') {
    if (!session.privateKey || getPublicKey(session.privateKey) !== session.pubkey) {
      throw new Error('Desbloquea tu cuenta antes de cifrar la lista de moderación.')
    }
    const conversationKey = nip44.utils.getConversationKey(session.privateKey, session.pubkey)
    try {
      return nip44.encrypt(plaintext, conversationKey)
    } finally {
      conversationKey.fill(0)
    }
  }
  if (session.method === 'nip07') {
    const extension = window.nostr?.nip44
    if (!extension?.encrypt) throw new Nip44UnavailableError()
    return extension.encrypt(session.pubkey, plaintext)
  }
  if (typeof session.bunkerSigner?.nip44Encrypt !== 'function') {
    throw new Nip44UnavailableError()
  }
  return session.bunkerSigner.nip44Encrypt(session.pubkey, plaintext)
}

async function decryptForSelf(session: AuthSession, ciphertext: string): Promise<string> {
  if (session.method === 'local') {
    if (!session.privateKey || getPublicKey(session.privateKey) !== session.pubkey) {
      throw new Error('Desbloquea tu cuenta antes de descifrar la lista de moderación.')
    }
    const conversationKey = nip44.utils.getConversationKey(session.privateKey, session.pubkey)
    try {
      return nip44.decrypt(ciphertext, conversationKey)
    } finally {
      conversationKey.fill(0)
    }
  }
  if (session.method === 'nip07') {
    const extension = window.nostr?.nip44
    if (!extension?.decrypt) throw new Nip44UnavailableError()
    return extension.decrypt(session.pubkey, ciphertext)
  }
  if (typeof session.bunkerSigner?.nip44Decrypt !== 'function') {
    throw new Nip44UnavailableError()
  }
  return session.bunkerSigner.nip44Decrypt(session.pubkey, ciphertext)
}

export async function parseMuteListEvent(
  event: Event | null,
  session: AuthSession,
): Promise<MuteListDocument> {
  if (event && (event.kind !== 10000 || event.pubkey !== session.pubkey || !verifyEvent(event))) {
    throw new Error('El evento de moderación no tiene una firma válida o no pertenece a esta cuenta.')
  }

  const publicTags = event?.tags.map((tag) => [...tag]) ?? []
  const parsedPublic = parseTags(publicTags)
  let unreadablePrivateContent = false
  let parsedPrivate = {
    mutedPubkeys: [] as string[],
    blockedPubkeys: [] as string[],
    mutedWords: [] as string[],
    mutedHashtags: [] as string[],
    unknownTags: [] as string[][],
  }

  if (event?.content) {
    if (event.content.length > MODERATION_LIST_LIMITS.encryptedContentCharacters) {
      throw new Error('La lista privada de moderación supera el tamaño permitido.')
    }
    try {
      const plaintext = await decryptForSelf(session, event.content)
      let privateTags: unknown
      try {
        privateTags = JSON.parse(plaintext)
      } catch {
        throw new Error('No se pudo interpretar el contenido privado de la lista NIP-51.')
      }
      parsedPrivate = parseTags(normalizeTags(privateTags))
    } catch (error) {
      if (!(error instanceof Nip44UnavailableError)) throw error
      unreadablePrivateContent = true
    }
  }

  return {
    event,
    mutedPubkeys: [...new Set([...parsedPublic.mutedPubkeys, ...parsedPrivate.mutedPubkeys])],
    blockedPubkeys: [...new Set([...parsedPublic.blockedPubkeys, ...parsedPrivate.blockedPubkeys])],
    mutedWords: [...new Set([...parsedPublic.mutedWords, ...parsedPrivate.mutedWords])],
    mutedHashtags: [...new Set([...parsedPublic.mutedHashtags, ...parsedPrivate.mutedHashtags])],
    unknownPublicTags: parsedPublic.unknownTags,
    unknownPrivateTags: parsedPrivate.unknownTags,
    ...(unreadablePrivateContent ? { unreadablePrivateContent: true } : {}),
  }
}

function recognizedListTags(lists: ModerationLists): string[][] {
  return [
    ...[...new Set(lists.mutedPubkeys)]
      .filter((pubkey) => PUBKEY_PATTERN.test(pubkey))
      .map((pubkey) => ['p', pubkey]),
    ...[...new Set(lists.blockedPubkeys)]
      .filter((pubkey) => PUBKEY_PATTERN.test(pubkey))
      .map((pubkey) => ['blocked', pubkey]),
    ...Array.from(
      new Set(lists.mutedWords.map((word) => word.trim().toLocaleLowerCase()).filter(Boolean)),
      (word) => ['word', word],
    ),
    ...Array.from(
      new Set(lists.mutedHashtags.map((tag) => tag.trim().replace(/^#/, '').toLocaleLowerCase()).filter(Boolean)),
      (tag) => ['t', tag],
    ),
  ]
}

export async function createMuteListTemplate(
  current: MuteListDocument | null,
  lists: ModerationLists,
  mode: Exclude<ModerationSyncMode, 'local'>,
  session: AuthSession,
): Promise<EventTemplate> {
  const source = current ?? lists
  if (current?.unreadablePrivateContent && mode === 'encrypted') {
    throw new Nip44UnavailableError()
  }
  const publicUnknown = source.unknownPublicTags.map((tag) => [...tag])
  const privateUnknown = source.unknownPrivateTags.map((tag) => [...tag])
  const listTags = recognizedListTags(lists)
  const privateContent =
    mode === 'public'
      ? privateUnknown.length > 0
        ? await encryptForSelf(session, JSON.stringify(privateUnknown))
        : ''
      : await encryptForSelf(session, JSON.stringify([...privateUnknown, ...listTags]))

  return {
    kind: 10000,
    created_at: Math.floor(Date.now() / 1000),
    tags: mode === 'public' ? [...publicUnknown, ...listTags] : publicUnknown,
    content: privateContent,
  }
}

export function countModerationEntries(lists: Pick<
  ModerationLists,
  'mutedPubkeys' | 'blockedPubkeys' | 'mutedWords' | 'mutedHashtags'
>): number {
  return new Set([
    ...lists.mutedPubkeys.map((item) => `p:${item}`),
    ...lists.blockedPubkeys.map((item) => `blocked:${item}`),
    ...lists.mutedWords.map((item) => `word:${item}`),
    ...lists.mutedHashtags.map((item) => `t:${item}`),
  ]).size
}

export function shouldConfirmModerationShrink(previousCount: number, nextCount: number): boolean {
  return previousCount > 10 && nextCount < previousCount * 0.7
}
