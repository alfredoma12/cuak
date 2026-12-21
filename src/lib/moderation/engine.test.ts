import { describe, expect, it } from 'vitest'
import {
  evaluateModeration,
  filterModeratedEvents,
  getModerationPresentation,
  getNeverFilteredCategories,
  type ModerationContext,
} from './engine'
import type { Event } from 'nostr-tools'
import { getOfficialPubkey } from '../../config/official'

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
  it('elimina contenido ilegible y conserva el marcador solo en el perfil propio', () => {
    const unreadable = event('{"data":"hex"}')
    const evaluated = [{
      event: unreadable,
      decision: { action: 'hide' as const, reason: 'unreadable_content' as const },
    }]

    expect(filterModeratedEvents(evaluated, 'feed', author)).toEqual([])
    expect(filterModeratedEvents(evaluated, 'thread', author)).toEqual([])
    expect(filterModeratedEvents(evaluated, 'profile', author, 'f'.repeat(64))).toEqual([])
    expect(filterModeratedEvents(evaluated, 'profile', author, author)).toEqual([unreadable])
    expect(getModerationPresentation(evaluated[0].decision, 'profile', true))
      .toBe('own-unreadable')
  })

  it('oculta spam en feeds y deja un marcador solo al abrir el perfil o hilo', () => {
    const spam = event('nota #chile #mexico #peru #argentina', [
      ['t', 'chile'], ['t', 'mexico'], ['t', 'peru'], ['t', 'argentina'],
    ])
    const evaluated = [{
      event: spam,
      decision: { action: 'hide' as const, reason: 'country_hashtag_spam' as const },
    }]

    expect(filterModeratedEvents(evaluated, 'feed')).toEqual([])
    expect(filterModeratedEvents(evaluated, 'profile', 'f'.repeat(64), author)).toEqual([spam])
    expect(filterModeratedEvents(evaluated, 'thread')).toEqual([spam])
    expect(getModerationPresentation(evaluated[0].decision, 'thread', false)).toBe('marker')
  })

  it('reserva el marcador de blocklist para perfil e hilo y conserva avisos CW', () => {
    const blockedDecision = { action: 'hide' as const, reason: 'cuak_rules' as const }
    const sensitive = event('contenido sensible', [['content-warning', 'aviso']])
    const warning = evaluateModeration(sensitive, context())

    expect(getModerationPresentation(blockedDecision, 'feed', false)).toBe('drop')
    expect(getModerationPresentation(blockedDecision, 'notification', false)).toBe('drop')
    expect(getModerationPresentation(blockedDecision, 'profile', false)).toBe('cuak-marker')
    expect(getModerationPresentation(blockedDecision, 'thread', false)).toBe('cuak-marker')
    expect(filterModeratedEvents([{ event: sensitive, decision: warning }], 'feed')).toEqual([sensitive])
  })

  it('oculta autores silenciados y bloqueados', () => {
    const mutedEvent = event('hola')
    const mutedDecision = evaluateModeration(
      mutedEvent,
      context({ mutedPubkeys: new Set([author]) }),
    )
    expect(mutedDecision).toEqual({
      action: 'hide',
      reason: 'muted_user',
    })
    const blockedEvent = event('hola', [], author, 'd'.repeat(64))
    const blockedDecision = evaluateModeration(
      blockedEvent,
      context({ blockedPubkeys: new Set([author]) }),
    )
    expect(blockedDecision).toEqual({
      action: 'hide',
      reason: 'blocked_user',
    })
    expect(filterModeratedEvents(
      [{ event: mutedEvent, decision: mutedDecision }],
      'notification',
    )).toEqual([])
    expect(filterModeratedEvents(
      [{ event: blockedEvent, decision: blockedDecision }],
      'notification',
    )).toEqual([])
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
      pubkey: 'f'.repeat(64),
      hideHashtagSpam: true,
    }))).toMatchObject({ action: 'hide', reason: 'spam_hashtags' })
    const mentions = Array.from({ length: 4 }, (_, index) => ['p', String(index).padStart(64, '0')])
    expect(evaluateModeration(event('menciones', mentions), context({
      pubkey: 'f'.repeat(64),
      hideUnknownMentionSpam: true,
    }))).toMatchObject({ action: 'hide', reason: 'spam_mentions' })
    expect(evaluateModeration(event('sin perfil'), context({
      pubkey: 'f'.repeat(64),
      hideNoProfileSpam: true,
      profilePresence: 'missing',
    }))).toMatchObject({ action: 'hide', reason: 'spam_no_profile' })
  })

  it('oculta notas etiquetadas con hashtags de más de tres países distintos', () => {
    expect(evaluateModeration(
      event('#chile #mexico #peru #argentina'),
      context({ pubkey: 'f'.repeat(64) }),
    )).toMatchObject({ action: 'hide', reason: 'country_hashtag_spam' })
    expect(evaluateModeration(
      event('#chile #mexico #peru'),
      context({ pubkey: 'f'.repeat(64) }),
    ).action).toBe('show')
  })

  it('no aplica spam al autor, al perfil visto, a seguidos ni a la cuenta oficial', () => {
    const countries = event('#chile #mexico #peru #argentina #colombia #brasil', [
      ['t', 'chile'],
      ['t', 'mexico'],
      ['t', 'peru'],
      ['t', 'argentina'],
      ['t', 'colombia'],
      ['t', 'brasil'],
    ])
    const official = getOfficialPubkey()
    expect(official).toBeTruthy()
    expect(evaluateModeration(countries, context())).toEqual({ action: 'show' })
    expect(evaluateModeration(countries, context({
      pubkey: 'f'.repeat(64),
      viewedProfilePubkey: author,
    }))).toEqual({ action: 'show' })
    expect(evaluateModeration(
      { ...countries, pubkey: official ?? '' },
      context({ pubkey: 'f'.repeat(64) }),
    )).toEqual({ action: 'show' })
    expect(evaluateModeration(countries, context({
      pubkey: 'f'.repeat(64),
      followingPubkeys: new Set([author]),
      hideHashtagSpam: true,
      hideUnknownMentionSpam: true,
      hideNoProfileSpam: true,
      profilePresence: 'missing',
    }))).toEqual({ action: 'show' })
  })

  it('no aplica spam a notas propias sin perfil, pero conserva bloqueos y silenciados', () => {
    const hashtags = Array.from({ length: 9 }, (_, index) => ['t', `tag${index}`])
    const mentions = Array.from({ length: 4 }, (_, index) => [
      'p',
      String(index).padStart(64, '0'),
    ])
    expect(evaluateModeration(event('sin kind 0'), context({
      hideNoProfileSpam: true,
      profilePresence: 'missing',
    }))).toEqual({ action: 'show' })
    expect(evaluateModeration(event('muchas etiquetas', hashtags), context({
      hideHashtagSpam: true,
    }))).toEqual({ action: 'show' })
    expect(evaluateModeration(event('muchas menciones', mentions), context({
      hideUnknownMentionSpam: true,
    }))).toEqual({ action: 'show' })
    expect(evaluateModeration(event('sin perfil'), context({
      blockedPubkeys: new Set([author]),
      hideNoProfileSpam: true,
      profilePresence: 'missing',
    }))).toMatchObject({ action: 'hide', reason: 'blocked_user' })
    expect(evaluateModeration(event('sin perfil'), context({
      mutedPubkeys: new Set([author]),
      hideNoProfileSpam: true,
      profilePresence: 'missing',
    }))).toMatchObject({ action: 'hide', reason: 'muted_user' })
  })

  it('no oculta una nota de seis países en perfiles propios/oficiales, sí alerta a desconocidos', () => {
    const sixCountryNote = event('nota de países', [
      ['t', 'chile'],
      ['t', 'mexico'],
      ['t', 'peru'],
      ['t', 'argentina'],
      ['t', 'colombia'],
      ['t', 'brasil'],
    ])
    const official = getOfficialPubkey()
    expect(official).toBeTruthy()
    expect(evaluateModeration(sixCountryNote, context())).toEqual({ action: 'show' })
    expect(evaluateModeration(
      { ...sixCountryNote, pubkey: official ?? '' },
      context({ pubkey: 'f'.repeat(64), viewedProfilePubkey: official ?? undefined }),
    )).toEqual({ action: 'show' })
    expect(evaluateModeration(sixCountryNote, context({
      pubkey: 'f'.repeat(64),
      hideHashtagSpam: true,
    }))).toMatchObject({ action: 'hide', reason: 'country_hashtag_spam' })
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
