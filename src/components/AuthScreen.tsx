import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  KeyRound,
  LockKeyhole,
  ShieldAlert,
  Smartphone,
  UnlockKeyhole,
} from 'lucide-react'
import { BunkerSigner, createNostrConnectURI, parseBunkerInput } from 'nostr-tools/nip46'
import { npubEncode, nsecEncode, decode } from 'nostr-tools/nip19'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import type { WindowNostr } from 'nostr-tools/nip07'
import { SimplePool } from 'nostr-tools/pool'
import {
  decryptVaultPayload,
  encryptVaultPayload,
  removeEncryptedVault,
  readEncryptedVault,
  saveEncryptedVault,
  type EncryptedVault,
} from '../lib/auth/vault'
import { useAuthStore, type AuthSession } from '../store/authStore'

declare global {
  interface Window {
    nostr?: WindowNostr
  }
}

type AuthView = 'entry' | 'create' | 'existing' | 'import' | 'bunker' | 'backup' | 'welcome'
type BunkerMode = 'bunker-uri' | 'nostr-connect'

interface BackupDraft {
  privateKey: Uint8Array
  password: string
  displayName: string
}

const relayHints = ['wss://relay.damus.io', 'wss://nos.lol']

function shortPublicKey(pubkey: string): string {
  return `${pubkey.slice(0, 8)}…${pubkey.slice(-6)}`
}

function readableError(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.'
}

export function AuthScreen({
  onExplore,
  message = '',
}: {
  onExplore: () => void
  message?: string
}) {
  const setSession = useAuthStore((state) => state.setSession)
  const [view, setView] = useState<AuthView>('entry')
  const [vault, setVault] = useState<EncryptedVault | null>(() => {
    try {
      return readEncryptedVault()
    } catch {
      return null
    }
  })
  const [vaultError, setVaultError] = useState(() => {
    try {
      readEncryptedVault()
      return ''
    } catch (error) {
      return readableError(error)
    }
  })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(message)
  const [busy, setBusy] = useState(false)
  const [backupDraft, setBackupDraft] = useState<BackupDraft | null>(null)
  const [backupCopied, setBackupCopied] = useState(false)
  const [backupDownloaded, setBackupDownloaded] = useState(false)
  const [backupAcknowledged, setBackupAcknowledged] = useState(false)
  const [isNewAccountFlow, setIsNewAccountFlow] = useState(false)
  const [welcomeStep, setWelcomeStep] = useState<1 | 3>(1)
  const [bunkerMode, setBunkerMode] = useState<BunkerMode>('bunker-uri')
  const [nostrConnectUri, setNostrConnectUri] = useState('')
  const [abortConnection, setAbortConnection] = useState<AbortController | null>(
    null,
  )

  const hasNip07 = typeof window !== 'undefined' && Boolean(window.nostr)

  useEffect(() => {
    if (message) setNotice(message)
  }, [message])

  useEffect(() => {
    if (!backupDraft) return
    let timeout = 0
    const expireBackupFlow = () => {
      backupDraft.privateKey.fill(0)
      setBackupDraft(null)
      setView('entry')
      setError('El respaldo expiró por inactividad. Desbloquea tu cuenta para continuar.')
    }
    const resetTimer = () => {
      window.clearTimeout(timeout)
      timeout = window.setTimeout(expireBackupFlow, 15 * 60 * 1000)
    }
    const events = ['pointerdown', 'keydown', 'touchstart']
    events.forEach((eventName) =>
      window.addEventListener(eventName, resetTimer, { passive: true }),
    )
    resetTimer()

    return () => {
      window.clearTimeout(timeout)
      events.forEach((eventName) =>
        window.removeEventListener(eventName, resetTimer),
      )
    }
  }, [backupDraft])

  function showError(reason: unknown) {
    setError(readableError(reason))
    setNotice('')
  }

  function openView(nextView: AuthView) {
    setError('')
    setNotice('')
    setView(nextView)
  }

  function removeSavedVault() {
    const confirmed = window.confirm(
      'Esto elimina solo la copia cifrada de este navegador, no tu Cuenta de Cuak. Si no tienes otra copia de la clave, podrías perder el acceso para siempre. ¿Quieres continuar?',
    )
    if (!confirmed) return

    try {
      removeEncryptedVault()
      setVault(null)
      setVaultError('')
      setNotice('Se eliminó la copia cifrada de este navegador.')
      setError('')
    } catch (reason) {
      showError(reason)
    }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)

    const formData = new FormData(event.currentTarget)
    const displayName = String(formData.get('displayName') ?? '').trim()
    const password = String(formData.get('password') ?? '')
    const passwordConfirmation = String(
      formData.get('passwordConfirmation') ?? '',
    )
    let privateKey: Uint8Array | null = null

    try {
      if (vault) {
        throw new Error(
          'Ya hay una cuenta cifrada en este dispositivo. Desbloquéala o elimina primero esa copia local.',
        )
      }
      if (!displayName) throw new Error('Escribe el nombre que quieres mostrar.')
      if (password.length < 12) {
        throw new Error('Usa una contraseña de al menos 12 caracteres.')
      }
      if (password !== passwordConfirmation) {
        throw new Error('Las contraseñas no coinciden.')
      }
      if (!crypto.subtle) {
        throw new Error('Este navegador no permite cifrado seguro en este contexto.')
      }

      privateKey = generateSecretKey()
      const pubkey = getPublicKey(privateKey)
      const newVault = await encryptVaultPayload({
        privateKey,
        displayName,
        pubkey,
        backupConfirmed: false,
      }, password)
      saveEncryptedVault(newVault)
      setVault(newVault)
      setVaultError('')
      setBackupDraft({ privateKey, password, displayName })
      setBackupCopied(false)
      setBackupDownloaded(false)
      setBackupAcknowledged(false)
      setIsNewAccountFlow(true)
      setWelcomeStep(1)
      setView('welcome')
      privateKey = null
    } catch (reason) {
      privateKey?.fill(0)
      showError(reason)
    } finally {
      setBusy(false)
    }
  }

  async function unlockAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!vault) return
    setError('')
    setBusy(true)
    const password = String(new FormData(event.currentTarget).get('password') ?? '')
    let privateKey: Uint8Array | null = null

    try {
      const payload = await decryptVaultPayload(vault, password)
      privateKey = payload.privateKey
      const pubkey = getPublicKey(privateKey)
      if (pubkey !== payload.pubkey) {
        throw new Error('La contraseña no es correcta o la llave está dañada.')
      }

      if (!payload.backupConfirmed) {
        setBackupDraft({
          privateKey,
          password,
          displayName: payload.displayName,
        })
        setBackupCopied(false)
        setBackupDownloaded(false)
        setBackupAcknowledged(false)
        setView('backup')
        privateKey = null
        return
      }

      setSession({
        pubkey,
        npub: npubEncode(pubkey),
        displayName: payload.displayName,
        method: 'local',
        privateKey,
        backupConfirmed: true,
      })
      privateKey = null
    } catch (reason) {
      privateKey?.fill(0)
      if (reason instanceof DOMException && reason.name === 'OperationError') {
        showError(new Error('La contraseña no es correcta o la llave está dañada.'))
      } else {
        showError(reason)
      }
    } finally {
      setBusy(false)
    }
  }

  async function connectNip07() {
    setError('')
    setBusy(true)
    try {
      if (!window.nostr) {
        throw new Error('No se detectó una extensión de firma en este navegador.')
      }
      const pubkey = await window.nostr.getPublicKey()
      if (!/^[0-9a-f]{64}$/i.test(pubkey)) {
        throw new Error('La extensión devolvió una clave pública no válida.')
      }
      setSession({
        pubkey,
        npub: npubEncode(pubkey),
        displayName: `@${shortPublicKey(pubkey)}`,
        method: 'nip07',
        privateKey: null,
        backupConfirmed: true,
      })
    } catch (reason) {
      showError(reason)
    } finally {
      setBusy(false)
    }
  }

  function completeRemoteSession(
    pubkey: string,
    signer: BunkerSigner,
    pool: SimplePool,
    clientKey: Uint8Array,
    relays: string[],
  ) {
    if (!/^[0-9a-f]{64}$/i.test(pubkey)) {
      throw new Error('El firmante devolvió una clave pública no válida.')
    }
    const npub = npubEncode(pubkey)
    const session: AuthSession = {
      pubkey,
      npub,
      displayName: `@${shortPublicKey(pubkey)}`,
      method: 'nip46',
      privateKey: null,
      backupConfirmed: true,
      bunkerSigner: signer,
      bunkerPool: pool,
      bunkerClientKey: clientKey,
      bunkerRelays: relays,
    }
    setSession(session)
  }

  async function connectBunker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    const input = String(new FormData(event.currentTarget).get('bunkerUri') ?? '').trim()
    const clientKey = generateSecretKey()
    const pool = new SimplePool()
    let signer: BunkerSigner | null = null
    let relays = relayHints

    try {
      const pointer = await parseBunkerInput(input)
      if (!pointer) {
        throw new Error('El enlace de conexión o nombre verificado no es válido.')
      }
      relays = pointer.relays
      signer = BunkerSigner.fromBunker(clientKey, pointer, {
        pool,
        timeout: 60_000,
      })
      await signer.connect({ name: 'Cuak', url: window.location.origin })
      const pubkey = await signer.getPublicKey()
      completeRemoteSession(pubkey, signer, pool, clientKey, relays)
    } catch (reason) {
      clientKey.fill(0)
      await signer?.close()
      pool.close(relays)
      showError(reason)
    } finally {
      setBusy(false)
    }
  }

  async function connectWithNostrConnect() {
    setError('')
    setNotice('')
    setBusy(true)
    const clientKey = generateSecretKey()
    const pool = new SimplePool()
    const controller = new AbortController()
    const randomBytes = crypto.getRandomValues(new Uint8Array(16))
    const secret = Array.from(randomBytes, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
    const uri = createNostrConnectURI({
      clientPubkey: getPublicKey(clientKey),
      relays: relayHints,
      secret,
      name: 'Cuak',
      url: window.location.origin,
      perms: ['get_public_key', 'sign_event'],
    })
    setNostrConnectUri(uri)
    setAbortConnection(controller)
    let signer: BunkerSigner | null = null

    try {
      signer = await BunkerSigner.fromURI(
        clientKey,
        uri,
        { pool, timeout: 60_000 },
        controller.signal,
      )
      const pubkey = await signer.getPublicKey()
      completeRemoteSession(pubkey, signer, pool, clientKey, relayHints)
    } catch (reason) {
      clientKey.fill(0)
      await signer?.close()
      pool.close(relayHints)
      if (!controller.signal.aborted) showError(reason)
    } finally {
      setBusy(false)
      setAbortConnection(null)
    }
  }

  async function copyBackupKey() {
    if (!backupDraft) return
    try {
      await navigator.clipboard.writeText(nsecEncode(backupDraft.privateKey))
      setBackupCopied(true)
      setNotice('Llave copiada. Guárdala en un lugar privado y seguro.')
      setError('')
    } catch (reason) {
      showError(
        new Error(
          `No se pudo copiar la llave: ${readableError(reason)}. También puedes descargarla.`,
        ),
      )
    }
  }

  async function copyNostrConnectUri() {
    try {
      await navigator.clipboard.writeText(nostrConnectUri)
      setNotice('Enlace copiado. Ábrelo en tu aplicación de firma.')
      setError('')
    } catch (reason) {
      showError(
        new Error(`No se pudo copiar el enlace: ${readableError(reason)}.`),
      )
    }
  }

  function downloadBackupKey() {
    if (!backupDraft) return
    const content = `Respaldo de clave secreta para Cuenta de Cuak\nGuárdalo sin conexión y no lo compartas.\n\n${nsecEncode(backupDraft.privateKey)}\n`
    const file = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'cuak-respaldo-clave.txt'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setBackupDownloaded(true)
    setNotice('Archivo descargado. Guárdalo en un lugar privado y seguro.')
    setError('')
  }

  async function confirmBackup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!backupDraft || !backupAcknowledged) return
    if (!backupCopied && !backupDownloaded) {
      showError(new Error('Copia o descarga la llave antes de continuar.'))
      return
    }

    try {
      setBusy(true)
      const pubkey = getPublicKey(backupDraft.privateKey)
      const confirmedVault = await encryptVaultPayload(
        {
          privateKey: backupDraft.privateKey,
          pubkey,
          displayName: backupDraft.displayName,
          backupConfirmed: true,
        },
        backupDraft.password,
      )
      saveEncryptedVault(confirmedVault)
      setVault(confirmedVault)
      if (isNewAccountFlow) {
        setWelcomeStep(3)
        setView('welcome')
      } else {
        setSession({
          pubkey,
          npub: npubEncode(pubkey),
          displayName: backupDraft.displayName,
          method: 'local',
          privateKey: backupDraft.privateKey,
          backupConfirmed: true,
        })
        setBackupDraft(null)
      }
    } catch (reason) {
      showError(reason)
    } finally {
      setBusy(false)
    }
  }

  function importPrivateKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    const formData = new FormData(event.currentTarget)
    const encodedKey = String(formData.get('nsec') ?? '').trim()
    const password = String(formData.get('password') ?? '')
    const passwordConfirmation = String(
      formData.get('passwordConfirmation') ?? '',
    )
    const displayName = String(formData.get('displayName') ?? '').trim() || 'Mi cuenta'
    let privateKey: Uint8Array | null = null

    void (async () => {
      try {
        if (vault) {
          throw new Error(
            'Ya hay una cuenta cifrada en este dispositivo. Desbloquéala o elimina primero esa copia local.',
          )
        }
        if (password.length < 12) {
          throw new Error('Usa una contraseña de al menos 12 caracteres.')
        }
        if (password !== passwordConfirmation) {
          throw new Error('Las contraseñas no coinciden.')
        }
        const decoded = decode(encodedKey)
        if (decoded.type !== 'nsec') {
          throw new Error('La clave secreta no es válida.')
        }
        privateKey = decoded.data
        const pubkey = getPublicKey(privateKey)
        const newVault = await encryptVaultPayload({
          privateKey,
          displayName,
          pubkey,
          backupConfirmed: false,
        }, password)
        saveEncryptedVault(newVault)
        setVault(newVault)
        setVaultError('')
        setBackupDraft({ privateKey, password, displayName })
        setBackupCopied(false)
        setBackupDownloaded(false)
        setBackupAcknowledged(false)
        setIsNewAccountFlow(false)
        setView('backup')
        privateKey = null
      } catch (reason) {
        privateKey?.fill(0)
        showError(reason)
      } finally {
        setBusy(false)
      }
    })()
  }

  const backupKey = backupDraft ? nsecEncode(backupDraft.privateKey) : ''

  function finishWelcome(destination?: string) {
    if (!backupDraft || !isNewAccountFlow || welcomeStep !== 3) return
    const pubkey = getPublicKey(backupDraft.privateKey)
    setSession({
      pubkey,
      npub: npubEncode(pubkey),
      displayName: backupDraft.displayName,
      method: 'local',
      privateKey: backupDraft.privateKey,
      backupConfirmed: true,
    })
    setBackupDraft(null)
    setIsNewAccountFlow(false)
    if (destination) window.location.hash = destination
  }

  return (
    <main className="auth-screen">
      <header className="auth-header">
        <a aria-label="Cuak" className="brand auth-brand" href="#/">
          <img
            alt=""
            aria-hidden="true"
            className="brand-logo"
            src={`${import.meta.env.BASE_URL}pato.png`}
          />
          <span>Cuak</span>
        </a>
        <span className="auth-tagline">Tu Cuenta de Cuak</span>
      </header>

      <div className="auth-layout">
        <section className="auth-intro" aria-labelledby="auth-intro-title">
          <span className="auth-kicker">UNA RED SOCIAL ABIERTA</span>
          <h1 id="auth-intro-title">Accede a Cuak.</h1>
          <p>Entra a tu cuenta o explora sin iniciar sesión.</p>
        </section>

        <section className="auth-panel">
          {view === 'entry' && (
            <>
              {vault && (
                <form className="auth-unlock" onSubmit={unlockAccount}>
                  <div className="auth-panel-icon">
                    <UnlockKeyhole aria-hidden="true" size={20} />
                  </div>
                  <h2>Desbloquear cuenta</h2>
                  <p className="auth-muted">
                    Hay una cuenta cifrada guardada en este navegador.
                  </p>
                  <label className="field-label" htmlFor="unlock-password">
                    Contraseña
                  </label>
                  <input
                    autoComplete="current-password"
                    id="unlock-password"
                    name="password"
                    required
                    type="password"
                  />
                  <button className="auth-button auth-primary" disabled={busy} type="submit">
                    {busy ? 'Desbloqueando…' : 'Desbloquear'}
                  </button>
                  <button
                    className="auth-button auth-quiet"
                    onClick={removeSavedVault}
                    type="button"
                  >
                    Eliminar copia cifrada de este dispositivo
                  </button>
                </form>
              )}
              {vaultError && (
                <p className="auth-alert" role="alert">
                  {vaultError} Puedes seguir explorando o elegir otra forma de entrar.
                </p>
              )}
              <div className="auth-entry-options">
                <h2>¿Cómo quieres entrar?</h2>
                <button
                  className="auth-button auth-primary"
                  onClick={() => openView('create')}
                  type="button"
                >
                  Crear cuenta
                </button>
                <button
                  className="auth-button auth-secondary"
                  onClick={() => openView('existing')}
                  type="button"
                >
                  Ya tengo una clave
                </button>
                <button className="auth-button auth-quiet" onClick={onExplore} type="button">
                  Solo explorar
                </button>
                <p className="auth-footnote">
                  Puedes explorar sin crear una cuenta. Tu ID público identifica tu cuenta.
                </p>
              </div>
            </>
          )}

          {view === 'create' && (
            <div className="auth-flow">
              <button className="back-button" onClick={() => openView('entry')} type="button">
                <ArrowLeft aria-hidden="true" size={17} /> Volver
              </button>
              <div className="auth-panel-icon">
                <KeyRound aria-hidden="true" size={20} />
              </div>
              <h2>Crear cuenta</h2>
              <p className="auth-muted">Tu clave se crea y cifra en este dispositivo.</p>
              <form className="auth-form" onSubmit={createAccount}>
                <label className="field-label" htmlFor="create-name">Nombre</label>
                <input
                  autoComplete="nickname"
                  id="create-name"
                  maxLength={40}
                  name="displayName"
                  placeholder="Cómo te verán"
                  required
                />
                <label className="field-label" htmlFor="create-password">Contraseña</label>
                <input
                  autoComplete="new-password"
                  id="create-password"
                  minLength={12}
                  name="password"
                  placeholder="Al menos 12 caracteres"
                  required
                  type="password"
                />
                <label className="field-label" htmlFor="create-password-confirm">
                  Repetir contraseña
                </label>
                <input
                  autoComplete="new-password"
                  id="create-password-confirm"
                  minLength={12}
                  name="passwordConfirmation"
                  required
                  type="password"
                />
                <p className="security-note">
                  <ShieldAlert aria-hidden="true" size={16} />
                  Esta clave es tu cuenta. Si la pierdes, no hay forma de recuperarla.
                </p>
                <button className="auth-button auth-primary" disabled={busy} type="submit">
                  {busy ? 'Creando cuenta…' : 'Crear Cuenta de Cuak'}
                </button>
              </form>
            </div>
          )}

          {view === 'existing' && (
            <div className="auth-flow">
              <button className="back-button" onClick={() => openView('entry')} type="button">
                <ArrowLeft aria-hidden="true" size={17} /> Volver
              </button>
              <div className="auth-panel-icon">
                <LockKeyhole aria-hidden="true" size={20} />
              </div>
              <h2>Ya tengo una clave</h2>
              <p className="auth-muted">Introduce tu clave secreta para continuar.</p>
              <div className="auth-methods">
                <button
                  className="auth-method"
                  onClick={() => openView('import')}
                  type="button"
                >
                  <span className="auth-method-icon"><KeyRound size={18} /></span>
                  <span>
                    <strong>Usar clave secreta</strong>
                    <small>Se cifrará en este dispositivo con una contraseña</small>
                  </span>
                  <span className="method-arrow">›</span>
                </button>
              </div>
              <details className="advanced-auth-options">
                <summary>Opciones avanzadas</summary>
                <div className="auth-methods">
                  <button
                    className="auth-method"
                    onClick={() => void connectNip07()}
                    type="button"
                  >
                    <span className="auth-method-icon"><UnlockKeyhole size={18} /></span>
                    <span>
                      <strong>Extensión de firma</strong>
                      <small>{hasNip07 ? 'Disponible en este navegador' : 'No detectada en este navegador'}</small>
                    </span>
                    <span className="method-arrow">›</span>
                  </button>
                  <button
                    className="auth-method"
                    onClick={() => openView('bunker')}
                    type="button"
                  >
                    <span className="auth-method-icon"><Smartphone size={18} /></span>
                    <span>
                      <strong>Aplicación de firma en otro dispositivo</strong>
                      <small>Conexión mediante un enlace privado</small>
                    </span>
                    <span className="method-arrow">›</span>
                  </button>
                </div>
              </details>
            </div>
          )}

          {view === 'import' && (
            <div className="auth-flow">
              <button className="back-button" onClick={() => openView('existing')} type="button">
                <ArrowLeft aria-hidden="true" size={17} /> Volver
              </button>
              <div className="auth-panel-icon">
                <KeyRound aria-hidden="true" size={20} />
              </div>
              <h2>Usar clave secreta</h2>
              <p className="auth-muted">
                Una aplicación maliciosa podría leer lo que pegues. Cuak no envía la clave a ningún servidor.
              </p>
              <form className="auth-form" onSubmit={importPrivateKey}>
                <label className="field-label" htmlFor="import-nsec">Clave secreta</label>
                <textarea
                  autoComplete="off"
                  id="import-nsec"
                  name="nsec"
                  placeholder="Pega aquí tu clave secreta"
                  required
                  rows={2}
                  spellCheck={false}
                />
                <label className="field-label" htmlFor="import-name">Nombre (opcional)</label>
                <input id="import-name" maxLength={40} name="displayName" placeholder="Mi cuenta" />
                <label className="field-label" htmlFor="import-password">
                  Contraseña para cifrar en este dispositivo
                </label>
                <input
                  autoComplete="new-password"
                  id="import-password"
                  minLength={12}
                  name="password"
                  required
                  type="password"
                />
                <label className="field-label" htmlFor="import-password-confirm">
                  Repetir contraseña
                </label>
                <input
                  autoComplete="new-password"
                  id="import-password-confirm"
                  minLength={12}
                  name="passwordConfirmation"
                  required
                  type="password"
                />
                <button className="auth-button auth-primary" disabled={busy} type="submit">
                  {busy ? 'Cifrando llave…' : 'Cifrar e importar'}
                </button>
              </form>
            </div>
          )}

          {view === 'bunker' && (
            <div className="auth-flow">
              <button className="back-button" onClick={() => openView('existing')} type="button">
                <ArrowLeft aria-hidden="true" size={17} /> Volver
              </button>
              <div className="auth-panel-icon">
                <Smartphone aria-hidden="true" size={20} />
              </div>
              <h2>Aplicación de firma en otro dispositivo</h2>
              <div className="auth-switch" role="tablist" aria-label="Método de conexión">
                <button
                  aria-selected={bunkerMode === 'bunker-uri'}
                  className={bunkerMode === 'bunker-uri' ? 'is-selected' : ''}
                  onClick={() => {
                    setBunkerMode('bunker-uri')
                    setError('')
                  }}
                  role="tab"
                  type="button"
                >
                  Tengo un bunker
                </button>
                <button
                  aria-selected={bunkerMode === 'nostr-connect'}
                  className={bunkerMode === 'nostr-connect' ? 'is-selected' : ''}
                  onClick={() => {
                    setBunkerMode('nostr-connect')
                    setError('')
                  }}
                  role="tab"
                  type="button"
                >
                  Otra aplicación
                </button>
              </div>
              {bunkerMode === 'bunker-uri' ? (
                <form className="auth-form" onSubmit={connectBunker}>
                  <p className="auth-muted">Pega el enlace privado de tu aplicación de firma.</p>
                  <label className="field-label" htmlFor="bunker-uri">Enlace del firmante</label>
                  <textarea
                    autoComplete="off"
                    id="bunker-uri"
                    name="bunkerUri"
                    placeholder="bunker://…"
                    required
                    rows={3}
                    spellCheck={false}
                  />
                  <button className="auth-button auth-primary" disabled={busy} type="submit">
                    {busy ? 'Esperando autorización…' : 'Conectar firmante'}
                  </button>
                </form>
              ) : (
                <div className="auth-form">
                  <p className="auth-muted">
                    Genera un enlace privado para pegarlo en tu aplicación de firma.
                    La llave de conexión solo vive en esta sesión.
                  </p>
                  {nostrConnectUri && (
                    <>
                      <label className="field-label" htmlFor="nostr-connect-uri">
                        Enlace para la aplicación de firma
                      </label>
                      <textarea
                        id="nostr-connect-uri"
                        readOnly
                        rows={4}
                        value={nostrConnectUri}
                      />
                    </>
                  )}
                  {!busy && !nostrConnectUri && (
                    <button
                      className="auth-button auth-primary"
                      onClick={() => void connectWithNostrConnect()}
                      type="button"
                    >
                      Generar enlace y esperar
                    </button>
                  )}
                  {nostrConnectUri && (
                    <>
                      <button
                        className="auth-button auth-secondary"
                        onClick={() => void copyNostrConnectUri()}
                        type="button"
                      >
                        <Copy aria-hidden="true" size={16} /> Copiar enlace
                      </button>
                      {busy && (
                        <button
                          className="auth-button auth-quiet"
                          onClick={() => abortConnection?.abort()}
                          type="button"
                        >
                          Cancelar conexión
                        </button>
                      )}
                      {!busy && (
                        <button
                          className="auth-button auth-quiet"
                          onClick={() => void connectWithNostrConnect()}
                          type="button"
                        >
                          Generar un enlace nuevo
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {view === 'backup' && backupDraft && (
            <div className="auth-flow backup-flow">
              {isNewAccountFlow && <span className="auth-kicker">PASO 2 DE 3</span>}
              <div className="auth-panel-icon warning-icon">
                <ShieldAlert aria-hidden="true" size={20} />
              </div>
              <h2>Respalda tu clave ahora</h2>
              <p className="backup-warning">
                Esta clave es tu cuenta. Si la pierdes, no hay forma de recuperarla.
              </p>
              <p className="auth-muted">
                Guárdala fuera de este dispositivo. No la compartas ni la pegues en sitios web.
              </p>
              <label className="field-label" htmlFor="backup-key">Tu clave secreta</label>
              <textarea
                className="backup-key"
                id="backup-key"
                readOnly
                rows={3}
                value={backupKey}
              />
              <div className="backup-actions">
                <button className="auth-button auth-secondary" onClick={() => void copyBackupKey()} type="button">
                  <Copy aria-hidden="true" size={16} />
                  {backupCopied ? 'Copiada' : 'Copiar llave'}
                </button>
                <button className="auth-button auth-secondary" onClick={downloadBackupKey} type="button">
                  <Download aria-hidden="true" size={16} />
                  {backupDownloaded ? 'Descargada' : 'Descargar archivo'}
                </button>
              </div>
              <form className="backup-confirm" onSubmit={confirmBackup}>
                <label>
                  <input
                    checked={backupAcknowledged}
                    onChange={(event) => setBackupAcknowledged(event.currentTarget.checked)}
                    type="checkbox"
                  />
                  <span>Confirmo que guardé mi llave en un lugar seguro.</span>
                </label>
                <button
                  className="auth-button auth-primary"
                  disabled={
                    busy ||
                    !backupAcknowledged ||
                    (!backupCopied && !backupDownloaded)
                  }
                  type="submit"
                >
                  <Check aria-hidden="true" size={17} />
                  Ya respaldé mi llave
                </button>
              </form>
            </div>
          )}

          {view === 'welcome' && backupDraft && (
            <div className="auth-flow welcome-flow">
              <span className="auth-kicker">PASO {welcomeStep === 1 ? '1' : '3'} DE 3</span>
              {welcomeStep === 1 ? (
                <>
                  <h2>Lo que publicas es público</h2>
                  <p className="auth-muted">
                    Cualquier persona puede ver y compartir tus publicaciones. Evita
                    incluir datos que no quieras hacer públicos.
                  </p>
                  <button
                    className="auth-button auth-primary"
                    onClick={() => setView('backup')}
                    type="button"
                  >
                    Siguiente: respaldar mi clave
                  </button>
                </>
              ) : (
                <>
                  <h2>Ya puedes empezar</h2>
                  <p className="auth-muted">
                    Puedes usar #cuak para encontrar a otras personas y añadir el
                    hashtag de tu país si quieres. Ninguno se añadirá automáticamente.
                  </p>
                  <button
                    className="button-secondary welcome-hashtag-link"
                    onClick={() => finishWelcome('/explorar?tag=cuak')}
                    type="button"
                  >
                    Explorar #cuak
                  </button>
                  <button
                    className="auth-button auth-primary"
                    onClick={() => finishWelcome()}
                    type="button"
                  >
                    Empezar a explorar
                  </button>
                </>
              )}
            </div>
          )}

          {error && <p className="auth-alert" role="alert">{error}</p>}
          {notice && <p className="auth-notice" role="status">{notice}</p>}
        </section>
      </div>

      <footer className="auth-footer">
        <span>Tu clave secreta no sale de este dispositivo.</span>
        <span>Cuak · Conversaciones abiertas</span>
      </footer>
    </main>
  )
}
