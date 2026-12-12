import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Repeat2,
  Share,
  X,
} from 'lucide-react'
import type { Event, EventTemplate, VerifiedEvent } from 'nostr-tools/pure'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { getEmbeddedRepost, type EventEngagements } from '../lib/nostr/events'
import { PublishFailure } from '../lib/nostr/publish'
import { useNostrPublish, AuthenticationRequiredError } from '../hooks/useNostrPublish'
import { useNip05Verification } from '../hooks/useNip05Verification'
import { useImagePreferenceStore } from '../store/imagePreferenceStore'
import { useAuthStore } from '../store/authStore'
import { useComposerStore } from '../store/composerStore'
import { useModerationDecision } from '../hooks/useModeration'
import { ModerationMenu } from './ModerationMenu'
import {
  getModerationPresentation,
  type ModerationSurface,
  type ProfilePresence,
} from '../lib/moderation/engine'
import { renderNoteContent, type RenderedImage } from './NoteContent'
import { shortPublicId } from '../lib/display/publicId'

export type ProfileMetadata = Record<string, unknown>

type RetryEffect =
  | { kind: 'like'; next: boolean }
  | { kind: 'repost'; next: boolean }
  | { kind: 'delete'; event: Event }

interface OptimisticEngagement {
  active: boolean
  count: number
  expiresAt: number
}

function metadataString(profile: ProfileMetadata | undefined, fields: string[]) {
  for (const field of fields) {
    const value = profile?.[field]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function safeHttpsUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : ''
  } catch {
    return ''
  }
}

function formatRelativeTime(createdAt: number, now = Date.now()) {
  const elapsedSeconds = Math.max(0, Math.floor(now / 1000) - createdAt)
  if (elapsedSeconds < 60) return 'ahora'
  if (elapsedSeconds < 3_600) return `${Math.floor(elapsedSeconds / 60)} min`
  if (elapsedSeconds < 86_400) return `${Math.floor(elapsedSeconds / 3_600)} h`
  return new Intl.DateTimeFormat('es', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(createdAt * 1000))
}

function ActionButton({
  label,
  count,
  active,
  busy = false,
  className = '',
  onClick,
  children,
}: {
  label: string
  count?: number
  active?: boolean
  busy?: boolean
  className?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      aria-label={count === undefined ? label : `${label}, ${count}`}
      aria-pressed={active}
      className={`post-action${active ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      disabled={busy}
      onClick={onClick}
      type="button"
    >
      {children}
      {count !== undefined && <span className="post-action-count">{count}</span>}
    </button>
  )
}

export function PostAvatar({
  name,
  picture,
  autoLoad,
  className = 'avatar post-avatar',
}: {
  name: string
  picture: string
  autoLoad: boolean
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const imageUrl = safeHttpsUrl(picture)
  useEffect(() => {
    setFailed(false)
  }, [autoLoad, imageUrl])

  if (imageUrl && autoLoad && !failed) {
    return (
      <img
        alt=""
        aria-hidden="true"
        className={className}
        loading="lazy"
        onError={() => setFailed(true)}
        referrerPolicy="no-referrer"
        src={imageUrl}
      />
    )
  }

  return (
    <div aria-hidden="true" className={className}>
      {name.slice(0, 1).toUpperCase()}
    </div>
  )
}

export function Post({
  event,
  profile,
  profiles,
  engagements,
  referencedEvents = {},
  interactive = true,
  onRequireAuth,
  onDeleteOptimistic,
  onDeleteRollback,
  profilePresence = 'unknown',
  viewedProfilePubkey,
  threadNotificationPubkey,
  threadNotificationCreatedAt,
  moderationSurface = 'feed',
  depth = 0,
}: {
  event: Event
  profile?: ProfileMetadata
  profiles: Record<string, ProfileMetadata>
  engagements?: EventEngagements
  referencedEvents?: Record<string, Event>
  interactive?: boolean
  onRequireAuth?: () => void
  onDeleteOptimistic?: (event: Event) => void
  onDeleteRollback?: (event: Event) => void
  profilePresence?: ProfilePresence
  viewedProfilePubkey?: string
  threadNotificationPubkey?: string
  threadNotificationCreatedAt?: number
  moderationSurface?: ModerationSurface
  depth?: number
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const openComposer = useComposerStore((state) => state.openComposer)
  const loadExternalImagesAutomatically = useImagePreferenceStore(
    (state) => state.loadExternalImagesAutomatically,
  )
  const { publish, retry } = useNostrPublish()
  const embeddedRepost = event.kind === 6 ? getEmbeddedRepost(event) : null
  const displayedEvent = embeddedRepost ?? event
  const moderationDecision = useModerationDecision(event, profilePresence, viewedProfilePubkey)
  const displayedModerationDecision = useModerationDecision(
    displayedEvent,
    displayedEvent.id === event.id ? profilePresence : 'unknown',
    viewedProfilePubkey,
  )
  const displayedProfile =
    profiles[displayedEvent.pubkey] ??
    (displayedEvent.pubkey === event.pubkey ? profile : undefined)
  const displayName =
    metadataString(displayedProfile, ['display_name', 'name']) ||
    shortPublicId(displayedEvent.pubkey)
  const handle =
    metadataString(displayedProfile, ['name']) || shortPublicId(displayedEvent.pubkey)
  const picture = metadataString(displayedProfile, ['picture'])
  const nip05 = metadataString(displayedProfile, ['nip05'])
  const nip05Verified = useNip05Verification(nip05, displayedEvent.pubkey)
  const { body, images } = renderNoteContent(
    displayedEvent.content,
    profiles,
    displayedEvent.tags,
  )
  const createdAt = new Date(displayedEvent.created_at * 1000).toISOString()
  const [showSensitivePost, setShowSensitivePost] = useState(false)
  const [showModeratedPost, setShowModeratedPost] = useState(false)
  const [showSensitiveImages, setShowSensitiveImages] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [likeOverride, setLikeOverride] = useState<OptimisticEngagement | null>(null)
  const [repostOverride, setRepostOverride] = useState<OptimisticEngagement | null>(null)
  const [busyAction, setBusyAction] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [retryState, setRetryState] = useState<{
    event: VerifiedEvent
    effect: RetryEffect
  } | null>(null)
  const [repostMenuOpen, setRepostMenuOpen] = useState(false)
  const alreadyLiked = likeOverride?.active ?? engagements?.liked ?? false
  const alreadyReposted = repostOverride?.active ?? engagements?.reposted ?? false
  const likeCount = likeOverride?.count ?? engagements?.likes
  const repostCount = repostOverride?.count ?? engagements?.reposts
  const quoteId = displayedEvent.tags.find((tag) => tag[0] === 'q')?.[1]
  const quotedEvent = quoteId ? referencedEvents[quoteId] : undefined
  const deleteTarget = event.kind === 6 ? event : displayedEvent
  const canDelete = Boolean(session && deleteTarget.pubkey === session.pubkey)
  const moderationDecisions = [moderationDecision, displayedModerationDecision]
  const isOwnProfile = Boolean(
    session &&
    viewedProfilePubkey?.toLowerCase() === session.pubkey.toLowerCase(),
  )
  const presentations = moderationDecisions.map((decision) =>
    getModerationPresentation(
      decision,
      moderationSurface,
      isOwnProfile && displayedEvent.pubkey.toLowerCase() === session?.pubkey.toLowerCase(),
    ),
  )
  const cuakRuleHidden = presentations.includes('cuak-marker')
  const ownUnreadable = presentations.includes('own-unreadable')
  const hiddenByModeration = presentations.includes('marker')
  const shouldDrop = presentations.includes('drop')
  const sensitiveDecision = moderationDecisions.find(
    (decision) => decision.action === 'warn' && decision.reason === 'sensitive_content',
  )
  const unknownMediaDecision = moderationDecisions.find(
    (decision) => decision.action === 'warn' && decision.reason === 'unknown_media',
  )

  useEffect(() => {
    if (!likeOverride) return
    if (
      engagements?.liked === likeOverride.active &&
      engagements.likes === likeOverride.count
    ) {
      setLikeOverride(null)
      return
    }
    const timeout = window.setTimeout(
      () =>
        setLikeOverride((current) =>
          current?.expiresAt === likeOverride.expiresAt ? null : current,
        ),
      Math.max(0, likeOverride.expiresAt - Date.now()),
    )
    return () => window.clearTimeout(timeout)
  }, [engagements?.liked, engagements?.likes, likeOverride])

  useEffect(() => {
    if (!repostOverride) return
    if (
      engagements?.reposted === repostOverride.active &&
      engagements.reposts === repostOverride.count
    ) {
      setRepostOverride(null)
      return
    }
    const timeout = window.setTimeout(
      () =>
        setRepostOverride((current) =>
          current?.expiresAt === repostOverride.expiresAt ? null : current,
        ),
      Math.max(0, repostOverride.expiresAt - Date.now()),
    )
    return () => window.clearTimeout(timeout)
  }, [engagements?.reposted, engagements?.reposts, repostOverride])

  function requireAuthentication() {
    if (!session) onRequireAuth?.()
    return Boolean(session)
  }

  async function sendAction(template: EventTemplate, effect: RetryEffect) {
    setBusyAction(effect.kind)
    setActionError('')
    setActionNotice('')
    setRetryState(null)
    try {
      await publish(template, { onWarning: setActionNotice })
      setActionError('')
      await queryClient.invalidateQueries({ queryKey: ['nostr-engagements'] })
      return true
    } catch (reason) {
      if (reason instanceof AuthenticationRequiredError) {
        onRequireAuth?.()
      } else {
        setActionError(
          reason instanceof Error ? reason.message : 'No se pudo completar la acción.',
        )
        if (reason instanceof PublishFailure) setRetryState({ event: reason.event, effect })
      }
      return false
    } finally {
      setBusyAction('')
    }
  }

  async function toggleLike() {
    if (!requireAuthentication()) return
    const next = !alreadyLiked
    const previousCount = likeCount ?? 0
    setLikeOverride({
      active: next,
      count: Math.max(0, previousCount + (next ? 1 : -1)),
      expiresAt: Date.now() + 10_000,
    })
    const template: EventTemplate = next
      ? {
          kind: 7,
          content: '+',
          tags: [
            ['e', displayedEvent.id],
            ['p', displayedEvent.pubkey],
          ],
          created_at: Math.floor(Date.now() / 1000),
        }
      : {
          kind: 5,
          content: '',
          tags: [
            ['e', engagements?.likeEventId ?? ''],
            ['k', '7'],
            ['p', displayedEvent.pubkey],
          ],
          created_at: Math.floor(Date.now() / 1000),
        }
    if (!next && !engagements?.likeEventId) {
      setLikeOverride(null)
      setActionError('No se encontró la reacción que quieres quitar.')
      return
    }
    const success = await sendAction(template, { kind: 'like', next })
    if (!success) setLikeOverride(null)
  }

  async function toggleRepost() {
    if (!requireAuthentication()) return
    const next = !alreadyReposted
    const previousCount = repostCount ?? 0
    setRepostOverride({
      active: next,
      count: Math.max(0, previousCount + (next ? 1 : -1)),
      expiresAt: Date.now() + 10_000,
    })
    const template: EventTemplate = next
      ? {
          kind: 6,
          content: JSON.stringify(displayedEvent),
          tags: [
            ['e', displayedEvent.id],
            ['p', displayedEvent.pubkey],
          ],
          created_at: Math.floor(Date.now() / 1000),
        }
      : {
          kind: 5,
          content: '',
          tags: [
            ['e', engagements?.repostEventId ?? ''],
            ['k', '6'],
            ['p', displayedEvent.pubkey],
          ],
          created_at: Math.floor(Date.now() / 1000),
        }
    if (!next && !engagements?.repostEventId) {
      setRepostOverride(null)
      setActionError('No se encontró el repost que quieres quitar.')
      return
    }
    const success = await sendAction(template, { kind: 'repost', next })
    if (!success) setRepostOverride(null)
    else {
      setRepostMenuOpen(false)
    }
  }

  function openReply() {
    if (!requireAuthentication()) return
    openComposer({ kind: 'reply', event: displayedEvent })
  }

  function openQuote() {
    if (!requireAuthentication()) return
    openComposer({ kind: 'quote', event: displayedEvent })
    setRepostMenuOpen(false)
  }

  async function deletePost() {
    if (!requireAuthentication()) return
    if (!canDelete) return
    const confirmed = window.confirm(
      'Es una solicitud: algunos servidores podrían no borrarla. ¿Quieres continuar?',
    )
    if (!confirmed) return
    const template: EventTemplate = {
      kind: 5,
      content: '',
      tags: [
        ['e', deleteTarget.id],
        ['k', String(deleteTarget.kind)],
        ['p', deleteTarget.pubkey],
      ],
      created_at: Math.floor(Date.now() / 1000),
    }
    onDeleteOptimistic?.(deleteTarget)
    const success = await sendAction(template, { kind: 'delete', event: deleteTarget })
    if (!success) onDeleteRollback?.(deleteTarget)
  }

  async function retryFailedAction() {
    if (!retryState || busyAction || !requireAuthentication()) return
    const { event: signedEvent, effect } = retryState
    setBusyAction(effect.kind)
    setActionError('')
    setActionNotice('')
    if (effect.kind === 'like') {
      setLikeOverride({
        active: effect.next,
        count: Math.max(0, (engagements?.likes ?? 0) + (effect.next ? 1 : -1)),
        expiresAt: Date.now() + 10_000,
      })
    } else if (effect.kind === 'repost') {
      setRepostOverride({
        active: effect.next,
        count: Math.max(0, (engagements?.reposts ?? 0) + (effect.next ? 1 : -1)),
        expiresAt: Date.now() + 10_000,
      })
    } else {
      onDeleteOptimistic?.(effect.event)
    }
    try {
      await retry(signedEvent, { onWarning: setActionNotice })
      setRetryState(null)
      await queryClient.invalidateQueries({ queryKey: ['nostr-engagements'] })
      setRepostMenuOpen(false)
    } catch (reason) {
      if (reason instanceof AuthenticationRequiredError) {
        if (effect.kind === 'delete') onDeleteRollback?.(effect.event)
        onRequireAuth?.()
      } else {
        if (effect.kind === 'like') {
          setLikeOverride(null)
        } else if (effect.kind === 'repost') {
          setRepostOverride(null)
        } else {
          onDeleteRollback?.(effect.event)
        }
        setActionError(
          reason instanceof Error ? reason.message : 'No se pudo reintentar la acción.',
        )
        if (reason instanceof PublishFailure) setRetryState({ event: reason.event, effect })
      }
    } finally {
      setBusyAction('')
    }
  }

  async function sharePost() {
    const url = `${window.location.origin}${window.location.pathname}#/nota/${displayedEvent.id}`
    setActionError('')
    setActionNotice('')
    try {
      await navigator.clipboard.writeText(url)
      setActionNotice('Enlace copiado.')
    } catch {
      setActionNotice('')
      setActionError('No se pudo copiar el enlace. Puedes copiar la dirección de la nota.')
    }
  }

  function openThread() {
    navigate(`/nota/${displayedEvent.id}`, {
      state: {
        seedEvent: displayedEvent,
        notificationPubkey: threadNotificationPubkey,
        fromNotification: Boolean(threadNotificationPubkey),
        notificationCreatedAt: threadNotificationCreatedAt,
      },
    })
  }

  function handleArticleClick(mouseEvent: MouseEvent<HTMLElement>) {
    const target = mouseEvent.target
    if (target instanceof Element && target.closest('a, button')) return
    if (interactive) openThread()
  }

  const repostProfile = event.kind === 6 ? profiles[event.pubkey] : undefined
  const reposterName =
    metadataString(repostProfile, ['display_name', 'name']) || shortPublicId(event.pubkey)
  const articleClass = `post${interactive ? ' is-clickable' : ''}${depth ? ' is-quoted-post' : ''}${event.kind === 6 ? ' is-repost' : ''}`

  if (cuakRuleHidden) {
    return (
      <article className="post is-moderated-placeholder">
        <p>
          Contenido ocultado por las reglas de Cuak. <Link to="/reglas">Consultar las reglas</Link>
        </p>
      </article>
    )
  }
  if (shouldDrop) return null
  if (ownUnreadable) {
    return (
      <article className="post is-moderated-placeholder">
        <p>Esta nota no se muestra porque parece datos, no texto.</p>
      </article>
    )
  }
  if (hiddenByModeration && !showModeratedPost) {
    const hiddenDecision = moderationDecisions.find(
      (decision) => decision.action === 'hide',
    )
    const labels: Record<string, string> = {
      blocked_user: 'cuenta bloqueada',
      muted_user: 'cuenta silenciada',
      muted_word: 'palabra silenciada',
      muted_hashtag: 'hashtag silenciado',
      unreadable_content: 'contenido ilegible',
      spam_hashtags: 'demasiados hashtags',
      spam_mentions: 'demasiadas menciones',
      spam_no_profile: 'cuenta sin perfil',
      country_hashtag_spam: 'más de tres países',
    }
    return (
      <article className="post is-moderated-placeholder">
        <p>
          Oculta por {hiddenDecision?.action === 'hide'
            ? labels[hiddenDecision.reason] ?? 'moderación'
            : 'moderación'}.
          {' '}
          <button onClick={() => setShowModeratedPost(true)} type="button">Mostrar</button>
        </p>
      </article>
    )
  }

  return (
    <article
      aria-labelledby={`post-${displayedEvent.id}-author`}
      className={articleClass}
      onClick={handleArticleClick}
      onKeyDown={(keyEvent) => {
        if (
          interactive &&
          keyEvent.target === keyEvent.currentTarget &&
          (keyEvent.key === 'Enter' || keyEvent.key === ' ')
        ) {
          keyEvent.preventDefault()
          openThread()
        }
      }}
      tabIndex={interactive ? 0 : undefined}
    >
      {embeddedRepost && (
        <div className="repost-attribution">
          <Repeat2 aria-hidden="true" size={14} />
          {reposterName} reposteó
        </div>
      )}
      <PostAvatar
        autoLoad={loadExternalImagesAutomatically}
        name={displayName}
        picture={picture}
      />
      <div className="post-main">
        <div className="post-topline">
          <div className="post-byline">
            <Link
              aria-label={`Ver perfil de ${displayName}`}
              className="post-author-link"
              id={`post-${displayedEvent.id}-author`}
              onClick={(click) => click.stopPropagation()}
              to={`/perfil/${displayedEvent.pubkey}`}
            >
              <strong>{displayName}</strong>
              <span>@{handle.replace(/^@/, '')}</span>
            </Link>
            {nip05Verified && (
              <span className="nip05-label" title="Nombre verificado para esta cuenta">
                <BadgeCheck aria-label="Nombre verificado" size={14} />
                {nip05}
              </span>
            )}
            <span aria-hidden="true">·</span>
            <time dateTime={createdAt} title={new Date(createdAt).toLocaleString('es')}>
              {formatRelativeTime(displayedEvent.created_at)}
            </time>
          </div>
          <ModerationMenu
            event={displayedEvent}
            onRequireAuth={onRequireAuth}
            pubkey={displayedEvent.pubkey}
          >
            {canDelete && (
              <button
                disabled={busyAction === 'delete'}
                onClick={() => void deletePost()}
                type="button"
              >
                Eliminar
              </button>
            )}
          </ModerationMenu>
        </div>
        {sensitiveDecision?.action === 'warn' && !showSensitivePost ? (
          <div className="sensitive-media-warning">
            <span>{sensitiveDecision.label}</span>
            <button
              onClick={(click) => {
                click.stopPropagation()
                setShowSensitivePost(true)
              }}
              type="button"
            >
              Mostrar publicación
            </button>
          </div>
        ) : (
          <div className="post-text">{body}</div>
        )}
        {images.length > 0 && !(
          sensitiveDecision?.action === 'warn' && !showSensitivePost
        ) && (
          unknownMediaDecision?.action === 'warn' && !showSensitiveImages ? (
            <div className="sensitive-media-warning">
              <span>{unknownMediaDecision.label}</span>
              <button
                onClick={(click) => {
                  click.stopPropagation()
                  setShowSensitiveImages(true)
                }}
                type="button"
              >
                Mostrar medios
              </button>
            </div>
          ) : (
            <div
              aria-label={`${images.length} ${images.length === 1 ? 'imagen adjunta' : 'imágenes adjuntas'}`}
              className={`post-images count-${Math.min(images.length, 4)}`}
            >
              {images.slice(0, 4).map((image, index) => (
                <PostImage
                  autoLoad={loadExternalImagesAutomatically}
                  image={image}
                  key={image.url}
                  onOpen={() => setLightboxIndex(index)}
                />
              ))}
            </div>
          )
        )}
        {lightboxIndex !== null && images[lightboxIndex] && (
          <ImageLightbox
            images={images.slice(0, 4)}
            initialIndex={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        )}
        {quoteId && depth === 0 && (
          <div className="quoted-post" onClick={(click) => click.stopPropagation()}>
            {quotedEvent ? (
              <Post
                depth={1}
                event={quotedEvent}
                interactive={false}
                onRequireAuth={onRequireAuth}
                profile={profiles[quotedEvent.pubkey]}
                profiles={profiles}
                referencedEvents={referencedEvents}
                moderationSurface={moderationSurface}
              />
            ) : (
              <span className="quoted-post-loading">Cargando la nota citada…</span>
            )}
          </div>
        )}
        {interactive && (
          <div aria-label="Acciones de la publicación" className="post-actions" role="group">
            <ActionButton
              count={engagements?.replies}
              className="is-reply"
              label="Responder"
              onClick={openReply}
            >
              <MessageCircle aria-hidden="true" size={17} strokeWidth={1.7} />
            </ActionButton>
            <div className="post-menu-wrap">
              <ActionButton
                active={alreadyReposted}
                busy={busyAction === 'repost'}
                count={repostCount}
                className="is-repost"
                label={alreadyReposted ? 'Deshacer repost' : 'Repostear o citar'}
                onClick={() => {
                  if (!requireAuthentication()) return
                  setRepostMenuOpen((open) => !open)
                }}
              >
                <Repeat2 aria-hidden="true" size={17} strokeWidth={1.7} />
              </ActionButton>
              {repostMenuOpen && (
                <div className="post-action-menu" onClick={(click) => click.stopPropagation()}>
                  <button
                    disabled={busyAction === 'repost'}
                    onClick={() => void toggleRepost()}
                    type="button"
                  >
                    {alreadyReposted ? 'Deshacer repost' : 'Repostear'}
                  </button>
                  <button disabled={busyAction === 'repost'} onClick={openQuote} type="button">
                    Citar
                  </button>
                </div>
              )}
            </div>
            <ActionButton
              active={alreadyLiked}
              busy={busyAction === 'like'}
              count={likeCount}
              className="is-like"
              label={alreadyLiked ? 'Quitar me gusta' : 'Me gusta'}
              onClick={() => void toggleLike()}
            >
              <Heart
                aria-hidden="true"
                fill={alreadyLiked ? 'currentColor' : 'none'}
                size={17}
                strokeWidth={1.7}
              />
            </ActionButton>
            <ActionButton className="is-share" label="Compartir" onClick={() => void sharePost()}>
              <Share aria-hidden="true" size={17} strokeWidth={1.7} />
            </ActionButton>
          </div>
        )}
        {actionError && (
          <p aria-live="assertive" className="post-action-error" onClick={(click) => click.stopPropagation()}>
            {actionError}
            {retryState && (
              <button onClick={() => void retryFailedAction()} type="button">
                Reintentar
              </button>
            )}
          </p>
        )}
        {actionNotice && (
          <p
            aria-live="polite"
            className="post-action-notice"
            onClick={(click) => click.stopPropagation()}
            role="status"
          >
            {actionNotice}
          </p>
        )}
      </div>
    </article>
  )
}

function PostImage({
  image,
  autoLoad,
  onOpen,
}: {
  image: RenderedImage
  autoLoad: boolean
  onOpen: () => void
}) {
  const [requested, setRequested] = useState(false)
  const [failed, setFailed] = useState(false)
  const aspectRatio =
    image.width && image.height ? `${image.width} / ${image.height}` : undefined
  if (failed) {
    return (
      <div
        aria-label="Imagen no disponible"
        className="post-media is-placeholder"
        role="img"
        style={{ aspectRatio }}
      >
        <span>Imagen no disponible</span>
      </div>
    )
  }
  if (!autoLoad && !requested) {
    return (
      <button
        aria-label="Tocar para cargar imagen"
        className="post-media is-placeholder"
        onClick={() => setRequested(true)}
        style={{ aspectRatio }}
        type="button"
      >
        <span>Tocar para cargar imagen</span>
      </button>
    )
  }
  return (
    <button
      aria-label={`Ampliar imagen: ${image.alt}`}
      className="post-media"
      onClick={(click) => {
        click.stopPropagation()
        onOpen()
      }}
      style={{ aspectRatio }}
      type="button"
    >
      <img
        alt={image.alt}
        loading="lazy"
        onError={() => setFailed(true)}
        referrerPolicy="no-referrer"
        src={image.url}
      />
    </button>
  )
}

function ImageLightbox({
  images,
  initialIndex,
  onClose,
}: {
  images: RenderedImage[]
  initialIndex: number
  onClose: () => void
}) {
  const [index, setIndex] = useState(initialIndex)
  const dialogRef = useRef<HTMLElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const current = images[index]

  useEffect(() => {
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeRef.current()
        return
      }
      if (event.key === 'ArrowLeft') {
        setIndex((currentIndex) => (currentIndex - 1 + images.length) % images.length)
        return
      }
      if (event.key === 'ArrowRight') {
        setIndex((currentIndex) => (currentIndex + 1) % images.length)
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) {
        event.preventDefault()
        dialogRef.current.focus()
      } else if (
        event.shiftKey &&
        document.activeElement === focusable[0]
      ) {
        event.preventDefault()
        focusable.at(-1)?.focus()
      } else if (
        !event.shiftKey &&
        document.activeElement === focusable.at(-1)
      ) {
        event.preventDefault()
        focusable[0].focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [images.length])

  if (!current) return null
  return createPortal(
    <div
      className="image-lightbox-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        aria-label="Visor de imágenes"
        aria-modal="true"
        className="image-lightbox"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <button
          aria-label="Cerrar visor de imágenes"
          className="image-lightbox-close"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" size={22} />
        </button>
        {images.length > 1 && (
          <button
            aria-label="Imagen anterior"
            className="image-lightbox-previous"
            onClick={() => setIndex((index - 1 + images.length) % images.length)}
            type="button"
          >
            <ChevronLeft aria-hidden="true" size={26} />
          </button>
        )}
        <img
          alt={current.alt}
          referrerPolicy="no-referrer"
          src={current.url}
        />
        <span className="image-lightbox-caption">
          {images.length > 1 ? `${index + 1} de ${images.length}` : current.alt}
        </span>
        {images.length > 1 && (
          <button
            aria-label="Imagen siguiente"
            className="image-lightbox-next"
            onClick={() => setIndex((index + 1) % images.length)}
            type="button"
          >
            <ChevronRight aria-hidden="true" size={26} />
          </button>
        )}
      </section>
    </div>,
    document.body,
  )
}
