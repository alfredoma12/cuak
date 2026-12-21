import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { decode, neventEncode, npubEncode } from 'nostr-tools/nip19'
import type { Event, EventTemplate, VerifiedEvent } from 'nostr-tools/pure'
import { Image, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { AuthenticationRequiredError, useNostrPublish } from '../hooks/useNostrPublish'
import { forgetLocallyPublishedEvent, markLocallyPublishedEvent } from '../hooks/useFeed'
import { isRootPost } from '../lib/nostr/validation'
import type { ThreadData } from '../lib/nostr/events'
import { prependFeedEvents, removeFeedEvent, updateProfileFeedCache } from '../lib/nostr/feedCache'
import { saveLocalProfileEvent } from '../lib/nostr/localProfileEvents'
import { PublishFailure } from '../lib/nostr/publish'
import { useComposerStore, type ComposerIntent } from '../store/composerStore'
import { useMentionStore } from '../store/mentionStore'
import { useAuthStore } from '../store/authStore'
import { useRelayStore } from '../store/relayStore'
import { useImageUploads } from '../hooks/useImageUploads'
import { Post, PostAvatar } from './Post'
import { useProfiles } from '../hooks/useProfiles'
import { useImagePreferenceStore } from '../store/imagePreferenceStore'
import {
  COUNTRY_HASHTAGS,
  countryCodesInText,
  extractHashtagTags,
  createPublicNoteTemplate,
  toggleCountryHashtag,
} from '../lib/nostr/countryTags'
import { useCountryPreferenceStore } from '../store/countryPreferenceStore'
import { shortPublicId } from '../lib/display/publicId'
import { getProfileDisplayName, sanitizeProfileName } from '../lib/display/profileText'
import { Avatar } from './Avatar'

const MAX_NOTE_LENGTH = 500

function sortedEvents(events: Event[]) {
  const unique = new Map(events.map((event) => [event.id, event]))
  return [...unique.values()].sort(
    (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
  )
}

function updateOptimisticCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  relays: string[],
  intent: ComposerIntent,
  event: VerifiedEvent,
  add: boolean,
) {
  if (event.kind === 1 && isRootPost(event)) {
    if (add) markLocallyPublishedEvent(event.id)
    else forgetLocallyPublishedEvent(event.id)
    if (add) prependFeedEvents(queryClient, relays, [event])
    else removeFeedEvent(queryClient, relays, event.id)
  }
  if (event.kind === 1) {
    updateProfileFeedCache(queryClient, relays, event.pubkey, event, add)
  }

  if (intent.kind === 'reply') {
    queryClient.setQueriesData<ThreadData>(
      { queryKey: ['nostr-thread'] },
      (current) => {
        if (!current || current.target.id !== intent.event.id) return current
        return {
          ...current,
          replies: add
            ? sortedEvents([...current.replies, event]).reverse()
            : current.replies.filter((reply) => reply.id !== event.id),
        }
      },
    )
  }
}

function tagsForText(content: string): string[][] {
  const tags: string[][] = extractHashtagTags(content)

  const pubkeys = new Set<string>()
  for (const match of content.matchAll(/nostr:(npub1[0-9a-z]+|nprofile1[0-9a-z]+)/gi)) {
    try {
      const pointer = decode(match[1])
      if (pointer.type === 'npub') pubkeys.add(pointer.data)
      else if (pointer.type === 'nprofile') pubkeys.add(pointer.data.pubkey)
    } catch {
      continue
    }
  }
  for (const pubkey of pubkeys) tags.push(['p', pubkey])
  return tags
}

function tagsForReply(event: Event): string[][] {
  const eTags = event.tags.filter(
    (tag) => tag[0] === 'e' && tag[1] && tag[3] !== 'mention',
  )
  const rootId = eTags.find((tag) => tag[3] === 'root')?.[1] ?? eTags[0]?.[1] ?? event.id
  const pubkeys = new Set(
    event.tags.filter((tag) => tag[0] === 'p' && tag[1]).map((tag) => tag[1]),
  )
  pubkeys.add(event.pubkey)
  return [
    ['e', rootId, '', 'root'],
    ['e', event.id, '', 'reply'],
    ...[...pubkeys].map((pubkey) => ['p', pubkey]),
  ]
}

function mentionMatch(value: string, caret: number) {
  const beforeCaret = value.slice(0, caret)
  const match = /(?:^|\s)@([\p{L}\p{N}_.-]*)$/u.exec(beforeCaret)
  if (!match) return null
  const leadingSpace = match[0].length - match[1].length - 1
  return {
    query: match[1].toLocaleLowerCase(),
    start: caret - match[0].length + leadingSpace,
    end: caret,
  }
}

export function PostComposer({
  intent,
  modal = false,
  hideOnMobile = false,
  onClose,
  onRequireAuth,
  onFocusChange,
  onAttachmentsChange,
}: {
  intent: ComposerIntent
  modal?: boolean
  hideOnMobile?: boolean
  onClose?: (afterPublish?: boolean) => void
  onRequireAuth: () => void
  onFocusChange?: (focused: boolean) => void
  onAttachmentsChange?: (hasAttachments: boolean) => void
}) {
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const ownProfiles = useProfiles(session ? [session.pubkey] : [])
  const loadExternalImagesAutomatically = useImagePreferenceStore(
    (state) => state.loadExternalImagesAutomatically,
  )
  const relays = useRelayStore((state) => state.readRelays)
  const draft = useComposerStore((state) => state.draft)
  const setDraft = useComposerStore((state) => state.setDraft)
  const myCountry = useCountryPreferenceStore((state) => state.myCountry)
  const candidates = useMentionStore((state) => state.candidates)
  const { publish, retry } = useNostrPublish()
  const uploads = useImageUploads()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const [mentionRange, setMentionRange] = useState<ReturnType<typeof mentionMatch>>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [failedEvent, setFailedEvent] = useState<VerifiedEvent | null>(null)
  const [busy, setBusy] = useState(false)
  const [sensitive, setSensitive] = useState(false)
  const quoteUri = useMemo(
    () =>
      intent.kind === 'quote'
        ? `nostr:${neventEncode({
            id: intent.event.id,
            author: intent.event.pubkey,
            relays,
          })}`
        : '',
    [intent, relays],
  )
  useEffect(() => {
    onAttachmentsChange?.(uploads.postItems.length > 0)
  }, [onAttachmentsChange, uploads.postItems.length])
  const contentWithoutImages =
    intent.kind === 'quote'
      ? `${draft}${draft ? '\n\n' : ''}${quoteUri}`
      : draft
  const uploadedImages = uploads.postItems.flatMap((item) =>
    item.uploaded ? [{ item, image: item.uploaded }] : [],
  )
  const content = [
    contentWithoutImages,
    ...uploadedImages.map(({ image }) => image.url),
  ]
    .filter(Boolean)
    .join('\n\n')
  const imetaTags = uploadedImages.map(({ item, image }) => [
    'imeta',
    `url ${image.url}`,
    `m ${image.mime}`,
    `x ${image.sha256}`,
    `dim ${image.width}x${image.height}`,
    ...(item.alt.trim() ? [`alt ${item.alt.trim()}`] : []),
  ])
  const tags = useMemo(() => {
    let result: string[][]
    if (intent.kind === 'reply') {
      result = [...tagsForReply(intent.event), ...tagsForText(content)]
    } else if (intent.kind === 'quote') {
      result = [
        ['q', intent.event.id, '', intent.event.pubkey],
        ['p', intent.event.pubkey],
        ...tagsForText(content),
      ]
    } else {
      result = tagsForText(content)
    }
    return [
      ...result,
      ...imetaTags,
      ...(sensitive ? [['content-warning']] : []),
    ]
  }, [content, imetaTags, intent, sensitive])
  const suggestions = useMemo(() => {
    if (!mentionRange) return []
    return candidates
      .filter((candidate) =>
        `${candidate.name} ${candidate.npub}`
          .toLocaleLowerCase()
          .includes(mentionRange.query),
      )
      .slice(0, 5)
  }, [candidates, mentionRange])
  const suggestionProfiles = useProfiles(suggestions.map((candidate) => candidate.pubkey))

  function applyOptimistic(event: VerifiedEvent) {
    updateOptimisticCaches(queryClient, relays, intent, event, true)
  }

  function rollbackOptimistic(event: VerifiedEvent) {
    updateOptimisticCaches(queryClient, relays, intent, event, false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      !content.trim() ||
      draft.length > MAX_NOTE_LENGTH ||
      busy ||
      uploads.isBusy ||
      uploads.hasIncomplete
    ) return
    setError('')
    setNotice('')
    setFailedEvent(null)
    setBusy(true)
    const template: EventTemplate = createPublicNoteTemplate(
      content,
      tags,
      Math.floor(Date.now() / 1000),
    )
    try {
      const published = await publish(template, {
        onOptimistic: applyOptimistic,
        onRollback: rollbackOptimistic,
        onWarning: setNotice,
      })
      if (!saveLocalProfileEvent(published)) {
        setNotice('Publicación enviada. No se pudo guardar una copia local; se consultará desde los relays.')
      }
      setDraft('')
      setSensitive(false)
      uploads.clear()
      if (modal) onClose?.(true)
    } catch (reason) {
      if (reason instanceof AuthenticationRequiredError) {
        onRequireAuth()
      } else {
        if (reason instanceof PublishFailure) setFailedEvent(reason.event)
        setError(
          reason instanceof Error ? reason.message : 'No se pudo publicar la nota.',
        )
      }
    } finally {
      setBusy(false)
    }
  }

  function addImageFiles(files: FileList | File[]) {
    if (!session) {
      onRequireAuth()
      return
    }
    void uploads.addFiles(files, 'post')
  }

  async function retryFailedPublication() {
    if (!failedEvent || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const published = await retry(failedEvent, {
        onOptimistic: applyOptimistic,
        onRollback: rollbackOptimistic,
        onWarning: setNotice,
      })
      if (!saveLocalProfileEvent(published)) {
        setNotice('Publicación enviada. No se pudo guardar una copia local; se consultará desde los relays.')
      }
      setFailedEvent(null)
      setDraft('')
      setSensitive(false)
      uploads.clear()
      if (modal) onClose?.(true)
    } catch (reason) {
      if (reason instanceof AuthenticationRequiredError) onRequireAuth()
      else setError(reason instanceof Error ? reason.message : 'No se pudo reintentar.')
    } finally {
      setBusy(false)
    }
  }

  function insertMention(candidate: (typeof candidates)[number]) {
    if (!mentionRange) return
    const mention = `nostr:${npubEncode(candidate.pubkey)} `
    const next =
      draft.slice(0, mentionRange.start) + mention + draft.slice(mentionRange.end)
    setDraft(next)
    setMentionRange(null)
    requestAnimationFrame(() => {
      const textarea = textareaRef.current
      if (!textarea) return
      const position = mentionRange.start + mention.length
      textarea.focus()
      textarea.setSelectionRange(position, position)
    })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  const remaining = MAX_NOTE_LENGTH - draft.length
  const usedCountryCodes = countryCodesInText(draft)
  const hasPrimaryTag = (primary: string) =>
    new RegExp(
      `(^|[^\\p{L}\\p{N}_#])#${primary}(?=$|[^\\p{L}\\p{N}_-])`,
      'iu',
    ).test(draft)
  const countryChips = [...COUNTRY_HASHTAGS]
    .sort((a, b) => Number(b.code === myCountry) - Number(a.code === myCountry))
    .filter((country) =>
      usedCountryCodes.size === 0 || hasPrimaryTag(country.primary),
    )
  const hasCuakTag = /(^|[^\p{L}\p{N}_#])#cuak(?=$|[^\p{L}\p{N}_-])/iu.test(draft)
  const ownProfile = session ? ownProfiles.data?.[session.pubkey] : undefined
  const ownPicture = typeof ownProfile?.picture === 'string' ? ownProfile.picture : ''
  const ownDisplayName = session
    ? getProfileDisplayName(ownProfile, session.pubkey)
    : '?'

  function toggleCountryChip(primary: string) {
    const acknowledgementKey = 'cuak-country-hashtag-warning-v1'
    let acknowledged = false
    try {
      acknowledged = Boolean(localStorage.getItem(acknowledgementKey))
    } catch {
      acknowledged = false
    }
    if (!acknowledged) {
      if (!window.confirm(
        'El hashtag es público y no se puede borrar. Si temes represalias, no lo uses. ¿Quieres añadirlo?',
      )) return
      try {
        localStorage.setItem(acknowledgementKey, 'true')
      } catch {
        // The confirmation still protects the user when storage is unavailable.
      }
    }
    setDraft(toggleCountryHashtag(draft, primary))
  }

  function renderCountryHashtagControls(compact = false) {
    return (
      <div
        aria-label="Hashtags opcionales"
        className={`country-hashtag-suggestions${compact ? ' is-compact' : ''}`}
      >
        <div className="country-hashtag-suggestion-heading">
          <span>Añadir hashtag de país (opcional)</span>
          <button
            aria-label={`${hasCuakTag ? 'Quitar' : 'Añadir'} hashtag #cuak`}
            aria-pressed={hasCuakTag}
            className={`country-hashtag-chip${hasCuakTag ? ' is-selected' : ''}`}
            onClick={() => setDraft(toggleCountryHashtag(draft, 'cuak'))}
            type="button"
          >
            #cuak
          </button>
        </div>
        {countryChips.length > 0 && (
          <div aria-label="Hashtags de país disponibles" className="country-hashtag-chips">
            {countryChips.map((country) => {
              const selected = hasPrimaryTag(country.primary)
              return (
                <button
                  aria-label={`${selected ? 'Quitar' : 'Añadir'} hashtag #${country.primary}`}
                  aria-pressed={selected}
                  className={`country-hashtag-chip${selected ? ' is-selected' : ''}`}
                  key={country.code}
                  onClick={() => toggleCountryChip(country.primary)}
                  type="button"
                >
                  {country.name}
                </button>
              )
            })}
            {usedCountryCodes.size > 3 && (
              <p className="composer-country-warning" role="status">
                Más de 3 países puede ocultar tu nota para otros usuarios
              </p>
            )}
          </div>
        )}
        {usedCountryCodes.size > 3 && (
          <p className="settings-message" role="status">
            Más de 3 países puede ocultar tu nota para otros usuarios
          </p>
        )}
      </div>
    )
  }

  return (
    <form
      aria-label={intent.kind === 'reply' ? 'Responder a la nota' : 'Compositor de publicaciones'}
      className={`post-composer${modal ? ' is-modal-composer' : ''}${modal && intent.kind === 'note' ? ' has-country-hashtags' : ''}${hideOnMobile ? ' is-hidden-on-mobile' : ''}`}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        addImageFiles(event.dataTransfer.files)
      }}
      onPaste={(event) => {
        const files = Array.from(event.clipboardData.items)
          .filter((item) => item.kind === 'file')
          .map((item) => item.getAsFile())
          .filter((file): file is File => file !== null)
        if (files.length > 0) {
          event.preventDefault()
          addImageFiles(files)
        }
      }}
      onSubmit={submit}
    >
      <input
        accept="image/jpeg,image/png,image/webp,image/gif"
        aria-label="Seleccionar imágenes"
        className="sr-only"
        multiple
        onChange={(event) => {
          if (event.currentTarget.files) addImageFiles(event.currentTarget.files)
          event.currentTarget.value = ''
        }}
        ref={imageInputRef}
        type="file"
      />
      {modal && (
        <div className="composer-modal-heading">
          <button
            aria-label="Cerrar compositor"
            className="composer-modal-close"
            onClick={() => onClose?.()}
            type="button"
          >
            <X aria-hidden="true" size={19} />
          </button>
          <strong>
            {intent.kind === 'reply'
              ? 'Responder'
              : intent.kind === 'quote'
                ? 'Citar'
                : 'Publicar'}
          </strong>
          <span className="composer-modal-heading-spacer" />
          <button
            className="button-primary composer-modal-publish"
            disabled={!content.trim() || remaining < 0 || busy || uploads.isBusy || uploads.hasIncomplete}
            type="submit"
          >
            {uploads.isBusy ? 'Subiendo…' : busy ? 'Publicando…' : 'Publicar'}
          </button>
        </div>
      )}
      {intent.kind !== 'note' && (
        <div className="composer-context">
          <Post
            event={intent.event}
            interactive={false}
            profile={undefined}
            profiles={{}}
            referencedEvents={{}}
          />
        </div>
      )}
      <div className="composer-editor">
        <PostAvatar
          autoLoad={loadExternalImagesAutomatically}
          className="avatar composer-avatar"
          name={ownDisplayName}
          picture={ownPicture}
        />
        <div className="composer-content">
          <label className="sr-only" htmlFor={modal ? 'modal-composer-text' : 'inline-composer-text'}>
            ¿Qué está pasando?
          </label>
          <textarea
            autoFocus={modal}
            id={modal ? 'modal-composer-text' : 'inline-composer-text'}
            maxLength={MAX_NOTE_LENGTH}
            onChange={(change) => {
              const next = change.currentTarget.value
              setDraft(next)
              setMentionRange(mentionMatch(next, change.currentTarget.selectionStart))
            }}
            onClick={() => {
              if (!session) onRequireAuth()
            }}
            onFocus={() => onFocusChange?.(true)}
            onBlur={() => onFocusChange?.(false)}
            onKeyDown={handleKeyDown}
            placeholder={intent.kind === 'reply' ? 'Escribe tu respuesta' : '¿Qué está pasando?'}
            readOnly={!session}
            ref={textareaRef}
            rows={3}
            value={draft}
          />
          {suggestions.length > 0 && (
            <ul aria-label="Menciones sugeridas" className="mention-suggestions" role="listbox">
              {suggestions.map((candidate) => {
                const profile = suggestionProfiles.data?.[candidate.pubkey]
                const fallbackProfile = {
                  name: sanitizeProfileName(candidate.name),
                }
                const displayName = getProfileDisplayName(
                  profile ?? fallbackProfile,
                  candidate.pubkey,
                )
                const picture = typeof profile?.picture === 'string' ? profile.picture : ''
                return (
                  <li key={candidate.pubkey}>
                  <Avatar
                    className="avatar mention-avatar"
                    name={displayName}
                    picture={picture}
                  />
                  <button
                    onMouseDown={(mouseEvent) => mouseEvent.preventDefault()}
                    onClick={() => insertMention(candidate)}
                    role="option"
                    type="button"
                  >
                    <strong className="profile-name-truncate">{displayName}</strong>
                    <span>{shortPublicId(candidate.pubkey)}</span>
                  </button>
                  </li>
                )
              })}
            </ul>
          )}
          {intent.kind === 'quote' && (
            <div className="quote-reference-note">Se añadirá la referencia verificable a esta nota.</div>
          )}
          {intent.kind === 'note' && !modal && renderCountryHashtagControls()}
          {intent.kind === 'note' && modal && (
            <div className="composer-modal-country-desktop">
              {renderCountryHashtagControls()}
            </div>
          )}
          {uploads.postItems.length > 0 && (
            <div aria-label="Imágenes adjuntas" className="composer-attachments">
              {uploads.postItems.map((item) => (
                <div className="composer-attachment" key={item.id}>
                  {item.previewUrl ? (
                    <img alt={item.alt || item.name} src={item.previewUrl} />
                  ) : (
                    <span aria-label="Procesando imagen" className="composer-attachment-processing" />
                  )}
                  <button
                    aria-label={`Quitar ${item.name}`}
                    className="composer-attachment-remove"
                    onClick={() => uploads.remove(item.id)}
                    type="button"
                  >
                    <X aria-hidden="true" size={15} />
                  </button>
                  {item.status === 'uploading' && (
                    <div className="composer-upload-progress">
                      <progress
                        aria-label={`Subiendo ${item.name}`}
                        max={100}
                        value={item.progress}
                      />
                      <button onClick={() => uploads.remove(item.id)} type="button">Cancelar</button>
                    </div>
                  )}
                  {item.status === 'processing' && (
                    <span className="composer-attachment-state" role="status">Procesando…</span>
                  )}
                  {item.status === 'ready' && (
                    <label className="composer-attachment-alt">
                      <span className="sr-only">Texto alternativo para {item.name}</span>
                      <input
                        onChange={(change) => uploads.updateAlt(item.id, change.currentTarget.value)}
                        placeholder="Texto alternativo (opcional)"
                        value={item.alt}
                      />
                    </label>
                  )}
                  {item.error && (
                    <span className="composer-attachment-error" role="alert">
                      {item.error}
                      {item.processed && (
                        <button onClick={() => uploads.retry(item.id)} type="button">Reintentar</button>
                      )}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="composer-bottom">
            {intent.kind === 'note' && modal && (
              <div className="composer-modal-country-mobile">
                {renderCountryHashtagControls(true)}
              </div>
            )}
            <div aria-label="Adjuntos" className="composer-tools">
              <button
                aria-label="Añadir imágenes"
                disabled={uploads.postItems.length >= 4}
                onClick={() => imageInputRef.current?.click()}
                title={uploads.postItems.length >= 4 ? 'Máximo 4 imágenes por nota' : 'Añadir imágenes'}
                type="button"
              >
                <Image aria-hidden="true" size={17} />
              </button>
              <label className="composer-sensitive-toggle">
                <input
                  checked={sensitive}
                  onChange={(change) => setSensitive(change.currentTarget.checked)}
                  type="checkbox"
                />
                <span>Contenido sensible</span>
              </label>
            </div>
            <div className="composer-submit-group">
              <span
                aria-live="polite"
                className={`composer-char-count${remaining < 0 ? ' is-over-limit' : ''}`}
              >
                {draft.length}/{MAX_NOTE_LENGTH}
              </span>
              <button
                className="button-primary composer-submit"
                disabled={!content.trim() || remaining < 0 || busy || uploads.isBusy || uploads.hasIncomplete}
                type="submit"
              >
                {uploads.isBusy ? 'Subiendo imágenes…' : busy ? 'Publicando…' : 'Publicar'}
              </button>
            </div>
          </div>
          {uploads.selectionError && (
            <p className="composer-error" role="alert">{uploads.selectionError}</p>
          )}
          {error && (
            <p className="composer-error" role="alert">
              {error}
              {failedEvent && (
                <button onClick={() => void retryFailedPublication()} type="button">
                  Reintentar
                </button>
              )}
              {notice && <p className="post-action-notice" role="status">{notice}</p>}
            </p>
          )}
          <p className="composer-shortcut">Ctrl/Cmd + Enter para publicar</p>
        </div>
      </div>
    </form>
  )
}
