import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, CircleAlert, Image, LoaderCircle, Radio, X } from 'lucide-react'
import { getProfileDisplayName, sanitizeProfileBio, sanitizeProfileName } from '../lib/display/profileText'
import type { Event, EventTemplate, VerifiedEvent } from 'nostr-tools/pure'
import { Link, useParams } from 'react-router-dom'
import { Virtuoso } from 'react-virtuoso'
import { FollowButton } from '../components/FollowButton'
import { Post } from '../components/Post'
import { Avatar } from '../components/Avatar'
import { getEmbeddedRepost, fetchLatestReplaceableEvent } from '../lib/nostr/events'
import { fetchFollowers } from '../lib/nostr/contacts'
import { useContacts } from '../hooks/useContacts'
import { ModerationMenu } from '../components/ModerationMenu'
import { useNip05Verification } from '../hooks/useNip05Verification'
import { useProfileIdentity } from '../hooks/useProfileIdentity'
import { useProfiles } from '../hooks/useProfiles'
import { useProfileFeed, type ProfileFeedTab } from '../hooks/useProfileFeed'
import { useEngagements } from '../hooks/useEngagements'
import { useReferencedEvents } from '../hooks/useReferencedEvents'
import { AuthenticationRequiredError, useNostrPublish } from '../hooks/useNostrPublish'
import { PublishFailure } from '../lib/nostr/publish'
import { useAuthStore } from '../store/authStore'
import { useImagePreferenceStore } from '../store/imagePreferenceStore'
import { useRelayStore } from '../store/relayStore'
import { useImageUploads } from '../hooks/useImageUploads'
import type { ImagePurpose } from '../lib/media/types'
import { useModerationFilter, useModeratedAuthor } from '../hooks/useModeration'
import { useFilteredPageFill } from '../hooks/useFilteredPageFill'
import { isOfficialAccount } from '../config/official'
import { PublicIdCopy } from '../components/PublicIdCopy'
import { useRegisterPageRefresh } from '../hooks/usePageRefresh'

const profileTabs: { id: ProfileFeedTab; label: string }[] = [
  { id: 'posts', label: 'Publicaciones' },
  { id: 'replies', label: 'Respuestas' },
  { id: 'media', label: 'Media' },
  { id: 'likes', label: 'Me gusta' },
]

type Metadata = Record<string, unknown>

function readMetadata(content: string | undefined): Metadata {
  if (!content) return {}
  try {
    const parsed: unknown = JSON.parse(content)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Metadata
    }
  } catch {
    return {}
  }
  return {}
}

function validMetadataContent(content: string): boolean {
  try {
    const parsed: unknown = JSON.parse(content)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
  } catch {
    return false
  }
}

function metadataText(metadata: Metadata, ...keys: string[]): string {
  for (const key of keys) {
    const value = metadata[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function httpsUrl(value: string): string {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : ''
  } catch {
    return ''
  }
}

function ProfileImage({
  src,
  alt,
  className,
}: {
  src: string
  alt: string
  className: string
}) {
  const autoLoad = useImagePreferenceStore((state) => state.loadExternalImagesAutomatically)
  const [allowed, setAllowed] = useState(false)
  const [failed, setFailed] = useState(false)
  const safeSrc = httpsUrl(src)
  useEffect(() => {
    setAllowed(false)
    setFailed(false)
  }, [safeSrc, autoLoad])

  if (!safeSrc || failed) {
    return <div aria-label={failed ? 'Imagen no disponible' : alt} className={`${className} profile-image-fallback`} />
  }
  if (!autoLoad && !allowed) {
    return (
      <button
        aria-label={`Tocar para cargar imagen: ${alt}`}
        className={`${className} profile-image-load`}
        onClick={() => setAllowed(true)}
        type="button"
      >
        Tocar para cargar imagen
      </button>
    )
  }
  return (
    <img
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
      referrerPolicy="no-referrer"
      src={safeSrc}
    />
  )
}

function ProfileFeed({
  pubkey,
  tab,
  onRequireAuth,
}: {
  pubkey: string
  tab: ProfileFeedTab
  onRequireAuth: () => void
}) {
  const feed = useProfileFeed(pubkey, tab)
  const refresh = useCallback(async () => feed.refreshFirstPage(), [feed.refreshFirstPage])
  useRegisterPageRefresh('profile', refresh)
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set())
  const [visibleRange, setVisibleRange] = useState({ startIndex: 0, endIndex: 8 })
  const sentinel = useRef<HTMLDivElement>(null)
  const lastRequested = useRef<number | null>(null)
  const locked = useRef(false)
  const sentinelArmed = useRef(true)
  const pageCount = feed.data?.pages.length ?? 0
  const rawEvents = useMemo(
    () => (feed.data?.pages.flatMap((page) => page.events) ?? [])
      .filter((event) => !hiddenIds.has(event.id)),
    [feed.data, hiddenIds],
  )
  const events = useModerationFilter(rawEvents, undefined, pubkey, 'profile')
  const requestFilteredPage = useFilteredPageFill({
    visibleCount: events.length,
    pageCount,
    hasNextPage: feed.hasNextPage,
    isFetchingNextPage: feed.isFetchingNextPage,
    fetchNextPage: feed.fetchNextPage,
    resetKey: `${pubkey}|${tab}`,
  })

  const requestNext = useCallback((force = false) => {
    if (
      !feed.hasNextPage ||
      feed.isFetchingNextPage ||
      locked.current ||
      (!force && lastRequested.current === pageCount)
    ) return
    locked.current = true
    lastRequested.current = pageCount
    void requestFilteredPage().then(
      () => { locked.current = false },
      () => { locked.current = false },
    )
  }, [feed.hasNextPage, feed.isFetchingNextPage, pageCount, requestFilteredPage])

  useEffect(() => {
    lastRequested.current = null
    locked.current = false
    sentinelArmed.current = true
    setHiddenIds(new Set())
    setVisibleRange({ startIndex: 0, endIndex: 8 })
  }, [pubkey, tab])

  useEffect(() => {
    const target = sentinel.current
    if (!target) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return
      if (!entry.isIntersecting) {
        sentinelArmed.current = true
        return
      }
      if (!sentinelArmed.current) return
      sentinelArmed.current = false
      requestNext()
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [requestNext])

  const visibleEvents = events.slice(visibleRange.startIndex, visibleRange.endIndex + 1)
  const profilesQuery = useProfiles(
    [...new Set(visibleEvents.flatMap((event) => {
      const displayed = getEmbeddedRepost(event) ?? event
      return [event.pubkey, displayed.pubkey]
    }))],
  )
  const profiles = profilesQuery.data ?? {}
  const displayedVisible = visibleEvents.map((event) => getEmbeddedRepost(event) ?? event)
  const engagements = useEngagements(displayedVisible.map((event) => event.id))
  const references = displayedVisible.flatMap((event) =>
    event.tags.filter((tag) => tag[0] === 'q' && tag[1]).map((tag) => ({
      id: tag[1],
      pubkey: tag[3],
    })),
  )
  const referencedQuery = useReferencedEvents(references)
  const referencedEvents = Object.fromEntries(
    (referencedQuery.data ?? []).map((event) => [event.id, event]),
  )

  const hideEvent = useCallback((event: Event) => {
    setHiddenIds((current) => new Set(current).add(event.id))
  }, [])
  const restoreEvent = useCallback((event: Event) => {
    setHiddenIds((current) => {
      const next = new Set(current)
      next.delete(event.id)
      return next
    })
  }, [])

  if (feed.isPending) {
    return <div aria-label="Cargando publicaciones" className="post-list">
      {Array.from({ length: 4 }, (_, index) => <div aria-hidden="true" className="post-skeleton" key={index}><span className="skeleton-avatar" /><span className="skeleton-lines"><span /><span /><span /></span></div>)}
    </div>
  }
  if (feed.isError && events.length === 0) {
    return (
      <section className="feed-state" role="alert">
        <CircleAlert aria-hidden="true" size={22} />
        <h2>No se pudo cargar esta pestaña</h2>
        <p>Comprueba tu conexión y vuelve a intentarlo.</p>
        <button className="feed-retry-button" disabled={feed.isFetching} onClick={() => void feed.refetch()} type="button">Reintentar</button>
      </section>
    )
  }
  if (events.length === 0) {
    return (
      <section className="feed-state" role="status">
        <Radio aria-hidden="true" size={22} />
        <h2>No encontramos publicaciones en los servidores consultados</h2>
        {feed.hasNextPage && (
          <button
            className="feed-retry-button"
            disabled={feed.isFetchingNextPage}
            onClick={() => requestNext(true)}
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
          Reintentar
        </button>
      </section>
    )
  }

  return (
    <section aria-label={profileTabs.find((item) => item.id === tab)?.label} className="virtual-post-list">
      <Virtuoso
        computeItemKey={(_, event) => event.id}
        data={events}
        itemContent={(_, event) => (
          <Post
            engagements={engagements.engagements[(getEmbeddedRepost(event) ?? event).id]}
            event={event}
            onDeleteOptimistic={hideEvent}
            onDeleteRollback={restoreEvent}
            onRequireAuth={onRequireAuth}
            profile={profiles[event.pubkey]}
            profilePresence={profilesQuery.profilePresenceByPubkey[event.pubkey] ?? 'unknown'}
            profiles={profiles}
            referencedEvents={referencedEvents}
            moderationSurface="profile"
            viewedProfilePubkey={pubkey}
          />
        )}
        overscan={200}
        rangeChanged={(range) => setVisibleRange((current) =>
          current.startIndex === range.startIndex && current.endIndex === range.endIndex
            ? current
            : range,
        )}
        useWindowScroll
      />
      {feed.isFetchNextPageError && (
        <div className="feed-pagination-error" role="alert">
          <span>No se pudo cargar la siguiente página.</span>
          <button onClick={() => requestNext(true)} type="button">Reintentar</button>
        </div>
      )}
      {feed.isFetchingNextPage && <div className="pagination-loading"><LoaderCircle aria-hidden="true" size={18} />Cargando más publicaciones…</div>}
      <div aria-hidden="true" className="feed-end-sentinel" ref={sentinel} />
      {!feed.hasNextPage && <p className="feed-end-message">Ya estás al día.</p>}
    </section>
  )
}

function ProfileEditor({
  pubkey,
  initialProfile,
  onClose,
  onRequireAuth,
  onProfileChange,
}: {
  pubkey: string
  initialProfile: Metadata
  onClose: () => void
  onRequireAuth: () => void
  onProfileChange: (profile: Metadata) => void
}) {
  const readRelays = useRelayStore((state) => state.readRelays)
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const { publish, retry } = useNostrPublish()
  const uploads = useImageUploads()
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const bannerInputRef = useRef<HTMLInputElement>(null)
  const appliedUploadIds = useRef(new Set<string>())
  const profileEvent = useQuery({
    queryKey: ['nostr-profile-edit-source', readRelays, pubkey],
    queryFn: ({ signal }) => fetchLatestReplaceableEvent(readRelays, pubkey, 0, signal),
    enabled: pubkey === session?.pubkey,
    staleTime: 0,
    retry: 1,
  })
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [failedEvent, setFailedEvent] = useState<VerifiedEvent | null>(null)
  const [busy, setBusy] = useState(false)
  const baselineProfile = useRef<Metadata | null>(null)
  const baselineEvent = useRef<Event | null>(null)

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [busy, onClose])

  useEffect(() => {
    if (!profileEvent.isSuccess) return
    const metadata = readMetadata(profileEvent.data?.content)
    setValues({
      display_name: metadataText(metadata, 'display_name'),
      name: metadataText(metadata, 'name'),
      about: metadataText(metadata, 'about'),
      website: metadataText(metadata, 'website'),
      nip05: metadataText(metadata, 'nip05'),
      picture: metadataText(metadata, 'picture'),
      banner: metadataText(metadata, 'banner'),
    })
  }, [profileEvent.data, profileEvent.isSuccess])

  useEffect(() => {
    for (const item of uploads.items) {
      if (!item.uploaded || appliedUploadIds.current.has(item.id)) continue
      appliedUploadIds.current.add(item.id)
      const field = item.purpose === 'avatar' ? 'picture' : item.purpose === 'banner' ? 'banner' : ''
      if (field) {
        setValues((current) => ({ ...current, [field]: item.uploaded?.url ?? '' }))
      }
    }
  }, [uploads.items])

  function applyProfile(event: VerifiedEvent, next: boolean) {
    const profile = readMetadata(event.content)
    const previousProfile = baselineProfile.current ?? initialProfile
    const cacheKey = ['nostr-profiles-cache', readRelays] as const
    queryClient.setQueryData<Record<string, { profile: Metadata | null; fetchedAt: number }>>(
      cacheKey,
      (current) => ({
        ...current,
        [pubkey]: { profile: next ? profile : previousProfile, fetchedAt: Date.now() },
      }),
    )
    queryClient.setQueryData(
      ['nostr-profile-edit-source', readRelays, pubkey],
      next ? event : baselineEvent.current,
    )
    onProfileChange(next ? profile : previousProfile)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session) {
      onRequireAuth()
      return
    }
    if (profileEvent.isError || profileEvent.isPending) return
    if (profileEvent.data && !validMetadataContent(profileEvent.data.content)) {
      setError('El kind 0 más reciente no contiene metadata JSON válida. No se actualizará para evitar perder campos existentes.')
      return
    }
    for (const field of ['website', 'picture', 'banner']) {
      const value = values[field]?.trim()
      if (value && !httpsUrl(value)) {
        setError(`${field === 'website' ? 'El sitio web' : `La URL de ${field === 'picture' ? 'avatar' : 'banner'}`} debe usar https://.`)
        return
      }
    }
    const latest = readMetadata(profileEvent.data?.content)
    baselineProfile.current = latest
    baselineEvent.current = profileEvent.data ?? null
    const updated = { ...latest }
    const fields = ['display_name', 'name', 'about', 'website', 'nip05', 'picture', 'banner']
    for (const field of fields) {
      const value = values[field]?.trim() ?? ''
      if (value) updated[field] = value
      else delete updated[field]
    }
    for (const item of uploads.items) {
      const field =
        item.purpose === 'avatar'
          ? 'picture'
          : item.purpose === 'banner'
            ? 'banner'
            : ''
      if (field && item.uploaded && values[field]?.trim() === item.uploaded.url) {
        updated[field] = item.uploaded.url
      }
    }
    const template: EventTemplate = {
      kind: 0,
      created_at: Math.floor(Date.now() / 1000),
      tags: profileImageTags(profileEvent.data?.tags ?? [], updated, uploads.items),
      content: JSON.stringify(updated),
    }
    setBusy(true)
    setError('')
    try {
      await publish(template, {
        onOptimistic: (signed) => applyProfile(signed, true),
        onRollback: (signed) => applyProfile(signed, false),
      })
      await queryClient.invalidateQueries({ queryKey: ['nostr-profiles-fetch'] })
      onClose()
    } catch (reason) {
      if (reason instanceof AuthenticationRequiredError) onRequireAuth()
      else {
        if (reason instanceof PublishFailure) setFailedEvent(reason.event)
        setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el perfil.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function retrySave() {
    if (!failedEvent || busy) return
    setBusy(true)
    setError('')
    try {
      await retry(failedEvent, {
        onOptimistic: (event) => applyProfile(event, true),
        onRollback: (event) => applyProfile(event, false),
      })
      setFailedEvent(null)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo reintentar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="composer-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section aria-labelledby="profile-editor-title" aria-modal="true" className="profile-editor-modal" role="dialog">
        <header className="profile-editor-header">
          <h2 id="profile-editor-title">Editar perfil</h2>
          <button aria-label="Cerrar" className="post-more" onClick={onClose} type="button"><X aria-hidden="true" size={19} /></button>
        </header>
        {profileEvent.isPending ? (
          <p className="settings-message" role="status">Cargando el perfil más reciente…</p>
        ) : profileEvent.isError ? (
          <div className="feed-state" role="alert">
            <CircleAlert aria-hidden="true" size={20} />
            <h3>No se pudo leer el perfil actual</h3>
            <p>Para conservar los campos desconocidos no se publicará una actualización hasta poder leer el kind 0 más reciente.</p>
            <button className="feed-retry-button" onClick={() => void profileEvent.refetch()} type="button">Reintentar lectura</button>
          </div>
        ) : (
          <form className="profile-editor-form" onSubmit={(event) => void submit(event)}>
            {[
              ['display_name', 'Nombre para mostrar'],
              ['name', 'Nombre de usuario'],
              ['about', 'Biografía'],
              ['website', 'Sitio web (HTTPS)'],
              ['nip05', 'Nombre verificado'],
              ['picture', 'URL del avatar (HTTPS)'],
              ['banner', 'URL del banner (HTTPS)'],
            ].map(([field, label]) => (
              <label key={field}>
                <span>{label}</span>
                <input
                  autoComplete="off"
                  onChange={(change) => {
                    const value = change.currentTarget.value
                    setValues((current) => ({ ...current, [field]: value }))
                    if (field === 'picture' || field === 'banner') {
                      const purpose = field === 'picture' ? 'avatar' : 'banner'
                      for (const item of uploads.items) {
                        if (item.purpose === purpose) uploads.remove(item.id)
                      }
                    }
                  }}
                  type="text"
                  value={values[field] ?? ''}
                />
                {(field === 'picture' || field === 'banner') && (
                  <div className="profile-image-upload">
                    <input
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      aria-label={`Seleccionar ${field === 'picture' ? 'avatar' : 'banner'}`}
                      className="sr-only"
                      onChange={(change) => {
                        if (change.currentTarget.files) {
                          addProfileImage(
                            change.currentTarget.files,
                            field === 'picture' ? 'avatar' : 'banner',
                          )
                        }
                        change.currentTarget.value = ''
                      }}
                      ref={field === 'picture' ? avatarInputRef : bannerInputRef}
                      type="file"
                    />
                    <button
                      className="button-secondary"
                      disabled={busy || uploads.isBusy}
                      onClick={() =>
                        (field === 'picture' ? avatarInputRef : bannerInputRef).current?.click()
                      }
                      type="button"
                    >
                      <Image aria-hidden="true" size={16} />
                      Subir {field === 'picture' ? 'avatar' : 'banner'}
                    </button>
                    {uploads.items
                      .filter((item) => item.purpose === (field === 'picture' ? 'avatar' : 'banner'))
                      .map((item) => (
                        <div className="profile-image-upload-state" key={item.id}>
                          {item.previewUrl && <img alt="" src={item.previewUrl} />}
                          {item.status === 'processing' && <span role="status">Procesando…</span>}
                          {item.status === 'uploading' && (
                            <>
                              <progress aria-label={`Subiendo ${label}`} max={100} value={item.progress} />
                              <button onClick={() => uploads.remove(item.id)} type="button">Cancelar</button>
                            </>
                          )}
                          {item.status !== 'uploading' && (
                            <button onClick={() => uploads.remove(item.id)} type="button">
                              Quitar selección
                            </button>
                          )}
                          {item.error && (
                            <span className="composer-attachment-error" role="alert">
                              {item.error}
                              {item.processed && <button onClick={() => uploads.retry(item.id)} type="button">Reintentar</button>}
                            </span>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </label>
            ))}
            {uploads.selectionError && <p className="composer-error" role="alert">{uploads.selectionError}</p>}
            <p className="settings-message">El nombre verificado solo se mostrará cuando pueda comprobarse con el dominio.</p>
            {error && <p className="composer-error" role="alert">{error}{failedEvent && <button onClick={() => void retrySave()} type="button">Reintentar publicación</button>}</p>}
            <button className="button-primary" disabled={busy || uploads.isBusy || uploads.hasIncomplete} type="submit">{busy ? 'Guardando…' : 'Guardar'}</button>
          </form>
        )}
      </section>
    </div>
  )

  function addProfileImage(files: FileList, purpose: Extract<ImagePurpose, 'avatar' | 'banner'>) {
    if (!session) {
      onRequireAuth()
      return
    }
    void uploads.addFiles(files, purpose)
  }
}

function profileImageTags(
  existingTags: string[][],
  profile: Metadata,
  attachments: ReturnType<typeof useImageUploads>['items'],
): string[][] {
  const desiredUrls = new Set(
    ['picture', 'banner']
      .map((key) => profile[key])
      .filter((value): value is string => typeof value === 'string' && value.length > 0),
  )
  const tags = existingTags.filter((tag) => {
    if (tag[0] !== 'imeta') return true
    const url = tag.slice(1).find((value) => value.startsWith('url '))?.slice(4)
    return Boolean(url && desiredUrls.has(url))
  })
  for (const item of attachments) {
    const image = item.uploaded
    const field = item.purpose === 'avatar' ? 'picture' : item.purpose === 'banner' ? 'banner' : ''
    if (!image || !field || profile[field] !== image.url) continue
    tags.push([
      'imeta',
      `url ${image.url}`,
      `m ${image.mime}`,
      `x ${image.sha256}`,
      `dim ${image.width}x${image.height}`,
      ...(item.alt.trim() ? [`alt ${item.alt.trim()}`] : []),
    ])
  }
  return [...new Map(tags.map((tag) => [JSON.stringify(tag), tag])).values()]
}

export function ProfilePage() {
  const { id } = useParams()
  const session = useAuthStore((state) => state.session)
  const [tab, setTab] = useState<ProfileFeedTab>('posts')
  const [editorOpen, setEditorOpen] = useState(false)
  const [profileOverride, setProfileOverride] = useState<Metadata | null>(null)
  const identifier = id ?? session?.pubkey
  const identity = useProfileIdentity(identifier)
  const pubkey = identity.data ?? ''
  const authorModeration = useModeratedAuthor(pubkey)
  const profilesQuery = useProfiles(pubkey ? [pubkey] : [])
  const profile = profileOverride ?? profilesQuery.data?.[pubkey] ?? {}
  const nip05 = metadataText(profile, 'nip05')
  const nip05Verified = useNip05Verification(nip05, pubkey)
  const contacts = useContacts(pubkey)
  const relays = useRelayStore((state) => state.readRelays)
  const followers = useQuery({
    queryKey: ['nostr-followers', relays, pubkey],
    queryFn: ({ signal }) => fetchFollowers(relays, pubkey, signal),
    enabled: Boolean(pubkey && relays.length > 0),
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    retry: 1,
  })
  const ownProfile = Boolean(session && session.pubkey === pubkey)
  const requireAuth = useCallback(() => useAuthStore.setState({ readOnly: false }), [])
  const refreshProfile = useCallback(async () => {
    const results = await Promise.all([
      identity.refetch(),
      profilesQuery.refetch(),
      contacts.refetch(),
      followers.refetch(),
    ])
    const failed = results.find((result) => result.isError)
    if (failed?.isError) throw failed.error ?? new Error('No se pudo actualizar el perfil.')
  }, [contacts.refetch, followers.refetch, identity.refetch, profilesQuery.refetch])
  useRegisterPageRefresh(identifier ? 'profile' : null, refreshProfile)

  useEffect(() => {
    setProfileOverride(null)
    setEditorOpen(false)
    setTab('posts')
  }, [pubkey])

  if (!identifier) {
    return <section className="feed-state"><h1>Tu perfil</h1><p>Inicia sesión para abrir tu perfil.</p><button className="feed-retry-button" onClick={requireAuth} type="button">Iniciar sesión</button></section>
  }
  if (identity.isPending) {
    return <div aria-label="Cargando perfil" className="profile-page"><div className="post-skeleton"><span className="skeleton-avatar" /><span className="skeleton-lines"><span /><span /><span /></span></div></div>
  }
  if (identity.isError || !pubkey) {
    return <section className="feed-state" role="alert"><CircleAlert aria-hidden="true" size={22} /><h1>No se pudo abrir el perfil</h1><p>{identity.error instanceof Error ? identity.error.message : 'Identificador de perfil no válido.'}</p><Link className="feed-retry-button" to="/">Volver al inicio</Link></section>
  }
  if (authorModeration.action === 'hide') {
    return (
      <section className="feed-state">
        {authorModeration.reason === 'cuak_rules' ? (
          <p>Perfil ocultado por las reglas de Cuak. <Link to="/reglas">Consultar las reglas</Link></p>
        ) : (
          <p>Este perfil está silenciado o bloqueado en tu experiencia.</p>
        )}
      </section>
    )
  }

  const displayName = getProfileDisplayName(profile, pubkey)
  const isOfficial = isOfficialAccount(pubkey)
  const handle = sanitizeProfileName(profile.name)
  const bio = sanitizeProfileBio(profile.about)
  const website = httpsUrl(metadataText(profile, 'website'))
  const avatar = httpsUrl(metadataText(profile, 'picture'))
  const banner = httpsUrl(metadataText(profile, 'banner'))

  return (
    <section aria-label={`Perfil de ${displayName}`} className="profile-page">
      <header className="profile-page-title">
        <Link aria-label="Volver" className="profile-back-link" to="/">‹</Link>
        <div><h1 className="profile-name-truncate">{displayName}</h1><span>{contacts.data?.pubkeys.length ?? '—'} seguidos</span></div>
      </header>
      <div className="profile-banner">
        {banner ? <ProfileImage alt="Banner del perfil" className="profile-banner-image" src={banner} /> : <div aria-hidden="true" className="profile-banner-empty" />}
      </div>
      <div className="profile-action-row">
        <Avatar className="profile-avatar-large" name={displayName} picture={avatar} />
        <div className="profile-header-actions">
          {ownProfile
            ? <button className="follow-button" onClick={() => setEditorOpen(true)} type="button">Editar perfil</button>
            : <>
                <FollowButton onRequireAuth={requireAuth} pubkey={pubkey} />
                <ModerationMenu onRequireAuth={requireAuth} pubkey={pubkey} />
              </>}
        </div>
      </div>
      <div className="profile-details">
        <h2 className="profile-name-truncate">{displayName}</h2>
        {isOfficial && <span className="official-account-badge">Cuenta oficial</span>}
        {handle && <p className="profile-handle">@{handle.replace(/^@/, '')}</p>}
        <PublicIdCopy pubkey={pubkey} />
        {nip05Verified && <p className="profile-nip05"><BadgeCheck aria-label="Nombre verificado" size={16} />{nip05}</p>}
        {bio && <p className="profile-bio">{bio}</p>}
        {website && <a className="profile-website" href={website} rel="noopener noreferrer nofollow" target="_blank">{website}</a>}
        <div className="profile-counts">
          <Link to={`/perfil/${pubkey}/siguiendo`}><strong>{contacts.data?.pubkeys.length ?? '—'}</strong> Siguiendo</Link>
          <Link to={`/perfil/${pubkey}/seguidores`}><strong>{followers.data ? `~${followers.data.length}` : '—'}</strong> Seguidores <span>(aproximado)</span></Link>
        </div>
      </div>
      <div aria-label="Pestañas del perfil" className="profile-tabs" role="tablist">
        {profileTabs.map((item) => (
          <button
            aria-selected={tab === item.id}
            className={`profile-tab${tab === item.id ? ' is-selected' : ''}`}
            key={item.id}
            onClick={() => setTab(item.id)}
            role="tab"
            type="button"
          >{item.label}</button>
        ))}
      </div>
      <ProfileFeed key={`${pubkey}-${tab}`} onRequireAuth={requireAuth} pubkey={pubkey} tab={tab} />
      {editorOpen && ownProfile && (
        <ProfileEditor
          initialProfile={profile}
          onClose={() => setEditorOpen(false)}
          onProfileChange={setProfileOverride}
          onRequireAuth={requireAuth}
          pubkey={pubkey}
        />
      )}
    </section>
  )
}
