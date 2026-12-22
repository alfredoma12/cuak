import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { fetchProfiles, type VerifiedProfile } from '../lib/nostr/events'
import {
  readCachedProfiles,
  writeCachedProfiles,
  type CachedProfile,
} from '../lib/nostr/profileCache'
import { useRelayStore } from '../store/relayStore'
import type { ProfilePresence } from '../lib/moderation/engine'

type Profile = Record<string, unknown>
type ProfileCache = Record<string, CachedProfile>

const PROFILE_CACHE_TIME = 5 * 60_000
const PROFILE_RETRY_INTERVAL = 15_000
const PROFILE_NEGATIVE_CACHE_TIME = 15_000
const EMPTY_PROFILE_CACHE: ProfileCache = {}
const PROFILE_BATCH_SIZE = 100
const MAX_PROFILE_PUBKEYS = 500

export function normalizeProfilePubkeys(
  pubkeys: string[],
  maxPubkeys = MAX_PROFILE_PUBKEYS,
): string[] {
  return [...new Set(pubkeys)]
    .filter((pubkey) => /^[0-9a-f]{64}$/i.test(pubkey))
    .map((pubkey) => pubkey.toLowerCase())
    .sort()
    .slice(0, maxPubkeys)
}

async function fetchProfilesInBatches(
  relays: string[],
  pubkeys: string[],
  signal: AbortSignal,
): Promise<Record<string, VerifiedProfile>> {
  const profiles: Record<string, VerifiedProfile> = {}
  for (let index = 0; index < pubkeys.length; index += PROFILE_BATCH_SIZE) {
    if (signal.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
    Object.assign(
      profiles,
      await fetchProfiles(relays, pubkeys.slice(index, index + PROFILE_BATCH_SIZE), signal),
    )
  }
  return profiles
}

export function useProfiles(pubkeys: string[], maxPubkeys = MAX_PROFILE_PUBKEYS) {
  const relays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const normalizedPubkeys = useMemo(
    () => normalizeProfilePubkeys(pubkeys, maxPubkeys),
    [maxPubkeys, pubkeys],
  )
  const persistedQuery = useQuery({
    queryKey: ['nostr-profiles-persistent', normalizedPubkeys],
    queryFn: () => readCachedProfiles(normalizedPubkeys),
    enabled: normalizedPubkeys.length > 0,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: 0,
  })
  const cacheKey = useMemo(() => ['nostr-profiles-cache', relays] as const, [relays])
  const memoryCacheQuery = useQuery<ProfileCache>({
    queryKey: cacheKey,
    queryFn: async () => EMPTY_PROFILE_CACHE,
    initialData: EMPTY_PROFILE_CACHE,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
  })
  const cachedProfiles = useMemo(
    () => ({
      ...persistedQuery.data,
      ...memoryCacheQuery.data,
    }),
    [memoryCacheQuery.data, persistedQuery.data],
  )
  const missingPubkeys = useMemo(
    () =>
      normalizedPubkeys.filter((pubkey) => {
        const entry = cachedProfiles[pubkey]
        const cacheDuration = entry?.profile
          ? PROFILE_CACHE_TIME
          : PROFILE_NEGATIVE_CACHE_TIME
        return !entry || Date.now() - entry.fetchedAt >= cacheDuration
      }),
    [cachedProfiles, normalizedPubkeys],
  )
  const profileQueryKey = useMemo(
    () => ['nostr-profiles-fetch', relays, missingPubkeys] as const,
    [missingPubkeys, relays],
  )
  const query = useQuery({
    queryKey: profileQueryKey,
    queryFn: ({ signal, client }) => {
      const current = client.getQueryData<Record<string, VerifiedProfile>>(profileQueryKey) ?? {}
      const unanswered = missingPubkeys.filter((pubkey) => !current[pubkey])
      return fetchProfilesInBatches(relays, unanswered, signal)
    },
    enabled: missingPubkeys.length > 0 && relays.length > 0,
    staleTime: PROFILE_CACHE_TIME,
    gcTime: 30 * 60_000,
    retry: 1,
    refetchInterval: (current) =>
      missingPubkeys.some((pubkey) => !current.state.data?.[pubkey])
        ? PROFILE_RETRY_INTERVAL
        : false,
  })

  useEffect(() => {
    if (!query.data || missingPubkeys.length === 0) return
    const fetchedAt = Date.now()
    const updated: ProfileCache = {}
    queryClient.setQueryData<ProfileCache>(cacheKey, (current) => {
      const next = { ...current }
      for (const pubkey of missingPubkeys) {
        const fetched = query.data[pubkey]
        const entry: CachedProfile = {
          profile: fetched?.profile ?? null,
          fetchedAt,
          ...(fetched ? { event: fetched.event } : {}),
        }
        next[pubkey] = entry
        updated[pubkey] = entry
      }
      return next
    })
    if (Object.keys(updated).length > 0) {
      void writeCachedProfiles(updated).catch((error: unknown) => {
        if (import.meta.env.DEV) {
          console.warn('[Cuak] No se pudo guardar la caché local de perfiles.', error)
        }
      })
    }
  }, [cacheKey, missingPubkeys, query.data, queryClient])

  useEffect(() => {
    if (import.meta.env.DEV && persistedQuery.error) {
      console.warn('[Cuak] No se pudo leer la caché local de perfiles.', persistedQuery.error)
    }
  }, [persistedQuery.error])

  const profiles = useMemo(() => {
    const result: Record<string, Profile> = {}
    for (const [pubkey, entry] of Object.entries(cachedProfiles ?? EMPTY_PROFILE_CACHE)) {
      if (entry.profile) result[pubkey] = entry.profile
    }
    for (const [pubkey, entry] of Object.entries(query.data ?? {})) {
      result[pubkey] = entry.profile
    }
    return result
  }, [cachedProfiles, query.data])

  const profilePresenceByPubkey = useMemo(() => {
    const result: Record<string, ProfilePresence> = {}
    for (const pubkey of normalizedPubkeys) {
      const entry = cachedProfiles[pubkey]
      const cacheDuration = entry?.profile
        ? PROFILE_CACHE_TIME
        : PROFILE_NEGATIVE_CACHE_TIME
      if (entry && Date.now() - entry.fetchedAt < cacheDuration) {
        result[pubkey] = entry.profile ? 'present' : 'missing'
      } else {
        result[pubkey] = 'unknown'
      }
    }
    return result
  }, [cachedProfiles, normalizedPubkeys])

  return { ...query, data: profiles, profilePresenceByPubkey }
}
