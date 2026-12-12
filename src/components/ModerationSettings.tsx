import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useModerationCounters } from '../lib/moderation/stats'
import { useModerationStore } from '../store/moderationStore'
import { useAuthStore } from '../store/authStore'
import { usePrivacyPreferenceStore } from '../store/privacyPreferenceStore'
import { useMuteListSync } from '../hooks/useMuteListSync'
import {
  MODERATION_LIST_READ_QUORUM,
  MODERATION_LIST_LIMITS,
  MODERATION_SPAM_THRESHOLDS,
} from '../config/moderation'
import { supportsNip44 } from '../lib/moderation/muteList'
import { shortPublicId } from '../lib/display/publicId'

type EntryType = 'muted' | 'blocked' | 'word' | 'hashtag'

const entryLabels: Record<EntryType, string> = {
  muted: 'Cuenta silenciada',
  blocked: 'Cuenta bloqueada',
  word: 'Palabra silenciada',
  hashtag: 'Hashtag silenciado',
}

export function ModerationSettings() {
  const session = useAuthStore((state) => state.session)
  const moderation = useModerationStore()
  const hideUnreadableContent = usePrivacyPreferenceStore(
    (state) => state.hideUnreadableContent,
  )
  const setHideUnreadableContent = usePrivacyPreferenceStore(
    (state) => state.setHideUnreadableContent,
  )
  const sync = useMuteListSync()
  const counters = useModerationCounters()
  const [entryType, setEntryType] = useState<EntryType>('muted')
  const [entryValue, setEntryValue] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [publishing, setPublishing] = useState(false)

  function addEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = entryValue.trim()
    if (!value) return
    const store = useModerationStore.getState()
    if (entryType === 'muted' || entryType === 'blocked') {
      if (!/^[0-9a-f]{64}$/i.test(value)) {
        setError('Introduce la clave pública hexadecimal de 64 caracteres.')
        setNotice('')
        return
      }
      const normalizedPubkey = value.toLowerCase()
      if (entryType === 'muted') {
        if (
          store.mutedPubkeys.length >= MODERATION_LIST_LIMITS.entries &&
          !store.mutedPubkeys.includes(normalizedPubkey)
        ) {
          setError('La lista de cuentas silenciadas alcanzó el límite local de entradas.')
          setNotice('')
          return
        }
        store.addMutedPubkey(value)
      } else {
        if (
          store.blockedPubkeys.length >= MODERATION_LIST_LIMITS.entries &&
          !store.blockedPubkeys.includes(normalizedPubkey)
        ) {
          setError('La lista de cuentas bloqueadas alcanzó el límite local de entradas.')
          setNotice('')
          return
        }
        store.addBlockedPubkey(value)
      }
    } else if (entryType === 'word') {
      if (value.length > MODERATION_LIST_LIMITS.wordCharacters) {
        setError(`La palabra no puede superar ${MODERATION_LIST_LIMITS.wordCharacters} caracteres.`)
        setNotice('')
        return
      }
      if (
        store.mutedWords.length >= MODERATION_LIST_LIMITS.entries &&
        !store.mutedWords.includes(value.toLowerCase())
      ) {
        setError('La lista de palabras alcanzó el límite local de entradas.')
        setNotice('')
        return
      }
      store.addMutedWord(value)
    } else {
      const hashtag = value.replace(/^#+/, '').toLowerCase()
      if (
        !new RegExp(`^[\\p{L}\\p{N}_-]{1,${MODERATION_LIST_LIMITS.hashtagCharacters}}$`, 'u')
          .test(hashtag)
      ) {
        setError('Introduce un hashtag de hasta 64 letras, números, guiones o guiones bajos.')
        setNotice('')
        return
      }
      if (
        store.mutedHashtags.length >= MODERATION_LIST_LIMITS.entries &&
        !store.mutedHashtags.includes(hashtag)
      ) {
        setError('La lista de hashtags alcanzó el límite local de entradas.')
        setNotice('')
        return
      }
      store.addMutedHashtag(value)
    }
    setEntryValue('')
    setError('')
    setNotice(`${entryLabels[entryType]} añadida en este navegador.`)
  }

  async function publishList() {
    if (publishing) return
    setPublishing(true)
    setError('')
    setNotice('')
    try {
      const event = await sync.publishList()
      if (event) setNotice('Lista de moderación compartida con tus servidores.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo publicar la lista de moderación.')
    } finally {
      setPublishing(false)
    }
  }

  const readError = sync.error instanceof Error ? sync.error.message : ''
  const noSession = !session
  const nip44Supported = supportsNip44(session)

  return (
    <section aria-labelledby="moderation-settings-title" className="settings-section">
      <h2 id="moderation-settings-title">Moderación</h2>
      <p>
        Estas opciones solo cambian lo que ves en Cuak; no borran ni modifican publicaciones.
        Los silencios y bloqueos también se guardan en este navegador.
      </p>

      <p id="unreadable-content-description">
        Oculta notas que parecen ser contenido cifrado o datos binarios en texto.
      </p>
      <label className="settings-toggle">
        <input
          aria-describedby="unreadable-content-description"
          checked={hideUnreadableContent}
          onChange={(event) => setHideUnreadableContent(event.currentTarget.checked)}
          type="checkbox"
        />
        <span>Ocultar contenido ilegible</span>
      </label>

      <label className="settings-field" htmlFor="sensitive-content-mode">
        <span>Contenido marcado como sensible</span>
        <select
          id="sensitive-content-mode"
          onChange={(event) => {
            const value = event.currentTarget.value
            if (value === 'prompt' || value === 'show') moderation.setSensitiveContentMode(value)
          }}
          value={moderation.sensitiveContentMode}
        >
          <option value="prompt">Preguntar antes de mostrar</option>
          <option value="show">Mostrar siempre</option>
        </select>
      </label>

      <label className="settings-toggle">
        <input
          checked={moderation.hideUnknownMedia}
          onChange={(event) => moderation.setHideUnknownMedia(event.currentTarget.checked)}
          type="checkbox"
        />
        <span>Ocultar medios de cuentas que no sigo</span>
      </label>

      <h3 className="moderation-subtitle">Filtros de spam opcionales</h3>
      <p className="settings-footnote">
        El contador incluye notas cargadas y filtradas durante esta sesión; no contiene texto de las publicaciones.
      </p>
      <label className="settings-toggle moderation-count-row">
        <input
          checked={moderation.hideHashtagSpam}
          onChange={(event) => moderation.setSpamFilter('hashtags', event.currentTarget.checked)}
          type="checkbox"
        />
        <span>Ocultar notas con más de {MODERATION_SPAM_THRESHOLDS.hashtags} hashtags</span>
        <strong>{counters.spam_hashtags}</strong>
      </label>
      <label className="settings-toggle moderation-count-row">
        <input
          checked={moderation.hideUnknownMentionSpam}
          onChange={(event) => moderation.setSpamFilter('mentions', event.currentTarget.checked)}
          type="checkbox"
        />
        <span>Ocultar notas con más de {MODERATION_SPAM_THRESHOLDS.unknownMentions} menciones a cuentas que no sigo</span>
        <strong>{counters.spam_mentions}</strong>
      </label>
      <label className="settings-toggle moderation-count-row">
        <input
          checked={moderation.hideNoProfileSpam}
          onChange={(event) => moderation.setSpamFilter('noProfile', event.currentTarget.checked)}
          type="checkbox"
        />
        <span>Ocultar notas de cuentas sin perfil publicado</span>
        <strong>{counters.spam_no_profile}</strong>
      </label>
      <p className="settings-footnote">
        Esta sesión: países {counters.country_hashtag_spam}, contenido ilegible {counters.unreadable_content},
        blocklist {counters.cuak_rules}, bloqueados {counters.blocked_user}, silenciados {counters.muted_user},
        palabras {counters.muted_word}, hashtags silenciados {counters.muted_hashtag},
        contenido sensible {counters.sensitive_content}, medios desconocidos {counters.unknown_media}.
      </p>

      <h3 className="moderation-subtitle">Cuentas y términos</h3>
      <form className="relay-add-form" onSubmit={addEntry}>
        <label className="sr-only" htmlFor="moderation-entry-type">Tipo de entrada</label>
        <select
          id="moderation-entry-type"
          onChange={(event) => setEntryType(event.currentTarget.value as EntryType)}
          value={entryType}
        >
          <option value="muted">Silenciar cuenta</option>
          <option value="blocked">Bloquear cuenta</option>
          <option value="word">Silenciar palabra</option>
          <option value="hashtag">Silenciar hashtag</option>
        </select>
        <label className="sr-only" htmlFor="moderation-entry-value">Clave pública, palabra o hashtag</label>
        <input
          autoComplete="off"
          id="moderation-entry-value"
          onChange={(event) => setEntryValue(event.currentTarget.value)}
          placeholder={entryType === 'muted' || entryType === 'blocked' ? 'Clave pública hexadecimal' : 'Palabra o hashtag'}
          value={entryValue}
        />
        <button aria-label="Agregar regla de moderación" className="button-primary" type="submit">
          <Plus aria-hidden="true" size={18} />
          Agregar
        </button>
      </form>

      <ul aria-label="Cuentas silenciadas" className="moderation-entry-list">
        {moderation.mutedPubkeys.map((pubkey) => (
          <li key={`muted-${pubkey}`}>
            <span>Silenciada · {shortPublicId(pubkey)}</span>
            <button aria-label={`Quitar silencio a ${shortPublicId(pubkey)}`} className="relay-remove" onClick={() => moderation.removeMutedPubkey(pubkey)} type="button"><Trash2 aria-hidden="true" size={16} /></button>
          </li>
        ))}
        {moderation.blockedPubkeys.map((pubkey) => (
          <li key={`blocked-${pubkey}`}>
            <span>Bloqueada · {shortPublicId(pubkey)}</span>
            <button aria-label={`Desbloquear ${shortPublicId(pubkey)}`} className="relay-remove" onClick={() => moderation.removeBlockedPubkey(pubkey)} type="button"><Trash2 aria-hidden="true" size={16} /></button>
          </li>
        ))}
        {moderation.mutedWords.map((word) => (
          <li key={`word-${word}`}>
            <span>Palabra · {word}</span>
            <button aria-label={`Quitar palabra ${word}`} className="relay-remove" onClick={() => moderation.removeMutedWord(word)} type="button"><Trash2 aria-hidden="true" size={16} /></button>
          </li>
        ))}
        {moderation.mutedHashtags.map((tag) => (
          <li key={`tag-${tag}`}>
            <span>Hashtag · #{tag}</span>
            <button aria-label={`Quitar hashtag ${tag}`} className="relay-remove" onClick={() => moderation.removeMutedHashtag(tag)} type="button"><Trash2 aria-hidden="true" size={16} /></button>
          </li>
        ))}
      </ul>

      <h3 className="moderation-subtitle">Compartir lista entre dispositivos</h3>
      <p>
        La opción privada protege el contenido de la lista. La opción pública permite que otras
        personas vean tus cuentas, palabras y hashtags silenciados. «Solo local» no la comparte.
      </p>
      <label className="settings-field" htmlFor="moderation-sync-mode">
        <span>Privacidad de la lista</span>
        <select
          id="moderation-sync-mode"
          onChange={(event) => {
            const value = event.currentTarget.value
            if (value === 'encrypted' || value === 'public' || value === 'local') {
              moderation.setSyncMode(value)
            }
          }}
          value={moderation.syncMode}
        >
          <option value="encrypted">Privada y protegida</option>
          <option value="public">Pública (requiere confirmación)</option>
          <option value="local">Solo local</option>
        </select>
      </label>
      {noSession && (
        <p className="settings-message">
          Sin sesión, las reglas se aplican y guardan localmente. Inicia sesión para leer o publicar kind 10000.
          <button onClick={() => useAuthStore.setState({ readOnly: false })} type="button">Iniciar sesión</button>
        </p>
      )}
      {session && !nip44Supported && (
        <p className="settings-message is-error" role="status">
          Este método de acceso no permite proteger la lista para compartirla. Puedes elegir una lista pública o
          elegir «Solo local» para no publicar silencios ni bloqueos.
        </p>
      )}
      {session && sync.isPending && <p role="status">Leyendo tu lista desde los servidores…</p>}
      {session && sync.isError && (
        <p className="settings-message is-error" role="alert">
          {readError || 'No se pudo leer tu lista.'}
          <button onClick={() => void sync.refetch()} type="button">Reintentar</button>
        </p>
      )}
      {session && sync.data?.unreadablePrivateContent && (
        <p className="settings-message is-error" role="status">
          Este método de acceso no puede abrir la lista privada existente. Puedes usar «Solo local» o
          cambiar a pública; publicar en modo público reemplazará el contenido privado que no se pudo leer.
        </p>
      )}
      {session && !sync.isError && (
        <button
          className="button-primary"
          disabled={publishing || moderation.syncMode === 'local'}
          onClick={() => void publishList()}
          type="button"
        >
          {publishing ? 'Publicando…' : 'Publicar lista de moderación'}
        </button>
      )}
      {error && <p className="settings-message is-error" role="alert">{error}</p>}
      {notice && <p className="settings-message" role="status">{notice}</p>}
      <p className="settings-footnote">
        Antes de publicar se consulta el kind 10000 más reciente y se requieren {MODERATION_LIST_READ_QUORUM} respuestas EOSE.
        Se conserva el contenido y las etiquetas desconocidas que se puedan leer.
      </p>
    </section>
  )
}
