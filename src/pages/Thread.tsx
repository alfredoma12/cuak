import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Virtuoso } from 'react-virtuoso'
import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert, LoaderCircle, MessageCircle } from 'lucide-react'
import { Post } from '../components/Post'
import { useThread } from '../hooks/useThread'
import { useProfiles } from '../hooks/useProfiles'
import { useEngagements } from '../hooks/useEngagements'
import { useReferencedEvents } from '../hooks/useReferencedEvents'
import type { Event } from 'nostr-tools/pure'
import type { ThreadData } from '../lib/nostr/events'
import { useAuthStore } from '../store/authStore'
import { getEmbeddedRepost } from '../lib/nostr/events'
import { parse as parseNip27 } from 'nostr-tools/nip27'
import { useModerationFilter } from '../hooks/useModeration'
import type { ThreadNavigationContext } from '../hooks/useThread'
import { useNotificationStore } from '../store/notificationStore'

export function Thread() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const navigationContext = (location.state ?? {}) as ThreadNavigationContext
  const sessionPubkey = useAuthStore((state) => state.session?.pubkey)
  const markRead = useNotificationStore((state) => state.markRead)
  const queryClient = useQueryClient()
  const thread = useThread(id, navigationContext)
  const [visibleRange, setVisibleRange] = useState({ startIndex: 0, endIndex: 5 })
  const [locallyDeleted, setLocallyDeleted] = useState<Set<string>>(new Set())
  const allThreadEvents = useMemo(
    () => thread.data
      ? [...thread.data.ancestors, thread.data.target, ...thread.data.replies]
      : [],
    [thread.data],
  )
  const moderatedThreadEvents = useModerationFilter(allThreadEvents, undefined, undefined, 'thread')
  const moderatedIds = useMemo(
    () => new Set(moderatedThreadEvents.map((event) => event.id)),
    [moderatedThreadEvents],
  )
  const visibleEvents = useMemo(() => {
    if (!thread.data) return []
    const visibleReplies = thread.data.replies
      .filter((event) => moderatedIds.has(event.id))
      .slice(
      Math.max(0, visibleRange.startIndex),
      visibleRange.endIndex + 1,
    )
    return [
      ...thread.data.ancestors.filter((event) => moderatedIds.has(event.id)),
      ...(moderatedIds.has(thread.data.target.id) ? [thread.data.target] : []),
      ...visibleReplies,
    ]
  }, [moderatedIds, thread.data, visibleRange])
  const profilePubkeys = useMemo(() => {
    const pubkeys = new Set<string>()
    for (const event of visibleEvents) {
      pubkeys.add(event.pubkey)
      const displayed = getEmbeddedRepost(event) ?? event
      pubkeys.add(displayed.pubkey)
      for (const block of parseNip27(displayed.content)) {
        if (block.type !== 'reference') continue
        if ('pubkey' in block.pointer) pubkeys.add(block.pointer.pubkey)
        else if ('author' in block.pointer && block.pointer.author) {
          pubkeys.add(block.pointer.author)
        }
      }
    }
    return [...pubkeys]
  }, [visibleEvents])
  const profilesQuery = useProfiles(profilePubkeys)
  const profiles = profilesQuery.data ?? {}
  const engagementIds = visibleEvents.map(
    (event) => (getEmbeddedRepost(event) ?? event).id,
  )
  const engagementsQuery = useEngagements(engagementIds)
  const referencesQuery = useReferencedEvents(
    visibleEvents.flatMap((event) => {
      const displayed = getEmbeddedRepost(event) ?? event
      return displayed.tags
        .filter((tag) => tag[0] === 'q' && tag[1])
        .map((tag) => ({ id: tag[1], pubkey: tag[3] }))
    }),
  )
  const referencedEvents = useMemo(
    () => Object.fromEntries((referencesQuery.data ?? []).map((event) => [event.id, event])),
    [referencesQuery.data],
  )
  useEffect(() => {
    if (
      navigationContext.fromNotification &&
      thread.data?.target.id &&
      sessionPubkey
    ) {
      markRead(sessionPubkey, navigationContext.notificationCreatedAt)
    }
  }, [
    markRead,
    navigationContext.fromNotification,
    navigationContext.notificationCreatedAt,
    sessionPubkey,
    thread.data?.target.id,
  ])

  function hideDeleted(event: Event) {
    setLocallyDeleted((current) => new Set(current).add(event.id))
    queryClient.setQueriesData<ThreadData>(
      { queryKey: ['nostr-thread'] },
      (current) =>
        current
          ? {
              ...current,
              ancestors: current.ancestors.filter((item) => item.id !== event.id),
              replies: current.replies.filter((item) => item.id !== event.id),
            }
          : current,
    )
  }

  function restoreDeleted(event: Event) {
    setLocallyDeleted((current) => {
      const next = new Set(current)
      next.delete(event.id)
      return next
    })
    queryClient.setQueriesData<ThreadData>(
      { queryKey: ['nostr-thread'] },
      (current) => {
        if (!current) return current
        if (current.target.id === event.id) return { ...current, target: event }
        if (
          current.ancestors.some((item) => item.id === event.id) ||
          current.replies.some((item) => item.id === event.id)
        ) {
          return current
        }
        if (current.ancestors.some((item) => item.created_at > event.created_at)) {
          return {
            ...current,
            ancestors: [...current.ancestors, event].sort(
              (a, b) => a.created_at - b.created_at,
            ),
          }
        }
        return {
          ...current,
          replies: [...current.replies, event].sort(
            (a, b) => a.created_at - b.created_at,
          ),
        }
      },
    )
  }

  function postProps(event: Event) {
    const displayed = getEmbeddedRepost(event) ?? event
    return {
      event,
      engagements: engagementsQuery.engagements[displayed.id],
      onDeleteOptimistic: hideDeleted,
      onDeleteRollback: restoreDeleted,
      onRequireAuth: () => useAuthStore.setState({ readOnly: false }),
      profile: profiles[event.pubkey],
      profilePresence: profilesQuery.profilePresenceByPubkey[event.pubkey] ?? 'unknown',
      profiles,
      referencedEvents,
      moderationSurface: 'thread' as const,
    }
  }

  if (thread.isPending) {
    return (
      <section aria-label="Cargando hilo" className="thread-state">
        <LoaderCircle aria-hidden="true" size={22} />
        <p>Cargando conversación…</p>
      </section>
    )
  }

  if (!thread.data) {
    return (
      <section aria-labelledby="thread-error" className="thread-state">
        <CircleAlert aria-hidden="true" size={22} />
        <h1 id="thread-error">No se pudo cargar esta publicación todavía</h1>
        <p>{thread.error instanceof Error ? thread.error.message : 'Inténtalo de nuevo.'}</p>
        <button
          className="feed-retry-button"
          disabled={thread.isFetching}
          onClick={() => void thread.refetch()}
          type="button"
        >
          Reintentar
        </button>
        <Link
          className="feed-retry-button"
          state={{ ...navigationContext, seedEvent: undefined, fromNotification: false }}
          to={`/nota/${id}`}
        >
          Abrir hilo igualmente
        </Link>
      </section>
    )
  }

  const { target, ancestors, replies } = thread.data
  const targetIsDeleted = locallyDeleted.has(target.id)
  return (
    <>
      <header className="thread-header">
        <h1>Conversación</h1>
      </header>
      {(thread.isError || thread.data.partialError || (thread.data.missingAncestorIds?.length ?? 0) > 0) && (
        <section className="feed-state" role="status">
          <p>No se pudo cargar esta publicación todavía</p>
          <button
            className="feed-retry-button"
            disabled={thread.isFetching}
            onClick={() => void thread.refetch()}
            type="button"
          >
            Reintentar
          </button>
          <Link
            className="feed-retry-button"
            state={{
              ...navigationContext,
              seedEvent: thread.data.target,
            }}
            to={`/nota/${id}`}
          >
            Abrir hilo igualmente
          </Link>
        </section>
      )}
      {ancestors.filter((event) => moderatedIds.has(event.id)).map((event) => (
        <Post key={event.id} {...postProps(event)} />
      ))}
      {targetIsDeleted ? (
        <p className="deleted-note">Esta nota se ocultó localmente tras solicitar su eliminación.</p>
      ) : (
        <div className="thread-target">
          <Post key={target.id} {...postProps(target)} />
        </div>
      )}
      <div className="thread-replies-heading">
        <MessageCircle aria-hidden="true" size={17} />
        <h2>Respuestas</h2>
        <span>{replies.length}</span>
      </div>
      {replies.filter((event) => moderatedIds.has(event.id)).length === 0 ? (
        <p className="thread-empty">Todavía no hay respuestas en los servidores consultados.</p>
      ) : (
        <section aria-label="Respuestas de la conversación" className="thread-replies">
          <Virtuoso
            computeItemKey={(_, event) => event.id}
            data={replies.filter((event) => moderatedIds.has(event.id))}
            itemContent={(_, event) => <Post {...postProps(event)} />}
            rangeChanged={(range) => setVisibleRange(range)}
            useWindowScroll
          />
        </section>
      )}
    </>
  )
}
