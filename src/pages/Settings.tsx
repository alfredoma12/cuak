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
import { NOSTR_BUILD_UPLOAD_URL } from '../config/media'
import { useMediaServerStore } from '../store/mediaServerStore'
import type { MediaServerProtocol } from '../lib/media/types'
import { ModerationSettings } from '../components/ModerationSettings'
import { Link } from 'react-router-dom'

const stateLabels: Record<RelayConnectionState, string> = {
  connected: 'Conectado',
  connecting: 'Conectando',
  retrying: 'Reintentando',
  unavailable: 'No disponible',
}

export function Settings() {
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
  const trendLanguage = usePrivacyPreferenceStore((state) => state.trendLanguage)
  const setTrendLanguage = usePrivacyPreferenceStore((state) => state.setTrendLanguage)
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
      setNotice('Relay agregado. Intentando conectar…')
    } catch (reason) {
      setNotice('')
      setError(
        reason instanceof Error ? reason.message : 'No se pudo agregar el relay.',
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
        throw new Error('No se pudo leer tu lista NIP-65 actual. Reintenta la lectura antes de publicar.')
      }
      const publishRelays = [...new Set(
        relays
          .map(normalizePublicRelayUrl)
          .filter((relay): relay is string => relay !== null),
      )]
      if (publishRelays.length === 0) {
        throw new Error('No hay relays wss:// públicos válidos para publicar en NIP-65.')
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
        'Se publicará kind 10002 con estos relays de lectura y escritura:',
        ...publishRelays.map((relay) => `• ${relay}`),
        '',
        current.data.event
          ? `Se agregan: ${added.length ? added.join(', ') : 'ninguno'}`
          : 'No existe una lista NIP-65 previa.',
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
      setNotice('Lista NIP-65 publicada.')
      await queryClient.invalidateQueries({ queryKey: ['nostr-relay-list'] })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo publicar la lista NIP-65.')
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

  return (
    <section aria-labelledby="settings-title" className="settings-page">
      <header className="settings-header">
        <h1 id="settings-title">Ajustes</h1>
      </header>
      <div className="settings-section">
        <h2>Relays de Nostr</h2>
        <p>
          Esta lista se guarda solo en este navegador. Si has iniciado sesión, los relays
          NIP-65 detectados se combinan con ella para lectura y escritura.
        </p>
        <form className="relay-add-form" onSubmit={handleAddRelay}>
          <label className="sr-only" htmlFor="relay-url">Dirección del relay</label>
          <input
            autoComplete="url"
            id="relay-url"
            onChange={(event) => setRelayInput(event.currentTarget.value)}
            placeholder="wss://relay.example"
            type="url"
            value={relayInput}
          />
          <button aria-label="Agregar relay" className="button-primary" type="submit">
            <Plus aria-hidden="true" size={18} />
            Agregar
          </button>
        </form>
        {error && <p className="settings-message is-error" role="alert">{error}</p>}
        {notice && <p className="settings-message" role="status">{notice}</p>}
        <ul aria-label="Relays configurados" className="relay-list">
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
                  aria-label={`Quitar relay ${relay}`}
                  className="relay-remove"
                  disabled={relays.length <= 1}
                  onClick={() => removeRelay(relay)}
                  title={relays.length <= 1 ? 'Mantén al menos un relay' : 'Quitar relay'}
                  type="button"
                >
                  <Trash2 aria-hidden="true" size={17} />
                </button>
              </li>
            )
          })}
        </ul>
        <p className="settings-footnote">
          Si un relay no responde, se conserva en la lista y se volverá a intentar
          automáticamente.
        </p>
      </div>
      <div className="settings-section">
        <h2>Relays NIP-65 de tu cuenta</h2>
        {!session && (
          <>
            <p>Inicia sesión para consultar o publicar tu lista NIP-65.</p>
            <button className="button-primary" onClick={() => useAuthStore.setState({ readOnly: false })} type="button">Iniciar sesión</button>
          </>
        )}
        {session && relayList.isPending && <p role="status">Consultando la lista del perfil…</p>}
        {session && relayList.isError && (
          <>
            <p className="settings-message is-error" role="alert">
              No se pudo leer la lista NIP-65. Se siguen usando los relays configurados.
              <button onClick={() => void relayList.refetch()} type="button">Reintentar</button>
            </p>
          </>
        )}
        {session && relayList.data && (
          <>
            <div className="nip65-relay-groups">
              <div><h3>Lectura detectados</h3><p>{relayList.data.read.length ? relayList.data.read.join(' · ') : 'No hay relays de lectura publicados.'}</p></div>
              <div><h3>Escritura detectados</h3><p>{relayList.data.write.length ? relayList.data.write.join(' · ') : 'No hay relays de escritura publicados.'}</p></div>
            </div>
            {Array.from(new Set([...relayList.data.read, ...relayList.data.write])).length > 0 && (
              <ul aria-label="Estado de relays detectados por NIP-65" className="nip65-relay-list">
                {Array.from(new Set([...relayList.data.read, ...relayList.data.write])).map((relay) => {
                  const status = statuses[relay] ?? { state: 'connecting' as const }
                  return <li key={relay}><span className={`relay-status-dot ${status.state}`} /><span>{relay}</span><span className={`relay-status ${status.state}`}>{stateLabels[status.state]}</span></li>
                })}
              </ul>
            )}
            <p className="settings-footnote">
              Cuak combina estas direcciones con las que configuraste aquí. Solo se aceptan relays wss:// públicos.
            </p>
            <button className="button-primary" disabled={relayListBusy} onClick={() => void publishRelayList()} type="button">
              {relayListBusy ? 'Publicando…' : 'Publicar relays configurados con NIP-65'}
            </button>
            <p className="settings-footnote">
              Activos ahora: {readRelays.length} relays de lectura y {writeRelays.length} de escritura.
            </p>
          </>
        )}
        {session && !relayList.isPending && !relayList.isError && !relayList.data && (
          <button className="button-primary" disabled={relayListBusy} onClick={() => void publishRelayList()} type="button">
            Publicar relays configurados con NIP-65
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
                {server.protocol === 'blossom' ? 'Blossom (BUD-02)' : 'NIP-98'}
              </span>
              <button
                aria-label={`Quitar servidor ${server.url}`}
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
                  protocol === 'nostrbuild' ? NOSTR_BUILD_UPLOAD_URL : '',
                )
              }}
              value={mediaProtocol}
            >
              <option value="blossom">Blossom (kind 24242)</option>
              <option value="nostrbuild">nostr.build (NIP-98)</option>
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
                  : NOSTR_BUILD_UPLOAD_URL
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
          Se usa primero el servidor principal Blossom: {mediaServers[0]?.url ?? 'ninguno'}.
          Si falla, Cuak prueba los siguientes.
        </p>
      </div>
      <div className="settings-section">
        <h2 id="nip05-settings">Verificación de identidad</h2>
        <p id="nip05-settings-description">
          Al activarla, Cuak consulta el endpoint NIP-05 del dominio declarado para comprobar la clave pública.
        </p>
        <label className="settings-toggle">
          <input
            aria-describedby="nip05-settings-description"
            checked={verifyNip05Automatically}
            onChange={(event) => setVerifyNip05Automatically(event.currentTarget.checked)}
            type="checkbox"
          />
          <span>Verificar NIP-05 automáticamente</span>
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
        <h2>Privacidad</h2>
        <p>Consulta qué información conserva el navegador y qué ven los relays y servidores de medios.</p>
        <Link className="button-secondary" to="/privacidad">Abrir privacidad</Link>
      </div>
      <ModerationSettings />
    </section>
  )
}
