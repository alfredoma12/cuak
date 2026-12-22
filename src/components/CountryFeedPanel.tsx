import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert, LoaderCircle } from 'lucide-react'
import { Virtuoso } from 'react-virtuoso'
import type { Event } from 'nostr-tools/pure'
import { useCountryHashtagFeed } from '../hooks/useCountryHashtagFeed'
import { useProfiles } from '../hooks/useProfiles'
import { useEngagements } from '../hooks/useEngagements'
import { useReferencedEvents } from '../hooks/useReferencedEvents'
import { useNostrPublish } from '../hooks/useNostrPublish'
import { useAuthStore } from '../store/authStore'
import { useCountryPreferenceStore } from '../store/countryPreferenceStore'
import { Post } from './Post'
import { useRegisterPageRefresh } from '../hooks/usePageRefresh'

export function CountryHashtagFollowButton({ hashtag }: { hashtag: string }) {
  const session = useAuthStore((state) => state.session)
  const followed = useCountryPreferenceStore((state) => state.followedHashtags)
  const toggle = useCountryPreferenceStore((state) => state.toggleFollowedHashtag)
  const { publish } = useNostrPublish()
  const [status, setStatus] = useState('')
  const tag = hashtag.replace(/^#/, '').toLowerCase()
  const isFollowing = followed.includes(tag)

  const onToggle = async () => {
    const next = isFollowing
      ? followed.filter((item) => item !== tag)
      : [...followed, tag]
    toggle(tag)
    setStatus('')
    if (!session || !window.confirm('¿También quieres compartir esta lista de hashtags en tu cuenta? Será pública.')) {
      return
    }
    try {
      await publish({
        kind: 10015,
        created_at: Math.floor(Date.now() / 1000),
        content: '',
        tags: next.map((item) => ['t', item]),
      })
      setStatus('Lista de intereses publicada.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo publicar la lista.')
    }
  }

  return (
    <span className="country-follow-action">
      <button
        aria-label={`${isFollowing ? 'Dejar de seguir' : 'Seguir'} hashtag ${tag}`}
        className={`country-follow-button${isFollowing ? ' is-following' : ''}`}
        onClick={() => void onToggle()}
        type="button"
      >
        {isFollowing ? 'Siguiendo' : 'Seguir hashtag'} #{tag}
      </button>
      {status && <span className="country-follow-status" role="status">{status}</span>}
    </span>
  )
}

export function CountryFeedPanel({
  tags,
  title,
  followHashtag,
  refreshKey,
  showLatinAmericaHint = false,
  onBrowseWorld,
}: {
  tags: string[]
  title: string
  followHashtag?: string
  refreshKey?: string
  showLatinAmericaHint?: boolean
  onBrowseWorld?: () => void
}) {
  const feed = useCountryHashtagFeed(tags, true)
  const refresh = useCallback(async () => feed.refreshFirstPage(), [feed.refreshFirstPage])
  useRegisterPageRefresh(refreshKey ?? null, refresh)
  const endRef = useRef<HTMLDivElement>(null)
  const fetchLock = useRef(false)
  const sentinelArmed = useRef(true)
  const [visibleRange, setVisibleRange] = useState({ startIndex: 0, endIndex: 8 })
  const visibleEvents = feed.events.slice(visibleRange.startIndex, visibleRange.endIndex + 1)
  const profiles = useProfiles(visibleEvents.map((event) => event.pubkey))
  const engagements = useEngagements(visibleEvents.map((event) => event.id))
  const references = useMemo(() => visibleEvents.flatMap((event) =>
    event.tags.filter((tag) => tag[0] === 'q' && tag[1])
      .map((tag) => ({ id: tag[1], pubkey: tag[3] })),
  ), [visibleEvents])
  const referenced = useReferencedEvents(references)
  const referencedEvents = useMemo(
    () => Object.fromEntries((referenced.data ?? []).map((event) => [event.id, event])),
    [referenced.data],
  )
  const loadNext = useCallback((force = false) => {
    if (
      !feed.hasNextPage ||
      feed.isFetchingNextPage ||
      fetchLock.current ||
      (!force && !sentinelArmed.current)
    ) return
    sentinelArmed.current = false
    fetchLock.current = true
    void feed.fetchNextPage().finally(() => { fetchLock.current = false })
  }, [feed.fetchNextPage, feed.hasNextPage, feed.isFetchingNextPage])

  useEffect(() => {
    const target = endRef.current
    if (!target) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) {
        sentinelArmed.current = true
        return
      }
      loadNext()
    }, { rootMargin: '100px' })
    observer.observe(target)
    return () => observer.disconnect()
  }, [loadNext])

  return (
    <section className="country-feed-panel" aria-label={title}>
      <header className="country-feed-heading">
        <div>
          <h2>{title}</h2>
          <p>Aproximado: solo incluye notas que usan el hashtag del país.</p>
        </div>
        {followHashtag && <CountryHashtagFollowButton hashtag={followHashtag} />}
      </header>
      {feed.liveEvents.length > 0 && (
        <button className="new-posts-banner" onClick={feed.loadNewEvents} type="button">
          Ver {feed.liveEvents.length} publicaciones nuevas
        </button>
      )}
      {feed.liveError && <p className="feed-inline-status" role="status">{feed.liveError}</p>}
      {feed.isPending && (
        <div aria-label="Cargando notas de países" className="post-list">
          {Array.from({ length: 4 }, (_, index) => (
            <div aria-hidden="true" className="post-skeleton" key={index}>
              <span className="skeleton-avatar" /><span className="skeleton-lines"><span /><span /></span>
            </div>
          ))}
        </div>
      )}
      {feed.isError && (
        <section className="feed-state" role="alert">
          <CircleAlert aria-hidden="true" size={22} />
          <h2>No se pudo cargar este feed</h2>
          <button className="feed-retry-button" onClick={() => void feed.refreshFirstPage()} type="button">Reintentar</button>
        </section>
      )}
      {feed.isSuccess && feed.events.length === 0 && (
        <section className="feed-state">
          <h2>No hay notas con estos hashtags</h2>
          {feed.hasNextPage && (
            <button
              className="feed-retry-button"
              disabled={feed.isFetchingNextPage}
              onClick={() => loadNext(true)}
              type="button"
            >
              Cargar más publicaciones
            </button>
          )}
        </section>
      )}
      {feed.events.length === 0 && feed.isFetchingNextPage && (
        <div aria-label="Cargando más publicaciones" className="pagination-loading">
          <LoaderCircle aria-hidden="true" size={18} />Cargando más publicaciones…
        </div>
      )}
      {feed.events.length > 0 && (
        <section className="virtual-post-list">
          <Virtuoso
            computeItemKey={(_, event) => event.id}
            data={feed.events}
            itemContent={(_, event: Event) => (
              <Post
                engagements={engagements.engagements[event.id]}
                event={event}
                onRequireAuth={() => useAuthStore.setState({ readOnly: false })}
                profile={profiles.data?.[event.pubkey]}
                profilePresence={profiles.profilePresenceByPubkey[event.pubkey] ?? 'unknown'}
                profiles={profiles.data ?? {}}
                referencedEvents={referencedEvents}
              />
            )}
            overscan={200}
            rangeChanged={(range) => {
              setVisibleRange((current) =>
                current.startIndex === range.startIndex && current.endIndex === range.endIndex
                  ? current
                  : range,
              )
            }}
            useWindowScroll
          />
          {feed.isFetchingNextPage && (
            <div aria-label="Cargando más publicaciones" className="pagination-loading">
              <LoaderCircle aria-hidden="true" size={18} />Cargando más publicaciones…
            </div>
          )}
          {feed.isFetchNextPageError && (
            <div className="feed-pagination-error" role="alert">
              <span>No se pudo cargar la siguiente página.</span>
              <button onClick={() => loadNext(true)} type="button">Reintentar</button>
            </div>
          )}
          <div aria-hidden="true" className="feed-end-sentinel" ref={endRef} />
        </section>
      )}
      {feed.isSuccess && showLatinAmericaHint && feed.events.length < 10 && onBrowseWorld && (
        <p className="country-feed-note">
          Latinoamérica se llena con los hashtags de país. Mira también{' '}
          <Link onClick={onBrowseWorld} to="/">Mundo</Link>.
        </p>
      )}
    </section>
  )
}
