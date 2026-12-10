import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert, LoaderCircle, Radio } from 'lucide-react'
import { npubEncode } from 'nostr-tools/nip19'
import { Virtuoso } from 'react-virtuoso'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { Event } from 'nostr-tools/pure'
import { FollowButton } from '../components/FollowButton'
import { Post } from '../components/Post'
import { SearchBox } from '../components/SearchBox'
import { useEngagements } from '../hooks/useEngagements'
import { useHashtagFeed } from '../hooks/useHashtagFeed'
import { useNip05Resolution } from '../hooks/useNip05Verification'
import { useNip50Search } from '../hooks/useNip50Search'
import { useProfiles } from '../hooks/useProfiles'
import { useReferencedEvents } from '../hooks/useReferencedEvents'
import { useTrends } from '../hooks/useTrends'
import {
  parseSearchProfiles,
  type SearchResultKind,
} from '../lib/nostr/search'
import { detectSearchInput } from '../lib/nostr/searchInput'
import { isRootPost } from '../lib/nostr/validation'
import {
  prependFeedEventsToQuery,
  removeFeedEventFromQuery,
} from '../lib/nostr/feedCache'
import { useAuthStore } from '../store/authStore'
import { useRelayStore } from '../store/relayStore'
import { usePrivacyPreferenceStore } from '../store/privacyPreferenceStore'

function SkeletonPost() {
  return (
    <div aria-hidden="true" className="post-skeleton">
      <span className="skeleton-avatar" />
      <span className="skeleton-lines"><span /><span /><span /></span>
    </div>
  )
}

function displayProfileText(
  profile: Record<string, unknown>,
  field: string,
): string {
  const value = profile[field]
  return typeof value === 'string' ? value.trim() : ''
}

export function Explore() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawQuery = searchParams.get('q') ?? ''
  const rawTag = searchParams.get('tag') ?? ''
  const detected = useMemo(
    () => rawQuery ? detectSearchInput(rawQuery) : null,
    [rawQuery],
  )
  const [searchError, setSearchError] = useState('')
  const [activeTab, setActiveTab] = useState<SearchResultKind>('posts')
  const nip05Enabled = usePrivacyPreferenceStore(
    (state) => state.verifyNip05Automatically,
  )
  const trendLanguage = usePrivacyPreferenceStore((state) => state.trendLanguage)
  const nip05 = useNip05Resolution(
    detected?.type === 'nip05' ? detected.identifier : '',
  )
  const search = useNip50Search(
    detected?.type === 'text' ? detected.query : '',
    activeTab,
  )
  const searchData = search.data
  const trends = useTrends()
  const tagFeed = useHashtagFeed(rawTag)
  const displayTag = rawTag.replace(/^#/, '').trim().toLowerCase()

  useEffect(() => {
    setActiveTab('posts')
  }, [rawQuery])

  useEffect(() => {
    if (!detected) return
    if (detected.type === 'profile') {
      navigate(`/perfil/${encodeURIComponent(detected.pubkey)}`, { replace: true })
    } else if (detected.type === 'event') {
      navigate(`/nota/${encodeURIComponent(detected.eventId)}`, { replace: true })
    } else if (detected.type === 'hashtag' && !rawTag) {
      setSearchParams({ tag: detected.tag }, { replace: true })
    } else if (detected.type === 'invalid') {
      setSearchError(detected.message)
      setSearchParams({}, { replace: true })
    }
  }, [detected, navigate, rawTag, setSearchParams])

  useEffect(() => {
    if (detected?.type !== 'nip05') return
    if (typeof nip05.data === 'string' && /^[0-9a-f]{64}$/i.test(nip05.data)) {
      navigate(`/perfil/${encodeURIComponent(nip05.data)}`, { replace: true })
    }
  }, [detected?.type, navigate, nip05.data])

  const submitSearch = useCallback((value: string) => {
    const intent = detectSearchInput(value)
    setSearchError('')
    if (intent.type === 'profile') {
      navigate(`/perfil/${encodeURIComponent(intent.pubkey)}`)
    } else if (intent.type === 'event') {
      navigate(`/nota/${encodeURIComponent(intent.eventId)}`)
    } else if (intent.type === 'hashtag') {
      setSearchParams({ tag: intent.tag })
    } else if (intent.type === 'nip05' || intent.type === 'text') {
      setSearchParams({ q: value })
    } else {
      setSearchError(intent.message)
    }
  }, [navigate, setSearchParams])

  const hasTextSearch = detected?.type === 'text' && detected.query.length > 0
  const searchPeople = useMemo(
    () => activeTab === 'people'
      ? parseSearchProfiles(search.data?.events ?? [])
      : [],
    [activeTab, search.data?.events],
  )

  return (
    <section className="explore-page" aria-labelledby="explore-title">
      <header className="feed-header explore-header">
        <div className="feed-title-row">
          <div>
            <h1 id="explore-title">Explorar</h1>
            <span className="sample-label">TENDENCIAS Y BÚSQUEDA EN NOSTR</span>
          </div>
        </div>
        <SearchBox
          onSearch={submitSearch}
          placeholder="Buscar publicaciones, personas o hashtags"
          value={detected?.type === 'invalid' ? '' : rawQuery}
        />
      </header>

      {searchError && <p className="search-page-error" role="alert">{searchError}</p>}

      {detected?.type === 'nip05' && (
        <section className="feed-state" aria-live="polite">
          {!nip05Enabled ? (
            <>
              <h2>Verificación NIP-05 desactivada</h2>
              <p>Actívala en Ajustes para resolver este identificador sin enviar consultas a dominios de terceros.</p>
            </>
          ) : nip05.isPending ? (
            <><LoaderCircle aria-hidden="true" size={20} /><h2>Verificando NIP-05…</h2></>
          ) : nip05.isError || nip05.data === null ? (
            <><CircleAlert aria-hidden="true" size={20} /><h2>No se pudo verificar ese NIP-05</h2><p>Comprueba el identificador e inténtalo de nuevo.</p></>
          ) : null}
        </section>
      )}

      {hasTextSearch && (
        <section aria-label="Resultados de búsqueda" className="search-results">
          <div className="search-results-tabs" role="tablist" aria-label="Tipo de resultados">
            <button
              aria-selected={activeTab === 'posts'}
              className={activeTab === 'posts' ? 'is-selected' : ''}
              onClick={() => setActiveTab('posts')}
              role="tab"
              type="button"
            >
              Publicaciones
            </button>
            <button
              aria-selected={activeTab === 'people'}
              className={activeTab === 'people' ? 'is-selected' : ''}
              onClick={() => setActiveTab('people')}
              role="tab"
              type="button"
            >
              Personas
            </button>
          </div>
          {!search.isDebouncing && (search.relayPlan?.usedRelays.length ?? 0) > 0 && (
            <div className="search-relay-info" role="note">
              <p>
                Relays usados:{' '}
                {search.relayPlan?.usedRelays.map((relay) => (
                  <code key={relay}>{relay}</code>
                ))}
              </p>
              <p>El texto de búsqueda se envía a estos relays para buscar coincidencias.</p>
              {search.relayPlan?.fallbackUsed && (
                <p>Ningún relay configurado anunció NIP-50; se usaron los relays de respaldo.</p>
              )}
              {(search.relayPlan?.unknownRelays.length ?? 0) > 0 && (
                <p>
                  No se pudo confirmar el soporte NIP-50 de:{' '}
                  {search.relayPlan?.unknownRelays.join(', ')}. Se consideran desconocidos,
                  no incompatibles.
                </p>
              )}
            </div>
          )}
          {(search.isDebouncing || search.isPending) && (
            <div className="feed-state" role="status">
              <LoaderCircle aria-hidden="true" size={20} />
              <p>{search.isDebouncing ? 'Esperando para buscar…' : 'Buscando en relays con NIP-50…'}</p>
            </div>
          )}
          {search.isError && !search.isDebouncing && (
            <section className="feed-state" role="alert">
              <CircleAlert aria-hidden="true" size={22} />
              <h2>No se pudo completar la búsqueda</h2>
              <p>{search.error instanceof Error ? search.error.message : 'Inténtalo de nuevo.'}</p>
              <button className="feed-retry-button" onClick={() => void search.refetch()} type="button">Reintentar</button>
            </section>
          )}
          {!search.isDebouncing && search.isSuccess && searchData && !searchData.supported && (
            <section className="feed-state">
              <h2>No hay relays de búsqueda disponibles</h2>
              <p>Revisa la lista de respaldo en la configuración de Cuak.</p>
            </section>
          )}
          {!search.isDebouncing && search.isSuccess && searchData?.supported && activeTab === 'posts' && searchData.events.length === 0 && (
            <section className="feed-state"><h2>No se encontraron publicaciones</h2><p>Prueba con otros términos.</p></section>
          )}
          {!search.isDebouncing && search.isSuccess && searchData?.supported && activeTab === 'posts' && searchData.events.length > 0 && (
            <SearchPostResults events={searchData.events} onRequireAuth={() => useAuthStore.setState({ readOnly: false })} />
          )}
          {!search.isDebouncing && search.isSuccess && searchData?.supported && activeTab === 'people' && searchPeople.length === 0 && (
            <section className="feed-state"><h2>No se encontraron personas</h2><p>Los relays pueden no tener perfiles que coincidan con ese nombre.</p></section>
          )}
          {!search.isDebouncing && search.isSuccess && searchData?.supported && activeTab === 'people' && searchPeople.length > 0 && (
            <ul className="search-people-list">
              {searchPeople.map((person) => {
                const name =
                  displayProfileText(person.metadata, 'display_name') ||
                  displayProfileText(person.metadata, 'name') ||
                  `${npubEncode(person.pubkey).slice(0, 12)}…`
                const handle = displayProfileText(person.metadata, 'name')
                return (
                  <li className="search-person-row" key={person.pubkey}>
                    <Link aria-hidden="true" className="connection-avatar" tabIndex={-1} to={`/perfil/${person.pubkey}`}>
                      {name.slice(0, 1).toUpperCase()}
                    </Link>
                    <div className="connection-details">
                      <Link className="connection-name" to={`/perfil/${person.pubkey}`}>{name}</Link>
                      <span>{handle ? `@${handle.replace(/^@/, '')}` : `${npubEncode(person.pubkey).slice(0, 12)}…`}</span>
                    </div>
                    <FollowButton
                      onRequireAuth={() => useAuthStore.setState({ readOnly: false })}
                      pubkey={person.pubkey}
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {rawTag && (
        <HashtagResults tag={displayTag} feed={tagFeed} />
      )}

      {!rawTag && !hasTextSearch && detected?.type !== 'nip05' && (
        <section aria-labelledby="explore-trends-title" className="explore-trends">
          <h2 id="explore-trends-title">Tendencias · últimas 24 horas</h2>
          <p>
            Se calculan aquí a partir de hasta 500 notas.{' '}
            {trendLanguage === 'spanish'
              ? 'Solo se cuentan notas que parecen estar en español mediante una heurística local.'
              : 'Se incluyen todos los idiomas.'}{' '}
            Solo aparecen hashtags usados por tres o más autores distintos.
            {' El contenido ilegible se filtra según tu ajuste de Moderación.'}
          </p>
          {trends.isPending && (
            <div aria-label="Calculando tendencias" className="post-list">
              {Array.from({ length: 4 }, (_, index) => <SkeletonPost key={index} />)}
            </div>
          )}
          {trends.isError && (
            <section className="feed-state" role="alert">
              <CircleAlert aria-hidden="true" size={22} />
              <h2>No se pudieron calcular las tendencias</h2>
              <button className="feed-retry-button" onClick={() => void trends.refetch()} type="button">Reintentar</button>
            </section>
          )}
          {trends.isSuccess && trends.data.length === 0 && (
            <section className="feed-state"><h2>No hay tendencias por ahora</h2><p>Se necesitan al menos tres autores distintos por hashtag.</p></section>
          )}
          {trends.isSuccess && trends.data.length > 0 && (
            <ol className="explore-trend-list">
              {trends.data.map((trend, index) => (
                <li key={trend.tag}>
                  <Link to={`/explorar?tag=${encodeURIComponent(trend.tag)}`}>
                    <span className="explore-trend-rank">{index + 1}</span>
                    <span className="explore-trend-copy">
                      <strong>#{trend.tag}</strong>
                      <span>{trend.postCount} publicaciones · {trend.authorCount} autores</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </section>
  )
}

function SearchPostResults({
  events,
  onRequireAuth,
}: {
  events: Event[]
  onRequireAuth: () => void
}) {
  const [visibleRange, setVisibleRange] = useState({ startIndex: 0, endIndex: 8 })
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set())
  const pageEvents = events.slice(0, 30).filter((event) => !hiddenIds.has(event.id))
  const visibleEvents = pageEvents.slice(visibleRange.startIndex, visibleRange.endIndex + 1)
  const profilesQuery = useProfiles(visibleEvents.map((event) => event.pubkey))
  const engagements = useEngagements(visibleEvents.map((event) => event.id))
  const references = visibleEvents.flatMap((event) =>
    event.tags
      .filter((tag) => tag[0] === 'q' && tag[1])
      .map((tag) => ({ id: tag[1], pubkey: tag[3] })),
  )
  const referencedQuery = useReferencedEvents(references)
  const referencedEvents = Object.fromEntries(
    (referencedQuery.data ?? []).map((event) => [event.id, event]),
  )
  return (
    <section aria-label="Publicaciones encontradas" className="virtual-post-list">
      <Virtuoso
        computeItemKey={(_, event) => event.id}
        data={pageEvents}
        itemContent={(_, event) => (
          <Post
            engagements={engagements.engagements[event.id]}
            event={event}
            onDeleteOptimistic={(deleted) =>
              setHiddenIds((current) => new Set(current).add(deleted.id))
            }
            onDeleteRollback={(deleted) =>
              setHiddenIds((current) => {
                const next = new Set(current)
                next.delete(deleted.id)
                return next
              })
            }
            onRequireAuth={onRequireAuth}
            profile={profilesQuery.data?.[event.pubkey]}
            profilePresence={profilesQuery.profilePresenceByPubkey[event.pubkey] ?? 'unknown'}
            profiles={profilesQuery.data ?? {}}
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
    </section>
  )
}

function HashtagResults({
  tag,
  feed,
}: {
  tag: string
  feed: ReturnType<typeof useHashtagFeed>
}) {
  const queryClient = useQueryClient()
  const relays = useRelayStore((state) => state.readRelays)
  const [visibleRange, setVisibleRange] = useState({ startIndex: 0, endIndex: 8 })
  const listEnd = useRef<HTMLDivElement>(null)
  const pageFetchLocked = useRef(false)
  const lastRequestedPageCount = useRef<number | null>(null)
  const sentinelArmed = useRef(true)
  const pageCount = feed.data?.pages.length ?? 0
  const visibleEvents = feed.events.slice(visibleRange.startIndex, visibleRange.endIndex + 1)
  const profiles = useProfiles(visibleEvents.map((event) => event.pubkey))
  const engagements = useEngagements(visibleEvents.map((event) => event.id))
  const references = visibleEvents.flatMap((event) =>
    event.tags
      .filter((entry) => entry[0] === 'q' && entry[1])
      .map((entry) => ({ id: entry[1], pubkey: entry[3] })),
  )
  const referenced = useReferencedEvents(references)
  const referencedEvents = Object.fromEntries(
    (referenced.data ?? []).map((event) => [event.id, event]),
  )
  const requireAuth = useCallback(() => useAuthStore.setState({ readOnly: false }), [])
  const queryKey = useMemo(() => ['hashtag-feed', relays, tag] as const, [relays, tag])

  const hideDeletedPost = useCallback((event: Event) => {
    removeFeedEventFromQuery(queryClient, queryKey, event.id)
  }, [queryClient, queryKey])

  const requestNextPage = useCallback((force = false) => {
    if (
      !feed.hasNextPage ||
      feed.isFetchingNextPage ||
      pageFetchLocked.current ||
      (!force && lastRequestedPageCount.current === pageCount)
    ) {
      return
    }
    pageFetchLocked.current = true
    lastRequestedPageCount.current = pageCount
    void feed.fetchNextPage().finally(() => {
      pageFetchLocked.current = false
    })
  }, [feed.fetchNextPage, feed.hasNextPage, feed.isFetchingNextPage, pageCount])

  useEffect(() => {
    lastRequestedPageCount.current = null
    sentinelArmed.current = true
  }, [relays.join('|'), tag])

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
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [requestNextPage])

  const restoreDeletedPost = useCallback((event: Event) => {
    if (event.kind !== 1 || !isRootPost(event) || !event.tags.some(
      (entry) => entry[0] === 't' && entry[1]?.replace(/^#/, '').trim().toLowerCase() === tag,
    )) return
    prependFeedEventsToQuery(queryClient, queryKey, [event], 200)
  }, [queryClient, queryKey, tag])

  return (
    <>
      <header className="feed-header hashtag-header">
        <h2>#{tag}</h2>
        <span className="sample-label">PUBLICACIONES RECIENTES</span>
      </header>
      {feed.liveEvents.length > 0 && (
        <button className="new-posts-banner" onClick={feed.loadNewEvents} type="button">
          Ver {feed.liveEvents.length} publicaciones nuevas
        </button>
      )}
      {feed.liveError && <p className="feed-inline-status" role="status"><Radio aria-hidden="true" size={15} />{feed.liveError}</p>}
      {feed.isPending && <div aria-label="Cargando publicaciones" className="post-list">{Array.from({ length: 4 }, (_, index) => <SkeletonPost key={index} />)}</div>}
      {feed.isError && (
        <section className="feed-state" role="alert">
          <CircleAlert aria-hidden="true" size={22} />
          <h2>No se pudo cargar el hashtag</h2>
          <p>{feed.error instanceof Error ? feed.error.message : 'Comprueba los relays e inténtalo de nuevo.'}</p>
          <button className="feed-retry-button" onClick={() => void feed.refetch()} type="button">Reintentar</button>
        </section>
      )}
      {feed.isSuccess && feed.events.length === 0 && (
        <section className="feed-state"><h2>No hay publicaciones para #{tag}</h2><p>Prueba otra tendencia o vuelve más tarde.</p></section>
      )}
      {feed.events.length > 0 && (
        <section aria-label={`Publicaciones con el hashtag ${tag}`} className="virtual-post-list">
          <Virtuoso
            computeItemKey={(_, event) => event.id}
            data={feed.events}
            itemContent={(_, event) => (
              <Post
                engagements={engagements.engagements[event.id]}
                event={event}
                onDeleteOptimistic={hideDeletedPost}
                onDeleteRollback={restoreDeletedPost}
                onRequireAuth={requireAuth}
                profile={profiles.data?.[event.pubkey]}
                profilePresence={profiles.profilePresenceByPubkey[event.pubkey] ?? 'unknown'}
                profiles={profiles.data ?? {}}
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
          {feed.isFetchNextPageError && (
            <div className="feed-pagination-error" role="alert">
              <span>No se pudo cargar la siguiente página.</span>
              <button onClick={() => requestNextPage(true)} type="button">Reintentar</button>
            </div>
          )}
          {feed.isFetchingNextPage && (
            <div aria-label="Cargando más publicaciones" className="pagination-loading">
              <LoaderCircle aria-hidden="true" size={18} />Cargando más publicaciones…
            </div>
          )}
          <div aria-hidden="true" className="feed-end-sentinel" ref={listEnd} />
        </section>
      )}
      {feed.events.length > 0 && !feed.hasNextPage && <p className="feed-end-message">Ya estás al día.</p>}
    </>
  )
}
