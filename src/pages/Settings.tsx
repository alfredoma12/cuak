import { useEffect, useState, type FormEvent } from 'react'
import { CircleCheck, CircleX, LoaderCircle, Plus, Trash2 } from 'lucide-react'
import {
  useRelayStatusStore,
  useRelayStore,
  type RelayConnectionState,
} from '../store/relayStore'
import { useImagePreferenceStore } from '../store/imagePreferenceStore'
import { useAuthStore } from '../store/authStore'
import { normalizePublicRelayUrl, useNip65RelayList } from '../lib/nostr/nip65'
import { normalizeRelayUrl } from '../lib/nostr/relayUrl'
import { useNostrPublish } from '../hooks/useNostrPublish'
import { useQueryClient } from '@tanstack/react-query'
import type { EventTemplate } from 'nostr-tools/pure'
import { usePrivacyPreferenceStore } from '../store/privacyPreferenceStore'
import { useNotificationPreferenceStore } from '../store/notificationPreferenceStore'
import { useMediaServerStore } from '../store/mediaServerStore'
import type { MediaServerProtocol } from '../lib/media/types'
import { ModerationSettings } from '../components/ModerationSettings'
import { Link } from 'react-router-dom'
import { COUNTRY_HASHTAGS } from '../lib/nostr/countryTags'
import { useCountryPreferenceStore } from '../store/countryPreferenceStore'
import { FeedbackLink } from '../components/FeedbackLink'
import {
  deleteRememberedPrivateKey,
  saveRememberedPrivateKey,
  setRemoteSessionPersistence,
} from '../lib/auth/sessionPersistence'
import {
  getPersistentStorageStatus,
  requestPersistentStorage,
  type PersistentStorageStatus,
} from '../lib/storage/persistentStorage'
import {
  useSessionPreferenceStore,
  type InactivityTimeout,
} from '../store/sessionPreferenceStore'
import { InstallAppButton } from '../components/PwaInstall'
import { PublicIdCopy } from '../components/PublicIdCopy'
import { useTwaMode } from '../hooks/useTwaMode'
import { DownloadAccess } from '../components/DownloadAccess'
import { getCurrentDevicePlatform } from '../lib/platform/downloadAccess'
import packageMetadata from '../../package.json'

const stateLabels: Record<RelayConnectionState, string> = {
  connected: 'Conectado',
  connecting: 'Conectando',
  retrying: 'Reintentando',
  unavailable: 'No disponible',
}

export function Settings() {
  const isTwa = useTwaMode()
  const relays = useRelayStore((state) => state.relays)
  const readRelays = useRelayStore((state) => state.readRelays)
  const writeRelays = useRelayStore((state) => state.writeRelays)
  const session = useAuthStore((state) => state.session)
  const relayList = useNip65RelayList(session?.pubkey, relays)
  const { publish } = useNostrPublish()
  const queryClient = useQueryClient()
  const addRelay = useRelayStore((state) => state.addRelay)
  const removeRelay = useRelayStore((state) => state.removeRelay)
  const statuses = useRelayStatusStore((state) => state.statuses)
  const loadExternalImagesAutomatically = useImagePreferenceStore(
    (state) => state.loadExternalImagesAutomatically,
  )
  const setLoadExternalImagesAutomatically = useImagePreferenceStore(
    (state) => state.setLoadExternalImagesAutomatically,
  )
  const verifyNip05Automatically = usePrivacyPreferenceStore(
    (state) => state.verifyNip05Automatically,
  )
  const setVerifyNip05Automatically = usePrivacyPreferenceStore(
    (state) => state.setVerifyNip05Automatically,
  )
  const systemNotificationsEnabled = useNotificationPreferenceStore(
    (state) => state.systemNotificationsEnabled,
  )
  const setSystemNotificationsEnabled = useNotificationPreferenceStore(
    (state) => state.setSystemNotificationsEnabled,
  )
  const trendLanguage = usePrivacyPreferenceStore((state) => state.trendLanguage)
  const setTrendLanguage = usePrivacyPreferenceStore((state) => state.setTrendLanguage)
  const myCountry = useCountryPreferenceStore((state) => state.myCountry)
  const setMyCountry = useCountryPreferenceStore((state) => state.setMyCountry)
  const keepSessionOnDevice = useSessionPreferenceStore(
    (state) => state.keepSessionOnDevice,
  )
  const setKeepSessionOnDevice = useSessionPreferenceStore(
    (state) => state.setKeepSessionOnDevice,
  )
  const inactivityTimeout = useSessionPreferenceStore(
    (state) => state.inactivityTimeout,
  )
  const setInactivityTimeout = useSessionPreferenceStore(
    (state) => state.setInactivityTimeout,
  )
  const mediaServers = useMediaServerStore((state) => state.servers)
  const addMediaServer = useMediaServerStore((state) => state.addServer)
  const removeMediaServer = useMediaServerStore((state) => state.removeServer)
  const [relayInput, setRelayInput] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [relayListBusy, setRelayListBusy] = useState(false)
  const [mediaProtocol, setMediaProtocol] = useState<MediaServerProtocol>('blossom')
  const [mediaServerInput, setMediaServerInput] = useState('')
  const [mediaServerError, setMediaServerError] = useState('')
  const [sessionPreferenceError, setSessionPreferenceError] = useState('')
  const [sessionPreferenceNotice, setSessionPreferenceNotice] = useState('')
  const [notificationPreferenceError, setNotificationPreferenceError] = useState('')
  const [persistentStorageStatus, setPersistentStorageStatus] = useState<
    PersistentStorageStatus | 'checking'
  >('checking')

  useEffect(() => {
    let active = true
    void getPersistentStorageStatus()
      .then((status) => {
        if (active) setPersistentStorageStatus(status)
      })
      .catch((reason: unknown) => {
        if (active) {
          setSessionPreferenceError(
            reason instanceof Error
              ? `No se pudo consultar el almacenamiento persistente: ${reason.message}`
              : 'No se pudo consultar el almacenamiento persistente.',
          )
        }
      })
    return () => {
      active = false
    }
  }, [])

  async function updateRememberedSession(enabled: boolean) {
    setSessionPreferenceError('')
    setSessionPreferenceNotice('')
    try {
      if (enabled) {
        if (!session) {
          throw new Error('Inicia sesión antes de activar esta opción.')
        }
        let storageStatus: PersistentStorageStatus = 'unsupported'
        let persistenceWarning = ''
        try {
          storageStatus = await requestPersistentStorage()
        } catch (reason) {
          storageStatus = 'not-granted'
          persistenceWarning =
            `No se pudo solicitar almacenamiento persistente: ${reason instanceof Error ? reason.message : 'error desconocido'}.`
        }
        setPersistentStorageStatus(storageStatus)
        if (session.privateKey) {
          await saveRememberedPrivateKey(session.pubkey, session.privateKey)
          await setRemoteSessionPersistence(false)
        } else if (
          session.method === 'nip46' &&
          session.bunkerClientKey &&
          session.bunkerConnection
        ) {
          await deleteRememberedPrivateKey()
          await setRemoteSessionPersistence(true, {
            uri: session.bunkerConnection.uri,
            pubkey: session.pubkey,
            relays: session.bunkerRelays ?? [],
            clientKey: Array.from(session.bunkerClientKey),
            bunkerPointer: session.bunkerConnection.bunkerPointer,
          })
        } else {
          throw new Error('Esta opción requiere una cuenta local o una conexión NIP-46 activa.')
        }
        setKeepSessionOnDevice(true)
        setSessionPreferenceNotice(
          persistenceWarning ||
            (storageStatus === 'granted'
              ? 'Almacenamiento persistente concedido. Cualquiera con acceso a este dispositivo podrá usar tu cuenta.'
              : 'No se concedió almacenamiento persistente; el sistema podría borrar los datos. Cualquiera con acceso a este dispositivo podrá usar tu cuenta.'),
        )
      } else {
        await Promise.all([
          deleteRememberedPrivateKey(),
          setRemoteSessionPersistence(false),
        ])
        setKeepSessionOnDevice(false)
        setSessionPreferenceNotice('Se quitó el acceso guardado en este dispositivo.')
      }
    } catch (reason) {
      let cleanupMessage = ''
      if (enabled) {
        try {
          await Promise.all([
            deleteRememberedPrivateKey(),
            setRemoteSessionPersistence(false),
          ])
        } catch (cleanupError) {
          cleanupMessage = cleanupError instanceof Error
            ? ` No se pudo borrar el acceso parcial: ${cleanupError.message}`
            : ' No se pudo borrar el acceso parcial.'
        }
      }
      setSessionPreferenceError(
        `${reason instanceof Error ? reason.message : 'No se pudo actualizar esta opción.'}${cleanupMessage}`,
      )
      return
    }
  }

  useEffect(() => {
    if (verifyNip05Automatically) return
    void queryClient.cancelQueries({ queryKey: ['nip05-verification'] })
    void queryClient.cancelQueries({ queryKey: ['nip05-resolution'] })
  }, [queryClient, verifyNip05Automatically])

  function handleAddRelay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      addRelay(relayInput)
      setRelayInput('')
      setError('')
      setNotice('Servidor agregado. Intentando conectar…')
    } catch (reason) {
      setNotice('')
      setError(
        reason instanceof Error ? reason.message : 'No se pudo agregar el servidor.',
      )
    }

  }

  async function publishRelayList() {
    if (!session) {
      useAuthStore.setState({ readOnly: false })
      return
    }
    if (relayListBusy) return
    setRelayListBusy(true)
    setError('')
    setNotice('')
    try {
      const current = await relayList.refetch()
      if (current.isError || !current.data) {
        throw new Error('No se pudo leer la lista actual de servidores. Vuelve a intentarlo antes de guardar.')
      }
      const publishRelays = [...new Set(
        relays
          .map(normalizePublicRelayUrl)
          .filter((relay): relay is string => relay !== null),
      )]
      if (publishRelays.length === 0) {
        throw new Error('No hay servidores seguros válidos para guardar en tu cuenta.')
      }
      const previousRelays = [...new Set(
        current.data.event?.tags
          .filter((tag): tag is [string, string, ...string[]] =>
            tag[0] === 'r' && typeof tag[1] === 'string',
          )
          .map((tag) => tag[1].trim())
          .filter(Boolean) ?? [],
      )]
      const previousSet = new Set(
        previousRelays.map((relay) => normalizeRelayUrl(relay) ?? relay),
      )
      const nextSet = new Set(publishRelays)
      const added = publishRelays.filter((relay) => !previousSet.has(relay))
      const removed = previousRelays.filter(
        (relay) => !nextSet.has(normalizeRelayUrl(relay) ?? relay),
      )
      const confirmation = [
        'Se guardarán estos servidores de conexión:',
        ...publishRelays.map((relay) => `• ${relay}`),
        '',
        current.data.event
          ? `Se agregan: ${added.length ? added.join(', ') : 'ninguno'}`
          : 'Todavía no hay una lista guardada.',
        ...(current.data.event
          ? [`Se quitan: ${removed.length ? removed.join(', ') : 'ninguno'}`]
          : []),
        '',
        '¿Confirmas la publicación?',
      ].join('\n')
      if (!window.confirm(confirmation)) return

      const template: EventTemplate = {
        kind: 10002,
        created_at: Math.floor(Date.now() / 1000),
        content: '',
        tags: publishRelays.flatMap((relay) => [
          ['r', relay, 'read'],
          ['r', relay, 'write'],
        ]),
      }
      await publish(template)
      setNotice('Lista de servidores guardada.')
      await queryClient.invalidateQueries({ queryKey: ['nostr-relay-list'] })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar la lista de servidores.')
    } finally {
      setRelayListBusy(false)
    }
  }

  function handleAddMediaServer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      addMediaServer(mediaServerInput, mediaProtocol)
      setMediaServerInput('')
      setMediaServerError('')
    } catch (reason) {
      setMediaServerError(
        reason instanceof Error ? reason.message : 'No se pudo agregar el servidor de imágenes.',
      )
    }
  }

  async function updateSystemNotifications(enabled: boolean) {
    setNotificationPreferenceError('')
    if (!enabled) {
      setSystemNotificationsEnabled(false)
      return
    }
    if (typeof Notification === 'undefined') {
      setNotificationPreferenceError('Este navegador no admite avisos del sistema.')
      return
    }
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission
      if (permission !== 'granted') {
        setSystemNotificationsEnabled(false)
        setNotificationPreferenceError(
          'No se activaron los avisos. Revisa el permiso de notificaciones del navegador.',
        )
        return
      }
      setSystemNotificationsEnabled(true)
    } catch (reason) {
      setSystemNotificationsEnabled(false)
      setNotificationPreferenceError(
        reason instanceof Error
          ? `No se pudo activar el permiso de avisos: ${reason.message}`
          : 'No se pudo activar el permiso de avisos.',
      )
    }
  }

  return (
    <section aria-labelledby="settings-title" className="settings-page">
      <header className="settings-header">
        <h1 id="settings-title">Ajustes</h1>
        <p className="settings-version">Versión {packageMetadata.version}</p>
      </header>
      {session && (
        <div className="settings-section account-id-section">
          <h2>Cuenta</h2>
          <h3>Tu ID público</h3>
          <PublicIdCopy pubkey={session.pubkey} showLabel={false} />
          <p>Es seguro compartirlo. Es distinto de tu clave secreta, que nunca debes compartir.</p>
        </div>
      )}
      <div className="settings-section">
        <h2>Sesión y seguridad</h2>
        <p>El bloqueo por inactividad no elimina la cuenta ni su copia cifrada.</p>
        <label className="settings-toggle">
          <input
            checked={
              keepSessionOnDevice &&
              Boolean(
                session?.privateKey ||
                  (session?.method === 'nip46' &&
                    session.bunkerClientKey &&
                    session.bunkerConnection),
              )
            }
            disabled={
              !session ||
              (session.method !== 'local' && session.method !== 'nip46')
            }
            onChange={(event) =>
              void updateRememberedSession(event.currentTarget.checked)
            }
            type="checkbox"
          />
          <span>Mantener sesión iniciada en este dispositivo</span>
        </label>
        <p className="settings-footnote">
          Disponible para cuentas locales y conexiones de firma remota. Si se activa,
          el acceso se cifra en este dispositivo; cualquiera con acceso al dispositivo
          podrá usar tu cuenta.
        </p>
        <p className="settings-footnote" role="status">
          Almacenamiento persistente:{' '}
          {persistentStorageStatus === 'checking'
            ? 'consultando…'
            : persistentStorageStatus === 'granted'
              ? 'concedido'
              : persistentStorageStatus === 'not-granted'
                ? 'no concedido; el sistema podría borrar estos datos'
                : 'no disponible en este navegador'}
        </p>
        <label className="settings-field" htmlFor="inactivity-timeout">
          <span>Bloquear por inactividad</span>
          <select
            id="inactivity-timeout"
            onChange={(event) => {
              const value = event.currentTarget.value
              const timeout: InactivityTimeout | null =
                value === '15' ? 15 : value === '60' ? 60 : value === '0' ? 0 : null
              if (timeout !== null) setInactivityTimeout(timeout)
            }}
            value={inactivityTimeout}
          >
            <option value={15}>15 minutos</option>
            <option value={60}>1 hora</option>
            <option value={0}>Nunca</option>
          </select>
        </label>
        {sessionPreferenceError && (
          <p className="settings-message is-error" role="alert">{sessionPreferenceError}</p>
        )}
        {sessionPreferenceNotice && (
          <p className="settings-message" role="status">{sessionPreferenceNotice}</p>
        )}
      </div>
      <div className="settings-section">
        <h2>Servidores de conexión</h2>
        <p>
          Esta lista se guarda solo en este navegador. Si tu cuenta tiene una lista de
          servidores recomendados, Cuak los combinará con estos.
        </p>
        <form className="relay-add-form" onSubmit={handleAddRelay}>
          <label className="sr-only" htmlFor="relay-url">Dirección del servidor</label>
          <input
            autoComplete="url"
            id="relay-url"
            onChange={(event) => setRelayInput(event.currentTarget.value)}
            placeholder="wss://servidor.example"
            type="url"
            value={relayInput}
          />
          <button aria-label="Agregar servidor" className="button-primary" type="submit">
            <Plus aria-hidden="true" size={18} />
            Agregar
          </button>
        </form>
        {error && <p className="settings-message is-error" role="alert">{error}</p>}
        {notice && <p className="settings-message" role="status">{notice}</p>}
        <ul aria-label="Servidores configurados" className="relay-list">
          {relays.map((relay) => {
            const status = statuses[relay] ?? { state: 'connecting' as const }
            const StatusIcon =
              status.state === 'connected'
                ? CircleCheck
                : status.state === 'unavailable'
                  ? CircleX
                  : LoaderCircle
            return (
              <li className="relay-item" key={relay}>
                <span aria-hidden="true" className={`relay-status-dot ${status.state}`} />
                <span className="relay-url">{relay}</span>
                <span
                  aria-label={stateLabels[status.state]}
                  className={`relay-status ${status.state}`}
                  title={
                    status.state === 'unavailable'
                      ? 'Se reintentará automáticamente en unos minutos'
                      : stateLabels[status.state]
                  }
                >
                  <StatusIcon aria-hidden="true" size={15} />
                  {stateLabels[status.state]}
                </span>
                <button
                  aria-label={`Quitar servidor ${relay}`}
                  className="relay-remove"
                  disabled={relays.length <= 1}
                  onClick={() => removeRelay(relay)}
                  title={relays.length <= 1 ? 'Mantén al menos un servidor' : 'Quitar servidor'}
                  type="button"
                >
                  <Trash2 aria-hidden="true" size={17} />
                </button>
              </li>
            )
          })}
        </ul>
        <p className="settings-footnote">
          Si un servidor no responde, se conserva en la lista y se volverá a intentar
          automáticamente.
        </p>
      </div>
      <div className="settings-section">
        <h2>Servidores recomendados por tu cuenta</h2>
        {!session && (
          <>
            <p>Inicia sesión para consultar o guardar la lista de servidores de tu cuenta.</p>
            <button className="button-primary" onClick={() => useAuthStore.setState({ readOnly: false })} type="button">Iniciar sesión</button>
          </>
        )}
        {session && relayList.isPending && <p role="status">Consultando la lista del perfil…</p>}
        {session && relayList.isError && (
          <>
            <p className="settings-message is-error" role="alert">
              No se pudo leer la lista. Se siguen usando los servidores configurados.
              <button onClick={() => void relayList.refetch()} type="button">Reintentar</button>
            </p>
          </>
        )}
        {session && relayList.data && (
          <>
            <div className="nip65-relay-groups">
              <div><h3>Para consultar</h3><p>{relayList.data.read.length ? relayList.data.read.join(' · ') : 'No hay servidores recomendados para consultar.'}</p></div>
              <div><h3>Para publicar</h3><p>{relayList.data.write.length ? relayList.data.write.join(' · ') : 'No hay servidores recomendados para publicar.'}</p></div>
            </div>
            {Array.from(new Set([...relayList.data.read, ...relayList.data.write])).length > 0 && (
              <ul aria-label="Estado de servidores recomendados" className="nip65-relay-list">
                {Array.from(new Set([...relayList.data.read, ...relayList.data.write])).map((relay) => {
                  const status = statuses[relay] ?? { state: 'connecting' as const }
                  return <li key={relay}><span className={`relay-status-dot ${status.state}`} /><span>{relay}</span><span className={`relay-status ${status.state}`}>{stateLabels[status.state]}</span></li>
                })}
              </ul>
            )}
            <p className="settings-footnote">
              Cuak combina estas direcciones con las que configuraste aquí. Solo se aceptan conexiones seguras y públicas.
            </p>
            <button className="button-primary" disabled={relayListBusy} onClick={() => void publishRelayList()} type="button">
              {relayListBusy ? 'Guardando…' : 'Guardar servidores en mi cuenta'}
            </button>
            <p className="settings-footnote">
              Activos ahora: {readRelays.length} para consultar y {writeRelays.length} para publicar.
            </p>
          </>
        )}
        {session && !relayList.isPending && !relayList.isError && !relayList.data && (
          <button className="button-primary" disabled={relayListBusy} onClick={() => void publishRelayList()} type="button">
            Guardar servidores en mi cuenta
          </button>
        )}
      </div>
      <div className="settings-section">
        <h2 id="external-image-settings">Imágenes externas</h2>
        <p id="external-image-description">
          Decide si las imágenes de publicaciones y perfiles se descargan automáticamente.
        </p>
        <label className="settings-toggle">
          <input
            aria-describedby="external-image-description"
            checked={loadExternalImagesAutomatically}
            onChange={(event) =>
              setLoadExternalImagesAutomatically(event.currentTarget.checked)
            }
            type="checkbox"
          />
          <span>Cargar imágenes externas automáticamente</span>
        </label>
      </div>
      <div className="settings-section">
        <h2 id="media-server-settings">Servidores de imágenes</h2>
        <p>
          Cuak sube las imágenes a estos servidores de terceros, en orden. Recibirán tu IP
          cuando subas archivos; las imágenes publicadas son públicas.
        </p>
        <ul aria-label="Servidores de imágenes configurados" className="media-server-list">
          {mediaServers.map((server, index) => (
            <li key={server.id}>
              <span className="media-server-order">{index + 1}.</span>
              <span className="media-server-url">{server.url}</span>
              <span className="media-server-protocol">
                {server.protocol === 'blossom' ? 'Servidor principal' : 'Servidor alternativo'}
              </span>
              <button
                aria-label={`Quitar servidor de imágenes ${server.url}`}
                className="relay-remove"
                disabled={mediaServers.length <= 1}
                onClick={() => removeMediaServer(server.id)}
                type="button"
              >
                <Trash2 aria-hidden="true" size={17} />
              </button>
            </li>
          ))}
        </ul>
        <form className="media-server-add-form" onSubmit={handleAddMediaServer}>
          <label>
            <span>Protocolo de subida</span>
            <select
              onChange={(event) => {
                const protocol = event.currentTarget.value as MediaServerProtocol
                setMediaProtocol(protocol)
                setMediaServerInput(
                  '',
                )
              }}
              value={mediaProtocol}
            >
              <option value="blossom">Servidor principal</option>
              <option value="nostrbuild">Servidor alternativo</option>
            </select>
          </label>
          <label>
            <span>
              {mediaProtocol === 'blossom' ? 'URL raíz del servidor' : 'Endpoint HTTPS'}
            </span>
            <input
              autoComplete="url"
              onChange={(event) => setMediaServerInput(event.currentTarget.value)}
              placeholder={
                mediaProtocol === 'blossom'
                  ? 'https://blossom.example'
                  : 'https://servidor.example/subida'
              }
              type="url"
              value={mediaServerInput}
            />
          </label>
          <button className="button-primary" type="submit">
            <Plus aria-hidden="true" size={17} />
            Agregar servidor
          </button>
        </form>
        {mediaServerError && (
          <p className="settings-message is-error" role="alert">{mediaServerError}</p>
        )}
        <p className="settings-footnote">
          Se usa primero el servidor principal de imágenes: {mediaServers[0]?.url ?? 'ninguno'}.
          Si no responde, Cuak continúa con los siguientes.
        </p>
      </div>
      <div className="settings-section">
        <h2 id="nip05-settings">Nombre verificado</h2>
        <p id="nip05-settings-description">
          Al activarla, Cuak consulta el dominio que figura en el perfil para comprobar su identidad.
        </p>
        <label className="settings-toggle">
          <input
            aria-describedby="nip05-settings-description"
            checked={verifyNip05Automatically}
            onChange={(event) => setVerifyNip05Automatically(event.currentTarget.checked)}
            type="checkbox"
          />
          <span>Comprobar el nombre verificado automáticamente</span>
        </label>
      </div>
      <div className="settings-section">
        <h2 id="content-preferences">Contenido y tendencias</h2>
        <label className="settings-field" htmlFor="trend-language">
          <span>Idioma de las tendencias</span>
          <select
            id="trend-language"
            onChange={(event) => {
              const value = event.currentTarget.value
              if (value === 'all' || value === 'spanish') setTrendLanguage(value)
            }}
            value={trendLanguage}
          >
            <option value="all">Todos</option>
            <option value="spanish">Solo español</option>
          </select>
        </label>
      </div>
      <div className="settings-section">
        <h2 id="notification-preferences">Notificaciones</h2>
        <p>
          Los avisos llegan mientras Cuak está abierta. Sin un servidor central,
          no podemos avisarte con la app cerrada.
        </p>
        <label className="settings-toggle">
          <input
            checked={systemNotificationsEnabled}
            onChange={(event) =>
              void updateSystemNotifications(event.currentTarget.checked)
            }
            type="checkbox"
          />
          <span>Mostrar avisos del sistema (desactivado por defecto)</span>
        </label>
        {notificationPreferenceError && (
          <p className="settings-message is-error" role="alert">
            {notificationPreferenceError}
          </p>
        )}
      </div>
      <div className="settings-section">
        <h2 id="personalization">Personalización</h2>
        <p>Esta preferencia se guarda solo en este navegador. No se añade a tu perfil ni a tus publicaciones.</p>
        <label className="settings-field" htmlFor="my-country">
          <span>Mi país (opcional)</span>
          <select
            id="my-country"
            onChange={(event) => setMyCountry(event.currentTarget.value || null)}
            value={myCountry ?? ''}
          >
            <option value="">No seleccionar</option>
            {COUNTRY_HASHTAGS.map((country) => (
              <option key={country.code} value={country.code}>{country.name}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="settings-section">
        <h2>Privacidad</h2>
        <p>Consulta qué información conserva el navegador y qué ven los servidores de conexión y de imágenes.</p>
        <Link className="button-secondary" to="/privacidad">Abrir privacidad</Link>
      </div>
      <div className="settings-section">
        <h2>Contacto y comentarios</h2>
        <p>Cuéntanos qué funciona bien y qué podemos mejorar.</p>
        <FeedbackLink className="button-secondary" />
      </div>
      {!isTwa && (
        <div className="settings-section">
          <h2>Instalar Cuak</h2>
          {getCurrentDevicePlatform() === 'ios' ? (
            <DownloadAccess instructionsClassName="settings-footnote">
              Descargar para Android
            </DownloadAccess>
          ) : (
            <>
              <p>Abre Cuak como una aplicación en este dispositivo.</p>
              <InstallAppButton />
              <DownloadAccess className="button-secondary android-settings-link">
                Descargar para Android
              </DownloadAccess>
            </>
          )}
        </div>
      )}
      <ModerationSettings />
    </section>
  )
}
