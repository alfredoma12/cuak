import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { fetchProfiles } from '../lib/nostr/events'
import { useRelayStore } from '../store/relayStore'
import type { ProfilePresence } from '../lib/moderation/engine'

type Profile = Record<string, unknown>

interface CachedProfile {
  profile: Profile | null
  fetchedAt: number
}

type ProfileCache = Record<string, CachedProfile>

const PROFILE_CACHE_TIME = 5 * 60_000
const EMPTY_PROFILE_CACHE: ProfileCache = {}
const PROFILE_BATCH_SIZE = 100

async function fetchProfilesInBatches(
  relays: string[],
  pubkeys: string[],
  signal: AbortSignal,
) {
  const profiles: Record<string, Profile> = {}
  for (let index = 0; index < pubkeys.length; index += PROFILE_BATCH_SIZE) {
    if (signal.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
    Object.assign(
      profiles,
      await fetchProfiles(relays, pubkeys.slice(index, index + PROFILE_BATCH_SIZE), signal),
    )
  }
  return profiles
}

export function useProfiles(pubkeys: string[], maxPubkeys = 100) {
  const relays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const normalizedPubkeys = useMemo(
    () =>
      [...new Set(pubkeys)]
        .filter((pubkey) => /^[0-9a-f]{64}$/i.test(pubkey))
        .sort()
        .slice(0, maxPubkeys),
    [maxPubkeys, pubkeys],
  )
  const cacheKey = useMemo(() => ['nostr-profiles-cache', relays] as const, [relays])
  const cachedProfiles = queryClient.getQueryData<ProfileCache>(cacheKey) ?? EMPTY_PROFILE_CACHE
  const missingPubkeys = useMemo(
    () =>
      normalizedPubkeys.filter((pubkey) => {
        const entry = cachedProfiles[pubkey]
        return !entry || Date.now() - entry.fetchedAt >= PROFILE_CACHE_TIME
      }),
    [cachedProfiles, normalizedPubkeys],
  )
  const query = useQuery({
    queryKey: ['nostr-profiles-fetch', relays, missingPubkeys],
    queryFn: ({ signal }) => fetchProfilesInBatches(relays, missingPubkeys, signal),
    enabled: missingPubkeys.length > 0 && relays.length > 0,
    staleTime: PROFILE_CACHE_TIME,
    gcTime: 30 * 60_000,
    retry: 1,
  })

  useEffect(() => {
    if (!query.data || missingPubkeys.length === 0) return
    queryClient.setQueryData<ProfileCache>(cacheKey, (current) => {
      const next = { ...current }
      for (const pubkey of missingPubkeys) {
        next[pubkey] = {
          profile: query.data[pubkey] ?? null,
          fetchedAt: Date.now(),
        }
      }
      return next
    })
  }, [cacheKey, missingPubkeys, query.data, queryClient])

  const profiles = useMemo(() => {
    const result: Record<string, Profile> = {}
    for (const [pubkey, entry] of Object.entries(cachedProfiles)) {
      if (entry.profile) result[pubkey] = entry.profile
    }
    return { ...result, ...query.data }
  }, [cachedProfiles, query.data])

  const profilePresenceByPubkey = useMemo(() => {
    const result: Record<string, ProfilePresence> = {}
    for (const pubkey of normalizedPubkeys) {
      const entry = cachedProfiles[pubkey]
      if (entry && Date.now() - entry.fetchedAt < PROFILE_CACHE_TIME) {
        result[pubkey] = entry.profile ? 'present' : 'missing'
      } else {
        result[pubkey] = 'unknown'
      }
    }
    return result
  }, [cachedProfiles, normalizedPubkeys])

  return { ...query, data: profiles, profilePresenceByPubkey }
}
