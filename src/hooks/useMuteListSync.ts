import { useCallback, useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchEventsByFilterQuorum } from '../lib/nostr/events'
import {
  createMuteListTemplate,
  parseMuteListEvent,
  type MuteListDocument,
  countModerationEntries,
  shouldConfirmModerationShrink,
} from '../lib/moderation/muteList'
import { MODERATION_LIST_READ_QUORUM } from '../config/moderation'
import { useAuthStore, type AuthSession } from '../store/authStore'
import {
  useModerationStore,
  type ModerationLists,
  type SyncedModerationLists,
} from '../store/moderationStore'
import { useRelayStore } from '../store/relayStore'
import { useNostrPublish } from './useNostrPublish'

const mergedMuteListVersions = new Map<string, string>()

async function fetchLatestMuteList(
  relays: string[],
  session: AuthSession,
  signal?: AbortSignal,
): Promise<MuteListDocument> {
  const { events } = await fetchEventsByFilterQuorum(
    relays,
    { kinds: [10000], authors: [session.pubkey], limit: 20 },
    MODERATION_LIST_READ_QUORUM,
    signal,
  )
  const latest = events
    .filter(
      (event) =>
        event.kind === 10000 &&
        event.pubkey === session.pubkey &&
        Number.isSafeInteger(event.created_at) &&
        event.created_at >= 0,
    )
    .sort((left, right) => right.created_at - left.created_at || right.id.localeCompare(left.id))[0] ?? null
  return parseMuteListEvent(latest, session)
}

function mergeLocalAndLatest(
  local: ModerationLists,
  baseline: SyncedModerationLists,
  latest: ModerationLists,
): ModerationLists {
  const rebase = (base: string[], current: string[], remote: string[]) => {
    const baseSet = new Set(base)
    const currentSet = new Set(current)
    const remoteSet = new Set(remote)
    for (const item of baseSet) {
      if (!currentSet.has(item)) remoteSet.delete(item)
    }
    for (const item of currentSet) {
      if (!baseSet.has(item)) remoteSet.add(item)
    }
    return [...remoteSet]
  }
  return {
    mutedPubkeys: rebase(baseline.mutedPubkeys, local.mutedPubkeys, latest.mutedPubkeys),
    blockedPubkeys: rebase(baseline.blockedPubkeys, local.blockedPubkeys, latest.blockedPubkeys),
    mutedWords: rebase(baseline.mutedWords, local.mutedWords, latest.mutedWords),
    mutedHashtags: rebase(baseline.mutedHashtags, local.mutedHashtags, latest.mutedHashtags),
    unknownPublicTags: latest.unknownPublicTags,
    unknownPrivateTags: latest.unknownPrivateTags,
  }
}

export function useMuteListSync() {
  const session = useAuthStore((state) => state.session)
  const relays = useRelayStore((state) => state.readRelays)
  const moderation = useModerationStore()
  const { publish } = useNostrPublish()
  const queryClient = useQueryClient()
  const queryKey = useMemo(
    () => ['nostr-mute-list', relays, session?.pubkey] as const,
    [relays, session?.pubkey],
  )
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => {
      if (!session) throw new Error('Inicia sesión para leer la lista NIP-51.')
      return fetchLatestMuteList(relays, session, signal)
    },
    enabled: Boolean(session && relays.length > 0),
    staleTime: 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
  })

  useEffect(() => {
    if (!query.data) return
    const pubkey = session?.pubkey ?? ''
    const eventId = query.data.event?.id ?? 'empty'
    if (mergedMuteListVersions.get(pubkey) === eventId) return
    mergedMuteListVersions.set(pubkey, eventId)
    moderation.mergeRemoteLists(query.data)
  }, [moderation.mergeRemoteLists, query.data, session?.pubkey])

  const publishList = useCallback(async () => {
    const activeSession = useAuthStore.getState().session
    const currentMode = useModerationStore.getState().syncMode
    if (!activeSession) throw new Error('Inicia sesión para publicar una lista de moderación.')
    if (currentMode === 'local') {
      throw new Error('El modo solo local no publica listas en Nostr.')
    }

    const previousEventId = query.data?.event?.id ?? 'empty'
    const latest = await query.refetch()
    if (latest.isError || !latest.data) {
      throw new Error(
        latest.error instanceof Error
          ? latest.error.message
          : 'No se pudo leer la lista NIP-51 más reciente. No se publicó ningún cambio; reintenta.',
      )
    }

    const currentLists = useModerationStore.getState()
    const latestEventId = latest.data.event?.id ?? 'empty'
    const localLists = previousEventId === latestEventId
      ? currentLists
      : mergeLocalAndLatest(
          currentLists,
          currentLists.lastSyncedLists,
          latest.data,
        )
    const previousCount = countModerationEntries(latest.data)
    const nextCount = countModerationEntries(localLists)
    if (
      shouldConfirmModerationShrink(previousCount, nextCount) &&
      !window.confirm(
        `La lista nueva tiene ${nextCount} entradas y la última lista leída tiene ${previousCount}. ` +
          'Esto supone una reducción superior al 30 %. ¿Quieres continuar?',
      )
    ) {
      return null
    }

    if (currentMode === 'public') {
      const unreadableNotice = latest.data.unreadablePrivateContent
        ? '\n\nLa lista privada anterior no se pudo descifrar; los datos locales no incluyen esas entradas.'
        : ''
      if (
        !window.confirm(
          'La lista pública revela en los relays las cuentas, palabras y hashtags moderados.' +
            unreadableNotice +
            '\n\n¿Confirmas que quieres publicar la lista de forma pública?',
        )
      ) {
        return null
      }
    }

    const template = await createMuteListTemplate(
      latest.data,
      localLists,
      currentMode,
      activeSession,
    )
    const event = await publish(template)
    const publishedDocument = await parseMuteListEvent(event, activeSession)
    queryClient.setQueryData(queryKey, publishedDocument)
    return event
  }, [publish, query, queryClient, queryKey])

  return { ...query, publishList }
}
