import { useCallback, useMemo, useRef, useEffect, useState } from 'react'
import { parse as parseNip27 } from 'nostr-tools/nip27'
import { npubEncode } from 'nostr-tools/nip19'
import { getProfileDisplayName } from '../lib/display/profileText'
import { Virtuoso } from 'react-virtuoso'
import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert, LoaderCircle, Radio } from 'lucide-react'
import { FEED_PAGE_SIZE, MAX_LIVE_EVENTS } from '../config/relays'
import { PostComposer } from '../components/PostComposer'
import { Post } from '../components/Post'
import { useFeed } from '../hooks/useFeed'
import { useProfiles } from '../hooks/useProfiles'
import { useEngagements } from '../hooks/useEngagements'
import { useReferencedEvents } from '../hooks/useReferencedEvents'
import { getEmbeddedRepost } from '../lib/nostr/events'
import { prependFeedEvents, removeFeedEvent } from '../lib/nostr/feedCache'
import type { Event } from 'nostr-tools/pure'
import { isRootPost } from '../lib/nostr/validation'
import { useRelayStore } from '../store/relayStore'
import { useAuthStore } from '../store/authStore'
import { useMentionStore } from '../store/mentionStore'
import { useContacts } from '../hooks/useContacts'
import { useHomeFeedStore } from '../store/homeFeedStore'
import { useComposerStore } from '../store/composerStore'
import { HomeInstallAccess } from '../components/HomeInstallAccess'
import { CountryFeedPanel } from '../components/CountryFeedPanel'
import { COUNTRY_HASHTAGS } from '../lib/nostr/countryTags'
import { useCountryPreferenceStore } from '../store/countryPreferenceStore'
import { useCountryHashtagFeed } from '../hooks/useCountryHashtagFeed'
import { useRegisterPageRefresh } from '../hooks/usePageRefresh'
import { usePageRefreshStore } from '../store/pageRefreshStore'

function SkeletonPost() {
  return (
    <div aria-hidden="true" className="post-skeleton">
      <span className="skeleton-avatar" />
      <span className="skeleton-lines">
        <span />
        <span />
        <span />
      </span>
    </div>
  )
}

export function Home() {
  const [composerFocused, setComposerFocused] = useState(false)
  const composerIntent = useComposerStore((state) => state.intent)
  const composerDraft = useComposerStore((state) => state.draft)
  const queryClient = useQueryClient()
  const relays = useRelayStore((state) => state.readRelays)
  const setMentionCandidates = useMentionStore((state) => state.setCandidates)
  const session = useAuthStore((state) => state.session)
  const activeTab = useHomeFeedStore((state) => state.activeTab)
  const setActiveTab = useHomeFeedStore((state) => state.setActiveTab)
  const myCountry = useCountryPreferenceStore((state) => state.myCountry)
  const followedHashtags = useCountryPreferenceStore((state) => state.followedHashtags)
  const countryFeedTags = useMemo(
    () => activeTab === 'myCountry'
      ? COUNTRY_HASHTAGS.find((country) => country.code === myCountry)
        ? [
            COUNTRY_HASHTAGS.find((country) => country.code === myCountry)!.primary,
            ...COUNTRY_HASHTAGS.find((country) => country.code === myCountry)!.secondary,
          ]
        : []
      : COUNTRY_HASHTAGS.flatMap((country) => [country.primary, ...country.secondary]),
    [activeTab, myCountry],
  )
  useEffect(() => {
    if (activeTab === 'myCountry' && !myCountry) setActiveTab('latinAmerica')
  }, [activeTab, myCountry, setActiveTab])
  const followedTagFeed = useCountryHashtagFeed(
    followedHashtags,
    activeTab === 'world' && followedHashtags.length > 0,
  )
  const contacts = useContacts(session?.pubkey)
  const followingAuthors = useMemo(
    () => contacts.data?.pubkeys.slice(-500) ?? [],
    [contacts.data?.pubkeys],
  )
  const worldFeed = useFeed({
    enabled: activeTab === 'world',
  })
  const followingFeed = useFeed({
    authors: followingAuthors,
    enabled: activeTab === 'following' && Boolean(session) && !contacts.isPending && followingAuthors.length > 0,
    scope: 'following-feed',
  })
  const combinedWorldEvents = useMemo(() => {
    const unique = new Map(
      [...worldFeed.events, ...(activeTab === 'world' ? followedTagFeed.events : [])]
        .map((event) => [event.id, event]),
    )
    return [...unique.values()].sort(
      (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
    )
  }, [activeTab, followedTagFeed.events, worldFeed.events])
  const combinedWorldLiveEvents = useMemo(() => {
    const unique = new Map(
      [...worldFeed.liveEvents, ...(activeTab === 'world' ? followedTagFeed.liveEvents : [])]
        .map((event) => [event.id, event]),
    )
    return [...unique.values()]
      .sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
      .slice(0, MAX_LIVE_EVENTS)
  }, [activeTab, followedTagFeed.liveEvents, worldFeed.liveEvents])
  const feed = activeTab === 'following'
    ? followingFeed
    : activeTab === 'world'
      ? {
          ...worldFeed,
          events: combinedWorldEvents,
          liveEvents: combinedWorldLiveEvents,
          hasNextPage: worldFeed.hasNextPage || followedTagFeed.hasNextPage,
          isFetchingNextPage:
            worldFeed.isFetchingNextPage || followedTagFeed.isFetchingNextPage,
          isFetchNextPageError:
            worldFeed.isFetchNextPageError || followedTagFeed.isFetchNextPageError,
          loadNewEvents: () => {
            worldFeed.loadNewEvents()
            followedTagFeed.loadNewEvents()
          },
        }
      : worldFeed
  const refreshWorld = useCallback(async () => {
    const refreshes = [worldFeed.refreshFirstPage()]
    if (followedHashtags.length > 0) refreshes.push(followedTagFeed.refreshFirstPage())
    await Promise.all(refreshes)
  }, [followedHashtags.length, followedTagFeed.refreshFirstPage, worldFeed.refreshFirstPage])
  const refreshFollowing = useCallback(async () => {
    if (!session) return
    if (followingAuthors.length === 0) {
      const result = await contacts.refetch()
      if (result.isError) throw result.error ?? new Error('No se pudo actualizar la lista de seguidos.')
      return
    }
    await followingFeed.refreshFirstPage()
  }, [contacts.refetch, followingAuthors.length, followingFeed.refreshFirstPage, session])
  useRegisterPageRefresh('home:world', refreshWorld)
  useRegisterPageRefresh(session ? 'home:following' : null, refreshFollowing)
  const refreshActiveTab = (tab: typeof activeTab) => {
    if (activeTab === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      void usePageRefreshStore.getState().refresh(`home:${tab}`)
      return
    }
    setActiveTab(tab)
  }
  const showStandardFeed =
    activeTab === 'world' ||
    (activeTab === 'following' && Boolean(session) && followingAuthors.length > 0)
  const listEnd = useRef<HTMLDivElement>(null)
  const pageFetchLocked = useRef(false)
  const lastRequestedPageCount = useRef<number | null>(null)
  const sentinelArmed = useRef(true)
  const [visibleRange, setVisibleRange] = useState({ startIndex: 0, endIndex: 8 })
  const pageCount =
    (feed.data?.pages.length ?? 0) +
    (activeTab === 'world' ? followedTagFeed.data?.pages.length ?? 0 : 0)

  const requestNextPage = useCallback((force = false) => {
    const hasNextPage = activeTab === 'world'
      ? worldFeed.hasNextPage || followedTagFeed.hasNextPage
      : feed.hasNextPage
    const isFetchingNextPage = activeTab === 'world'
      ? worldFeed.isFetchingNextPage || followedTagFeed.isFetchingNextPage
      : feed.isFetchingNextPage
    if (
      !hasNextPage ||
      isFetchingNextPage ||
      pageFetchLocked.current ||
      (!force && lastRequestedPageCount.current === pageCount)
    ) {
      return
    }

    pageFetchLocked.current = true
    lastRequestedPageCount.current = pageCount
    const requests: Promise<unknown>[] = []
    if (activeTab === 'world') {
      if (worldFeed.hasNextPage) requests.push(worldFeed.fetchNextPage())
      if (followedTagFeed.hasNextPage) requests.push(followedTagFeed.fetchNextPage())
    } else if (feed.hasNextPage) {
      requests.push(feed.fetchNextPage())
    }
    void Promise.allSettled(requests).then(() => {
      pageFetchLocked.current = false
    })
  }, [
    activeTab,
    feed.fetchNextPage,
    feed.hasNextPage,
    feed.isFetchingNextPage,
    followedTagFeed.fetchNextPage,
    followedTagFeed.hasNextPage,
    followedTagFeed.isFetchingNextPage,
    worldFeed.fetchNextPage,
    worldFeed.hasNextPage,
    worldFeed.isFetchingNextPage,
    pageCount,
  ])

  useEffect(() => {
    lastRequestedPageCount.current = null
    sentinelArmed.current = true
  }, [relays.join('|')])

  const profilePubkeys = useMemo(() => {
    const visibleEvents = feed.events.slice(
      visibleRange.startIndex,
      visibleRange.endIndex + 1,
    )
    const pubkeys = new Set<string>()
    for (const event of visibleEvents) {
      pubkeys.add(event.pubkey)
      const displayedEvent = getEmbeddedRepost(event) ?? event
      pubkeys.add(displayedEvent.pubkey)
      for (const block of parseNip27(displayedEvent.content)) {
        if (block.type !== 'reference') continue
        if ('pubkey' in block.pointer) pubkeys.add(block.pointer.pubkey)
        else if ('author' in block.pointer && block.pointer.author) {
          pubkeys.add(block.pointer.author)
        }
      }
    }
    return [...pubkeys]
  }, [feed.events, visibleRange])
  const profilesQuery = useProfiles(profilePubkeys)
  const profiles = profilesQuery.data ?? {}
  const mentionedPubkeys = useMemo(() => {
    const pubkeys = new Set<string>()
    for (const pubkey of contacts.data?.pubkeys ?? []) pubkeys.add(pubkey)
    for (const event of feed.events) {
      const displayedEvent = getEmbeddedRepost(event) ?? event
      pubkeys.add(event.pubkey)
      pubkeys.add(displayedEvent.pubkey)
      for (const block of parseNip27(displayedEvent.content)) {
        if (block.type !== 'reference') continue
        if ('pubkey' in block.pointer) pubkeys.add(block.pointer.pubkey)
        else if ('author' in block.pointer && block.pointer.author) {
          pubkeys.add(block.pointer.author)
        }
      }
    }
    return [...pubkeys]
  }, [contacts.data?.pubkeys, feed.events])
  const visibleEvents = feed.events.slice(
    visibleRange.startIndex,
    visibleRange.endIndex + 1,
  )
  const displayedVisibleEvents = visibleEvents.map(
    (event) => getEmbeddedRepost(event) ?? event,
  )
  const engagementIds = displayedVisibleEvents.map((event) => event.id)
  const engagementsQuery = useEngagements(engagementIds)
  const references = displayedVisibleEvents.flatMap((event) =>
    event.tags
      .filter((tag) => tag[0] === 'q' && tag[1])
      .map((tag) => ({ id: tag[1], pubkey: tag[3] })),
  )
  const referencedQuery = useReferencedEvents(references)
  const referencedEvents = useMemo(
    () => Object.fromEntries((referencedQuery.data ?? []).map((event) => [event.id, event])),
    [referencedQuery.data],
  )

  useEffect(() => {
    const candidates = mentionedPubkeys.map((pubkey) => {
      const profile = profiles[pubkey]
      const name = getProfileDisplayName(profile, pubkey)
      return { pubkey, npub: npubEncode(pubkey), name }
    })
    setMentionCandidates(candidates)
  }, [mentionedPubkeys, profiles, setMentionCandidates])

  useEffect(() => {
    const target = listEnd.current
    if (!target) return
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        if (!entry.isIntersecting) {
          sentinelArmed.current = true
          return
        }
        if (!sentinelArmed.current) return
        sentinelArmed.current = false
        requestNextPage()
      },
      { rootMargin: '0px' },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [requestNextPage])

  const retryNextPage = () => requestNextPage(true)
  const requireAuth = useCallback(() => {
    useAuthStore.setState({ readOnly: false })
  }, [])
  const hideDeletedPost = useCallback(
    (event: Event) => {
      removeFeedEvent(
        queryClient,
        relays,
        event.id,
        activeTab === 'following' ? 'following-feed' : 'global-feed',
        activeTab === 'following' ? followingAuthors : undefined,
      )
    },
    [activeTab, followingAuthors, queryClient, relays],
  )
  const restoreDeletedPost = useCallback(
    (event: Event) => {
      if (!isRootPost(event) && event.kind !== 6) return
      prependFeedEvents(
        queryClient,
        relays,
        [event],
        activeTab === 'following' ? 'following-feed' : 'global-feed',
        activeTab === 'following' ? followingAuthors : undefined,
      )
    },
    [activeTab, followingAuthors, queryClient, relays],
  )

  return (
    <>
      {composerIntent === null && !composerFocused && !composerDraft.trim() && (
        <HomeInstallAccess />
      )}
      <header className="feed-header">
        <div className="feed-title-row">
          <div>
            <h1>Inicio</h1>
            <span className="sample-label">PUBLICACIONES RECIENTES</span>
          </div>
        </div>
        <div aria-label="Feeds disponibles" className="feed-tabs" role="tablist">
          <button
            aria-label="Abrir feed Latinoamérica"
            aria-selected={activeTab === 'latinAmerica'}
            className={`feed-tab${activeTab === 'latinAmerica' ? ' is-selected' : ''}`}
            onClick={() => refreshActiveTab('latinAmerica')}
            role="tab"
            type="button"
          >
            Latinoamérica
          </button>
          <button
            aria-label="Abrir feed Siguiendo"
            aria-selected={activeTab === 'following'}
            className={`feed-tab${activeTab === 'following' ? ' is-selected' : ''}`}
            onClick={() => refreshActiveTab('following')}
            role="tab"
            type="button"
          >
            Siguiendo
          </button>
          <button
            aria-description="Notas de todo el mundo en cualquier idioma, sin filtro de país"
            aria-label="Abrir feed Mundo"
            aria-selected={activeTab === 'world'}
            className={`feed-tab${activeTab === 'world' ? ' is-selected' : ''}`}
            onClick={() => refreshActiveTab('world')}
            role="tab"
            type="button"
          >
            Mundo
          </button>
          {myCountry && (
            <button
              aria-label="Abrir feed Mi país"
              aria-selected={activeTab === 'myCountry'}
              className={`feed-tab${activeTab === 'myCountry' ? ' is-selected' : ''}`}
              onClick={() => refreshActiveTab('myCountry')}
              role="tab"
              type="button"
            >
              Mi país
            </button>
          )}
        </div>
        {activeTab === 'world' && (
          <p className="feed-tab-description">
            Notas de todo el mundo en cualquier idioma, sin filtro de país.
          </p>
        )}
      </header>
      {(activeTab === 'latinAmerica' || activeTab === 'myCountry') && (
        <CountryFeedPanel
          followHashtag={activeTab === 'myCountry'
            ? COUNTRY_HASHTAGS.find((country) => country.code === myCountry)?.primary
            : undefined}
          onBrowseWorld={() => setActiveTab('world')}
          refreshKey={`home:${activeTab}`}
          showLatinAmericaHint={activeTab === 'latinAmerica'}
          tags={countryFeedTags}
          title={activeTab === 'latinAmerica' ? 'Latinoamérica' : 'Mi país'}
        />
      )}
      {activeTab === 'following' && !session && (
        <section className="feed-state">
          <h2>Inicia sesión para ver Siguiendo</h2>
          <p>Este feed reúne las publicaciones de las cuentas que sigues.</p>
          <button className="feed-retry-button" onClick={requireAuth} type="button">Iniciar sesión</button>
        </section>
      )}
      {activeTab === 'following' && session && contacts.isPending && (
        <div aria-label="Cargando seguidos" className="post-list">
          {Array.from({ length: 4 }, (_, index) => <SkeletonPost key={index} />)}
        </div>
      )}
      {activeTab === 'following' && session && contacts.isError && (
        <section className="feed-state" role="alert">
          <CircleAlert aria-hidden="true" size={22} />
          <h2>No se pudo leer tu lista de seguidos</h2>
          <p>Comprueba tu conexión y vuelve a intentarlo.</p>
          <button className="feed-retry-button" onClick={() => void contacts.refetch()} type="button">Reintentar</button>
        </section>
      )}
      {activeTab === 'following' && session && contacts.data?.pubkeys.length === 0 && (
        <section className="feed-state">
          <h2>Aún no sigues a nadie</h2>
          <p>Explora Mundo y sigue cuentas para ver sus publicaciones aquí.</p>
          <button className="feed-retry-button" onClick={() => setActiveTab('world')} type="button">Explorar Mundo</button>
        </section>
      )}
      {showStandardFeed && feed.liveEvents.length > 0 && (
        <button
          className="new-posts-banner"
          onClick={feed.loadNewEvents}
          type="button"
        >
          Ver {feed.liveEvents.length} publicaciones nuevas
        </button>
      )}
      {showStandardFeed && feed.liveError && (
        <p className="feed-inline-status" role="status">
          <Radio aria-hidden="true" size={15} />
          {feed.liveError}
        </p>
      )}
      <PostComposer
        hideOnMobile
        intent={{ kind: 'note' }}
        onFocusChange={setComposerFocused}
        onRequireAuth={requireAuth}
      />

      {showStandardFeed && feed.isPending && (
        <div aria-label="Cargando publicaciones" className="post-list">
          {Array.from({ length: 5 }, (_, index) => <SkeletonPost key={index} />)}
        </div>
      )}

      {showStandardFeed && feed.isError && feed.events.length === 0 && (
        <section aria-labelledby="feed-error-title" className="feed-state">
          <CircleAlert aria-hidden="true" size={22} />
          <h2 id="feed-error-title">No se pudo cargar el feed</h2>
          <p>
            Comprueba tu conexión o revisa los servidores de conexión en Ajustes. Se intentó consultar
            {` ${relays.length} `}servidores.
          </p>
          <button
            className="feed-retry-button"
            disabled={feed.isFetching}
            onClick={() => void feed.refetch()}
            type="button"
          >
            Reintentar
          </button>
        </section>
      )}

      {showStandardFeed && feed.isSuccess && feed.events.length === 0 && (
        <section aria-labelledby="feed-empty-title" className="feed-state">
          <Radio aria-hidden="true" size={22} />
          <h2 id="feed-empty-title">No hay publicaciones recientes</h2>
          <p>Los servidores respondieron, pero no encontraron publicaciones para mostrar.</p>
          {feed.hasNextPage && (
            <button
              className="feed-retry-button"
              disabled={feed.isFetchingNextPage}
              onClick={() => requestNextPage(true)}
              type="button"
            >
              Cargar más publicaciones
            </button>
          )}
          <button
            className="feed-retry-button"
            disabled={feed.isFetching}
            onClick={() => void feed.refetch()}
            type="button"
          >
            Actualizar
          </button>
        </section>
      )}
      {showStandardFeed && feed.events.length === 0 && feed.isFetchingNextPage && (
        <div aria-label="Cargando más publicaciones" className="pagination-loading">
          <LoaderCircle aria-hidden="true" size={18} />Cargando más publicaciones…
        </div>
      )}

      {showStandardFeed && feed.events.length > 0 && (
        <section aria-label="Publicaciones recientes" className="virtual-post-list">
          <Virtuoso
            computeItemKey={(_, event) => event.id}
            data={feed.events}
            overscan={200}
            itemContent={(_, event) => (
              <Post
                event={event}
                engagements={engagementsQuery.engagements[
                  (getEmbeddedRepost(event) ?? event).id
                ]}
                onDeleteOptimistic={hideDeletedPost}
                onDeleteRollback={restoreDeletedPost}
                onRequireAuth={requireAuth}
                profile={profiles[event.pubkey]}
                profilePresence={profilesQuery.profilePresenceByPubkey[event.pubkey] ?? 'unknown'}
                profiles={profiles}
                referencedEvents={referencedEvents}
              />
            )}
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
              <button onClick={retryNextPage} type="button">Reintentar</button>
            </div>
          )}
          {feed.isFetchingNextPage && (
            <div aria-label="Cargando más publicaciones" className="pagination-loading">
              <LoaderCircle aria-hidden="true" size={18} />
              Cargando más publicaciones…
            </div>
          )}
          <div aria-hidden="true" className="feed-end-sentinel" ref={listEnd} />
        </section>
      )}

      {showStandardFeed && feed.isFetching && !feed.isPending && !feed.isFetchingNextPage && (
        <span aria-live="polite" className="sr-only">Actualizando el feed</span>
      )}
      {showStandardFeed && feed.events.length > 0 && !feed.hasNextPage && (
        <p className="feed-end-message">Ya estás al día.</p>
      )}
      {showStandardFeed && feed.isSuccess && feed.events.length > 0 && feed.events.length < FEED_PAGE_SIZE && (
        <span className="sr-only">No hay más publicaciones cargadas.</span>
      )}
    </>
  )
}
