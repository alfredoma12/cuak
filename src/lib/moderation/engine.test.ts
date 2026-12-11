import { describe, expect, it } from 'vitest'
import { evaluateModeration, getNeverFilteredCategories, type ModerationContext } from './engine'
import type { Event } from 'nostr-tools'

const author = 'a'.repeat(64)

function event(
  content: string,
  tags: string[][] = [],
  pubkey = author,
  id = 'c'.repeat(64),
): Event {
  return {
    id,
    pubkey,
    created_at: 1,
    kind: 1,
    tags,
    content,
    sig: '0'.repeat(128),
  }
}

function context(overrides: Partial<ModerationContext> = {}): ModerationContext {
  return {
    pubkey: author,
    mutedPubkeys: new Set(),
    blockedPubkeys: new Set(),
    mutedWords: [],
    mutedHashtags: new Set(),
    followingPubkeys: new Set(),
    followingLoaded: true,
    hideUnreadableContent: true,
    hideHashtagSpam: false,
    hideUnknownMentionSpam: false,
    hideNoProfileSpam: false,
    sensitiveContentMode: 'prompt',
    hideUnknownMedia: false,
    cacheKey: Math.random().toString(),
    ...overrides,
  }
}

describe('evaluateModeration', () => {
  it('oculta autores silenciados y bloqueados', () => {
    expect(evaluateModeration(event('hola'), context({ mutedPubkeys: new Set([author]) }))).toEqual({
      action: 'hide',
      reason: 'muted_user',
    })
    expect(evaluateModeration(event('hola'), context({ blockedPubkeys: new Set([author]) }))).toEqual({
      action: 'hide',
      reason: 'blocked_user',
    })
  })

  it('oculta palabras, hashtags y contenido ilegible', () => {
    expect(evaluateModeration(event('hola mundo'), context({ mutedWords: ['mundo'] }))).toMatchObject({
      action: 'hide',
      reason: 'muted_word',
    })
    expect(evaluateModeration(event('hola', [['t', 'silencio']]), context({
      mutedHashtags: new Set(['silencio']),
    }))).toMatchObject({ action: 'hide', reason: 'muted_hashtag' })
    expect(evaluateModeration(event('A1b2+/='.repeat(20)), context())).toMatchObject({
      action: 'hide',
      reason: 'unreadable_content',
    })
  })

  it('aplica los filtros de spam opcionales', () => {
    const hashtags = Array.from({ length: 9 }, (_, index) => ['t', `tag${index}`])
    expect(evaluateModeration(event('muchas etiquetas', hashtags), context({
      hideHashtagSpam: true,
    }))).toMatchObject({ action: 'hide', reason: 'spam_hashtags' })
    const mentions = Array.from({ length: 4 }, (_, index) => ['p', String(index).padStart(64, '0')])
    expect(evaluateModeration(event('menciones', mentions), context({
      hideUnknownMentionSpam: true,
    }))).toMatchObject({ action: 'hide', reason: 'spam_mentions' })
    expect(evaluateModeration(event('sin perfil'), context({
      hideNoProfileSpam: true,
      profilePresence: 'missing',
    }))).toMatchObject({ action: 'hide', reason: 'spam_no_profile' })
  })

  it('oculta notas etiquetadas con hashtags de más de tres países distintos', () => {
    expect(evaluateModeration(
      event('#chile #mexico #peru #argentina'),
      context(),
    )).toMatchObject({ action: 'hide', reason: 'country_hashtag_spam' })
    expect(evaluateModeration(
      event('#chile #mexico #peru'),
      context(),
    ).action).toBe('show')
  })

  it('avisa de contenido sensible y oculta entradas de la blocklist sin exponer texto', () => {
    expect(evaluateModeration(event('sensible', [['content-warning', 'aviso']]), context())).toMatchObject({
      action: 'warn',
      reason: 'sensitive_content',
    })
    expect(evaluateModeration(event('no debe mostrarse'), context({
      blocklist: [{ id: 'c'.repeat(64), category: 'doxxing', date: '2026-01-01', reference: 'caso-1' }],
      mutedPubkeys: new Set([author]),
    }))).toMatchObject({ action: 'hide', reason: 'cuak_rules' })
  })

  it('no define opiniones políticas o ideológicas como categorías filtrables', () => {
    expect(getNeverFilteredCategories()).toEqual([
      'opiniones',
      'ideología',
      'crítica política',
      'crítica al gobierno',
      'humor',
    ])
    expect(evaluateModeration(event('crítica política al gobierno'), context()).action).toBe('show')
  })
})
