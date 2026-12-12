import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { Event } from 'nostr-tools/pure'
import { isProfileReply, isProfileRootPost } from './events'
import { updateProfileFeedCache } from './feedCache'

const author = 'a'.repeat(64)
const rootId = 'b'.repeat(64)

function note(tags: string[][], id: string): Event {
  return {
    id,
    pubkey: author,
    created_at: 1,
    kind: 1,
    tags,
    content: 'nota',
    sig: '0'.repeat(128),
  }
}

describe('clasificación del feed de perfil', () => {
  it('separa respuestas de notas con e mention o citas', () => {
    const reply = note([
      ['e', rootId, '', 'root'],
      ['e', rootId, '', 'reply'],
    ], 'c'.repeat(64))
    const mention = note([['e', rootId, '', 'mention']], 'd'.repeat(64))
    const quote = note([
      ['e', rootId, '', 'reply'],
      ['q', rootId, '', author],
    ], 'e'.repeat(64))

    expect(isProfileReply(reply)).toBe(true)
    expect(isProfileRootPost(reply)).toBe(false)
    expect(isProfileReply(mention)).toBe(false)
    expect(isProfileRootPost(mention)).toBe(true)
    expect(isProfileReply(quote)).toBe(false)
    expect(isProfileRootPost(quote)).toBe(true)
    expect(isProfileReply(note([['e', rootId]], 'f'.repeat(64)))).toBe(true)
  })

  it('inserta la publicación en caché del perfil y la retira al fallar', () => {
    const queryClient = new QueryClient()
    const event = note([], '1'.repeat(64))
    const key = ['nostr-profile-feed', ['wss://relay.example'], author, 'posts']

    updateProfileFeedCache(queryClient, ['wss://relay.example'], author, event, true)
    expect(queryClient.getQueryData<{ pages: { events: Event[] }[] }>(key)?.pages[0].events)
      .toEqual([event])

    updateProfileFeedCache(queryClient, ['wss://relay.example'], author, event, false)
    expect(queryClient.getQueryData<{ pages: { events: Event[] }[] }>(key)?.pages[0].events)
      .toEqual([])
    queryClient.clear()
  })
})
