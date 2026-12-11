import { useCallback, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  fetchContactList,
  fetchContactListForUpdate,
  createContactListUpdate,
  type ContactList,
} from '../lib/nostr/contacts'
import { useNostrPublish, AuthenticationRequiredError } from './useNostrPublish'
import { useAuthStore, type AuthSession } from '../store/authStore'
import { useContactStore } from '../store/contactStore'
import { useRelayStore } from '../store/relayStore'

const followActionTimes: number[] = []
let contactMutationQueue: Promise<void> = Promise.resolve()

function reserveFollowAction() {
  const now = Date.now()
  while (followActionTimes.length > 0 && now - followActionTimes[0] >= 60_000) {
    followActionTimes.shift()
  }
  if (followActionTimes.length >= 10) {
    throw new Error('Alcanzaste el límite de 10 cambios de seguidos por minuto.')
  }
  followActionTimes.push(now)
}

function serializeContactMutation<T>(action: () => Promise<T>): Promise<T> {
  const result = contactMutationQueue.then(action, action)
  contactMutationQueue = result.then(() => undefined, () => undefined)
  return result
}

export function useContacts(pubkey: string | undefined) {
  const relays = useRelayStore((state) => state.readRelays)
  const setList = useContactStore((state) => state.setList)
  const query = useQuery({
    queryKey: ['nostr-contacts', relays, pubkey],
    queryFn: ({ signal }) => fetchContactList(relays, pubkey as string, signal),
    enabled: Boolean(pubkey && relays.length > 0),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    retry: 1,
  })

  useEffect(() => {
    if (pubkey && query.data) setList(pubkey, query.data)
  }, [pubkey, query.data, setList])

  return query
}

export function useFollowAccount(sessionOverride?: AuthSession) {
  const activeSession = useAuthStore((state) => state.session)
  const session = sessionOverride ?? activeSession
  const relays = useRelayStore((state) => state.readRelays)
  const setList = useContactStore((state) => state.setList)
  const queryClient = useQueryClient()
  const { publish } = useNostrPublish(sessionOverride)

  const setFollowing = useCallback(
    async (targetPubkey: string, follow: boolean) => {
      if (!session) throw new AuthenticationRequiredError()
      if (!/^[0-9a-f]{64}$/i.test(targetPubkey) || targetPubkey === session.pubkey) {
        throw new Error('La cuenta indicada no se puede seguir.')
      }

      reserveFollowAction()
      return serializeContactMutation(async () => {
        const lastKnown = useContactStore.getState().lists[session.pubkey]
        const latest = await fetchContactListForUpdate(relays, session.pubkey)
        const template = createContactListUpdate(latest, targetPubkey, follow)
        if (!template) {
          setList(session.pubkey, latest)
          queryClient.setQueryData(
            ['nostr-contacts', relays, session.pubkey],
            latest,
          )
          return latest
        }

        const nextPubkeys = follow
          ? [...new Set([...latest.pubkeys, targetPubkey.toLowerCase()])]
          : latest.pubkeys.filter((pubkey) => pubkey !== targetPubkey.toLowerCase())
        const optimistic: ContactList = {
          ...latest,
          pubkeys: nextPubkeys,
          tags: template.tags.map((tag) => [...tag]),
          content: template.content,
        }
        const previousCount = lastKnown?.pubkeys.length ?? 0
        if (
          previousCount > 10 &&
          optimistic.pubkeys.length < previousCount * 0.7 &&
          !window.confirm(
            `La lista nueva tendrá ${optimistic.pubkeys.length} cuentas, más de un 30 % menos que las ${previousCount} guardadas localmente. ¿Confirmas que quieres publicar este cambio?`,
          )
        ) {
          setList(session.pubkey, latest)
          queryClient.setQueryData(
            ['nostr-contacts', relays, session.pubkey],
            latest,
          )
          return latest
        }
        const key = ['nostr-contacts', relays, session.pubkey] as const
        setList(session.pubkey, optimistic)
        queryClient.setQueryData(key, optimistic)

        try {
          await publish(template, {
            onRollback: () => {
              setList(session.pubkey, latest)
              queryClient.setQueryData(key, latest)
            },
          })
          queryClient.invalidateQueries({ queryKey: key })
          return optimistic
        } catch (error) {
          setList(session.pubkey, latest)
          queryClient.setQueryData(key, latest)
          throw error
        }
      })
    },
    [publish, queryClient, relays, session, setList],
  )

  return { setFollowing, session }
}
