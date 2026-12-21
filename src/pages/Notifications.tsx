import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CircleAlert, LoaderCircle, Radio } from 'lucide-react'
import { Virtuoso } from 'react-virtuoso'
import { Link } from 'react-router-dom'
import type { Event } from 'nostr-tools/pure'
import { FollowButton } from '../components/FollowButton'
import { Post } from '../components/Post'
import { useEngagements } from '../hooks/useEngagements'
import { useProfiles } from '../hooks/useProfiles'
import { useReferencedEvents } from '../hooks/useReferencedEvents'
import { useContacts } from '../hooks/useContacts'
import type { NotificationsFeed } from '../hooks/useNotifications'
import { getEmbeddedRepost } from '../lib/nostr/events'
import { groupNotifications, type NotificationEntry } from '../lib/nostr/notifications'
import { useAuthStore } from '../store/authStore'
import { getProfileDisplayName, getProfilePicture } from '../lib/display/profileText'
import { Avatar } from '../components/Avatar'
import { useRegisterPageRefresh } from '../hooks/usePageRefresh'
import { useFilteredPageFill } from '../hooks/useFilteredPageFill'

function actorPubkeys(entry: NotificationEntry): string[] {
  if (entry.type === 'activity') return entry.events.map((event) => event.pubkey)
  if (entry.type === 'follow') return [entry.event.pubkey]
  return [entry.event.pubkey]
}

function activityCopy(entry: Extract<NotificationEntry, { type: 'activity' }>, profiles: Record<string, Record<string, unknown>>) {
  const firstEvent = entry.events[0]
  const first = firstEvent
    ? getProfileDisplayName(profiles[firstEvent.pubkey], firstEvent.pubkey)
    : 'Una cuenta'
  const others = Math.max(0, entry.events.length - 1)
  const actorText = others > 0 ? `${first} y ${others} más` : first
  const action = entry.kind === 'like'
    ? `${others > 0 ? 'le dieron' : 'le dio'} Me gusta`
    : `${others > 0 ? 'repostearon' : 'reposteó'}`
  return (
    <>
      <span className="profile-name-truncate">{actorText}</span> {action}
    </>
  )
}

export function NotificationsPage({
  notifications,
  onLogin,
}: {
  notifications: NotificationsFeed
  onLogin: () => void
}) {
  const pubkey = useAuthStore((state) => state.session?.pubkey)
  const contacts = useContacts(pubkey)
  const [filter, setFilter] = useState<'all' | 'following'>('all')
  const [visibleRange, setVisibleRange] = useState({ startIndex: 0, endIndex: 8 })
  const listEnd = useRef<HTMLDivElement>(null)
  const pageFetchLocked = useRef(false)
  const lastRequestedPageCount = useRef<number | null>(null)
  const sentinelArmed = useRef(true)
  const pageCount = notifications.data?.pages.length ?? 0
  useEffect(() => {
    if (pubkey) notifications.markRead()
  }, [notifications.markRead, pubkey])
  const followedPubkeys = useMemo(
    () => new Set((contacts.data?.pubkeys ?? []).map((key) => key.toLowerCase())),
    [contacts.data?.pubkeys],
  )
  const notificationEvents = useMemo(
    () => filter === 'following'
      ? notifications.events.filter((event) => followedPubkeys.has(event.pubkey.toLowerCase()))
      : notifications.events,
    [filter, followedPubkeys, notifications.events],
  )
  const entries = useMemo(
    () => groupNotifications(notificationEvents),
    [notificationEvents],
  )
  const requestFilteredPage = useFilteredPageFill({
    visibleCount: entries.length,
    pageCount,
    hasNextPage: notifications.hasNextPage,
    isFetchingNextPage: notifications.isFetchingNextPage,
    fetchNextPage: notifications.fetchNextPage,
    resetKey: `${pubkey ?? ''}|${filter}`,
  })
  const visibleEntries = entries.slice(visibleRange.startIndex, visibleRange.endIndex + 1)
  const visiblePubkeys = [...new Set(visibleEntries.flatMap(actorPubkeys))]
  const profilesQuery = useProfiles(visiblePubkeys)
  const references = visibleEntries.flatMap((entry) => {
    if (entry.type === 'activity') {
      const author = entry.events[0]?.tags.find((tag) => tag[0] === 'p')?.[1]
      return [{ id: entry.targetId, pubkey: author }]
    }
    if (entry.type === 'post') {
      return entry.event.tags
        .filter((tag) => tag[0] === 'q' && tag[1])
        .map((tag) => ({ id: tag[1], pubkey: tag[3] }))
    }
    return []
  })
  const referencedQuery = useReferencedEvents(references)
  const referencedEvents = Object.fromEntries(
    (referencedQuery.data ?? []).map((event) => [event.id, event]),
  )
  const notesToCount = visibleEntries.flatMap((entry) => {
    if (entry.type === 'post') return [entry.event]
    if (entry.type === 'activity') {
      const target = referencedEvents[entry.targetId] ??
        entry.events.map(getEmbeddedRepost).find((event) => event !== null)
      return target ? [target] : []
    }
    return []
  })
  const engagements = useEngagements(notesToCount.map((event) => event.id))
  const profiles = profilesQuery.data ?? {}
  const requireAuth = useCallback(() => useAuthStore.setState({ readOnly: false }), [])
  const refreshNotifications = useCallback(async () => {
    if (!pubkey) return
    await notifications.refreshFirstPage()
  }, [notifications.refreshFirstPage, pubkey])
  useRegisterPageRefresh(pubkey ? 'notifications' : null, refreshNotifications)

  const requestNextPage = useCallback((force = false) => {
    if (
      !notifications.hasNextPage ||
      notifications.isFetchingNextPage ||
      pageFetchLocked.current ||
      (!force && lastRequestedPageCount.current === pageCount)
    ) {
      return
    }
    pageFetchLocked.current = true
    lastRequestedPageCount.current = pageCount
    void requestFilteredPage().finally(() => {
      pageFetchLocked.current = false
    })
  }, [
    notifications.hasNextPage,
    notifications.isFetchingNextPage,
    pageCount,
    requestFilteredPage,
  ])

  useEffect(() => {
    lastRequestedPageCount.current = null
    sentinelArmed.current = true
  }, [pubkey])

  useEffect(() => {
    const target = listEnd.current
    if (!target) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) {
        sentinelArmed.current = true
        return
      }
      if (!sentinelArmed.current) return
      sentinelArmed.current = false
      requestNextPage()
    }, { rootMargin: '0px' })
    observer.observe(target)
    return () => observer.disconnect()
  }, [requestNextPage])

  if (!pubkey) {
    return (
      <section className="feed-state" aria-labelledby="notifications-login-title">
        <h1 id="notifications-login-title">Notificaciones</h1>
        <p>Inicia sesión para ver menciones, respuestas, reacciones y nuevos seguidores.</p>
        <button className="feed-retry-button" onClick={onLogin} type="button">Iniciar sesión</button>
      </section>
    )
  }

  return (
    <section aria-labelledby="notifications-title" className="notifications-page">
      <header className="feed-header">
        <h1 id="notifications-title">Notificaciones</h1>
      </header>
      <div aria-label="Filtrar notificaciones" className="notification-filter">
        <button
          aria-pressed={filter === 'all'}
          className={filter === 'all' ? 'is-selected' : ''}
          onClick={() => setFilter('all')}
          type="button"
        >
          Todas
        </button>
        <button
          aria-pressed={filter === 'following'}
          className={filter === 'following' ? 'is-selected' : ''}
          onClick={() => setFilter('following')}
          type="button"
        >
          Solo de cuentas que sigo
        </button>
      </div>
      {notifications.liveEvents.length > 0 && (
        <button
          className="new-posts-banner"
          onClick={notifications.loadNewEvents}
          type="button"
        >
          Ver {notifications.liveEvents.length} notificaciones nuevas
        </button>
      )}
      {notifications.liveError && (
        <p className="feed-inline-status" role="status">
          <Radio aria-hidden="true" size={15} />{notifications.liveError}
        </p>
      )}
      {notifications.isPending && (
        <div aria-label="Cargando notificaciones" className="post-list">
          {Array.from({ length: 4 }, (_, index) => (
            <div aria-hidden="true" className="post-skeleton" key={index}>
              <span className="skeleton-avatar" />
              <span className="skeleton-lines"><span /><span /></span>
            </div>
          ))}
        </div>
      )}
      {notifications.isError && notifications.events.length === 0 && (
        <section className="feed-state" role="alert">
          <CircleAlert aria-hidden="true" size={22} />
          <h2>No se pudieron cargar las notificaciones</h2>
          <p>Comprueba tu conexión y vuelve a intentarlo.</p>
          <button className="feed-retry-button" onClick={() => void notifications.refetch()} type="button">Reintentar</button>
        </section>
      )}
      {filter === 'following' && contacts.isPending && !contacts.data && (
        <section className="feed-state" role="status">
          <LoaderCircle aria-hidden="true" size={20} />
          <p>Consultando las cuentas que sigues…</p>
        </section>
      )}
      {filter === 'following' && contacts.isError && !contacts.data && (
        <section className="feed-state" role="alert">
          <CircleAlert aria-hidden="true" size={22} />
          <h2>No se pudo consultar tu lista de seguidos</h2>
          <button className="feed-retry-button" onClick={() => void contacts.refetch()} type="button">Reintentar</button>
        </section>
      )}
      {notifications.isSuccess &&
        entries.length === 0 &&
        (filter === 'all' || Boolean(contacts.data)) && (
        <section className="feed-state">
          <h2>{filter === 'following' ? 'No hay notificaciones de las cuentas que sigues' : 'Aún no tienes notificaciones'}</h2>
          <p>Las menciones, respuestas, reacciones, reposts y avisos de contactos aparecerán aquí.</p>
          {notifications.hasNextPage && (
            <button
              className="feed-retry-button"
              disabled={notifications.isFetchingNextPage}
              onClick={() => requestNextPage(true)}
              type="button"
            >
              Cargar más notificaciones
            </button>
          )}
        </section>
      )}
      {entries.length === 0 && notifications.isFetchingNextPage && (
        <div aria-label="Cargando más notificaciones" className="pagination-loading">
          <LoaderCircle aria-hidden="true" size={18} />Cargando más notificaciones…
        </div>
      )}
      {entries.length > 0 && (
        <section aria-label="Actividad reciente" className="virtual-post-list">
          <Virtuoso
            computeItemKey={(_, entry) => entry.id}
            data={entries}
            itemContent={(_, entry) => (
              <NotificationRow
                entry={entry}
                engagements={engagements.engagements}
                onRequireAuth={requireAuth}
                profiles={profiles}
                profilePresenceByPubkey={profilesQuery.profilePresenceByPubkey}
                referencedEvents={referencedEvents}
              />
            )}
            overscan={200}
            rangeChanged={(range) => {
              setVisibleRange((current) =>
                current.startIndex === range.startIndex &&
                current.endIndex === range.endIndex
                  ? current
                  : range,
              )
            }}
            useWindowScroll
          />
          {notifications.isFetchNextPageError && (
            <div className="feed-pagination-error" role="alert">
              <span>No se pudo cargar la siguiente página.</span>
              <button onClick={() => requestNextPage(true)} type="button">Reintentar</button>
            </div>
          )}
          {notifications.isFetchingNextPage && (
            <div aria-label="Cargando más notificaciones" className="pagination-loading">
              <LoaderCircle aria-hidden="true" size={18} />Cargando más notificaciones…
            </div>
          )}
          <div aria-hidden="true" className="feed-end-sentinel" ref={listEnd} />
        </section>
      )}
    </section>
  )
}

export function NotificationRow({
  entry,
  profiles,
  referencedEvents,
  engagements,
  onRequireAuth,
  profilePresenceByPubkey,
}: {
  entry: NotificationEntry
  profiles: Record<string, Record<string, unknown>>
  referencedEvents: Record<string, Event>
  engagements: ReturnType<typeof useEngagements>['engagements']
  onRequireAuth: () => void
  profilePresenceByPubkey: ReturnType<typeof useProfiles>['profilePresenceByPubkey']
}) {
  if (entry.type === 'follow') {
    const actor = entry.event.pubkey
    return (
      <article className="notification-row">
        <Avatar
          className="connection-avatar"
          name={getProfileDisplayName(profiles[actor], actor)}
          picture={getProfilePicture(profiles[actor])}
        />
        <div className="notification-copy">
          <p><Link className="profile-name-truncate" to={`/perfil/${actor}`}>{getProfileDisplayName(profiles[actor], actor)}</Link> actualizó su lista de contactos incluyéndote</p>
          <span>{new Date(entry.createdAt * 1000).toLocaleDateString('es')}</span>
        </div>
        <FollowButton onRequireAuth={onRequireAuth} pubkey={actor} />
      </article>
    )
  }

  if (entry.type === 'activity') {
    const firstEvent = entry.events[0]
    const target =
      referencedEvents[entry.targetId] ??
      entry.events.map(getEmbeddedRepost).find((event) => event !== null) ??
      undefined
    return (
      <article className="notification-row notification-activity">
        <div aria-hidden="true" className={`notification-activity-icon is-${entry.kind}`}>
          {entry.kind === 'like' ? '♥' : '↻'}
        </div>
        <div className="notification-copy">
          <p>{activityCopy(entry, profiles)}</p>
          {target && (
            <Post
              depth={1}
              engagements={engagements[target.id]}
              event={target}
              onRequireAuth={onRequireAuth}
              profile={profiles[target.pubkey]}
              profilePresence={profilePresenceByPubkey[target.pubkey] ?? 'unknown'}
              profiles={profiles}
              referencedEvents={referencedEvents}
              moderationSurface="notification"
              threadNotificationPubkey={firstEvent?.pubkey}
              threadNotificationCreatedAt={entry.createdAt * 1000}
            />
          )}
          <Link
            className="notification-target-link"
            state={{
              seedEvent: target,
              authorPubkey: target?.pubkey ?? entry.events[0]?.tags.find((tag) => tag[0] === 'p')?.[1],
              notificationPubkey: firstEvent?.pubkey,
              fromNotification: true,
              notificationCreatedAt: entry.createdAt * 1000,
            }}
            to={`/nota/${entry.targetId}`}
          >
            Ver la publicación
          </Link>
          <span>{firstEvent ? new Date(entry.createdAt * 1000).toLocaleDateString('es') : ''}</span>
        </div>
      </article>
    )
  }

  const actor = entry.event.pubkey
  const activityLabel =
    entry.activity === 'quote'
      ? 'citó una publicación tuya'
      : entry.activity === 'reply'
        ? 'respondió a una publicación tuya'
        : 'te mencionó'
  return (
    <article className="notification-row notification-post">
      <Avatar
        className="connection-avatar"
        name={getProfileDisplayName(profiles[actor], actor)}
        picture={getProfilePicture(profiles[actor])}
      />
      <div className="notification-copy">
        <p><Link className="profile-name-truncate" to={`/perfil/${actor}`}>{getProfileDisplayName(profiles[actor], actor)}</Link> {activityLabel}</p>
        <Post
          engagements={engagements[entry.event.id]}
          event={entry.event}
          onRequireAuth={onRequireAuth}
          profile={profiles[actor]}
          profilePresence={profilePresenceByPubkey[actor] ?? 'unknown'}
          profiles={profiles}
          referencedEvents={referencedEvents}
          moderationSurface="notification"
          threadNotificationPubkey={actor}
          threadNotificationCreatedAt={entry.createdAt * 1000}
        />
        <Link
          className="notification-target-link"
          state={{
            seedEvent: entry.event,
            notificationPubkey: actor,
            fromNotification: true,
            notificationCreatedAt: entry.createdAt * 1000,
          }}
          to={`/nota/${entry.event.id}`}
        >
          Abrir publicación
        </Link>
      </div>
    </article>
  )
}
