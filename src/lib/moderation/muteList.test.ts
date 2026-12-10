import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import {
  countModerationEntries,
  createMuteListTemplate,
  parseMuteListEvent,
  shouldConfirmModerationShrink,
  type MuteListDocument,
} from './muteList'
import type { AuthSession } from '../../store/authStore'

function localSession(privateKey = generateSecretKey()): AuthSession {
  return {
    pubkey: getPublicKey(privateKey),
    npub: '',
    displayName: '',
    method: 'local',
    privateKey,
    backupConfirmed: true,
  }
}

const emptyDocument = (): MuteListDocument => ({
  event: null,
  mutedPubkeys: [],
  blockedPubkeys: [],
  mutedWords: [],
  mutedHashtags: [],
  unknownPublicTags: [['custom-public', 'kept']],
  unknownPrivateTags: [['custom-private', 'kept']],
})

describe('kind 10000 moderation lists', () => {
  it('cifra la lista privada con NIP-44 y la lee después de verificar la firma', async () => {
    const session = localSession()
    const lists = {
      ...emptyDocument(),
      mutedPubkeys: ['a'.repeat(64)],
      blockedPubkeys: ['b'.repeat(64)],
      mutedWords: ['spam'],
      mutedHashtags: ['fraude'],
    }
    const template = await createMuteListTemplate(emptyDocument(), lists, 'encrypted', session)
    expect(template.tags).toContainEqual(['custom-public', 'kept'])
    expect(template.content).not.toContain('spam')
    expect(template.content).not.toContain('custom-private')
    const signed = finalizeEvent(template, session.privateKey!)
    const parsed = await parseMuteListEvent(signed, session)
    expect(parsed.mutedPubkeys).toContain('a'.repeat(64))
    expect(parsed.blockedPubkeys).toContain('b'.repeat(64))
    expect(parsed.mutedWords).toContain('spam')
    expect(parsed.mutedHashtags).toContain('fraude')
    expect(parsed.unknownPrivateTags).toContainEqual(['custom-private', 'kept'])
  })

  it('publica los elementos claramente en tags solo en modo público y conserva los desconocidos', async () => {
    const session = localSession()
    const lists = {
      ...emptyDocument(),
      mutedPubkeys: ['a'.repeat(64)],
      mutedWords: ['estafa'],
    }
    const template = await createMuteListTemplate(emptyDocument(), lists, 'public', session)
    expect(template.tags).toContainEqual(['p', 'a'.repeat(64)])
    expect(template.tags).toContainEqual(['word', 'estafa'])
    expect(template.tags).toContainEqual(['custom-public', 'kept'])
    expect(template.content).not.toBe('')
    const signed = finalizeEvent(template, session.privateKey!)
    const parsed = await parseMuteListEvent(signed, session)
    expect(parsed.unknownPrivateTags).toContainEqual(['custom-private', 'kept'])
  })

  it('cuenta entradas únicas y pide confirmar reducciones superiores al 30 %', () => {
    const lists = {
      ...emptyDocument(),
      mutedPubkeys: ['a'.repeat(64), 'a'.repeat(64)],
      mutedWords: ['spam', 'fraude'],
    }
    expect(countModerationEntries(lists)).toBe(3)
    expect(shouldConfirmModerationShrink(20, 13)).toBe(true)
    expect(shouldConfirmModerationShrink(20, 14)).toBe(false)
    expect(shouldConfirmModerationShrink(10, 0)).toBe(false)
  })

  it('rechaza listas remotas que superan el límite seguro de etiquetas', async () => {
    const session = localSession()
    const signed = finalizeEvent(
      {
        kind: 10000,
        created_at: Math.floor(Date.now() / 1000),
        tags: Array.from({ length: 5_001 }, (_, index) => ['word', `palabra-${index}`]),
        content: '',
      },
      session.privateKey!,
    )
    await expect(parseMuteListEvent(signed, session)).rejects.toThrow(
      'supera el número máximo de etiquetas',
    )
  })
})
