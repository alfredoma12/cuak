import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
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
import type { BunkerPointer } from 'nostr-tools/nip46'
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
import {
  clearAuthSessionHint,
  type AuthSessionHint,
  readAuthSessionHint,
  deleteRememberedPrivateKey,
  isAuthSessionHintCurrent,
  migrateRemoteSessionPersistence,
  readSharedAuthLogoutEpoch,
  saveRememberedPrivateKey,
  restoreRememberedPrivateKey,
  restoreRemoteSession,
  saveAuthSessionHint,
  setRemoteSessionPersistence,
  type SharedLogoutEpoch,
} from '../lib/auth/sessionPersistence'
import {
  disposeAuthSession,
  getAuthSessionGeneration,
  getSharedAuthLogoutEpoch,
  isAuthSessionGenerationCurrent,
  isSharedAuthLogoutEpochCurrent,
  UNKNOWN_SHARED_AUTH_EPOCH,
  setAuthSessionForGeneration,
  setSharedAuthLogoutEpoch,
  type AuthSession,
} from '../store/authStore'
import { useSessionPreferenceStore } from '../store/sessionPreferenceStore'
import { disposeBackupDraft, type BackupDraft } from '../lib/auth/backupDraft'
import { OfficialAccountCard } from './OfficialAccountCard'
import { DownloadAccess } from './DownloadAccess'
import { PwaInstallRecommendation } from './PwaInstall'
import { shouldEnableNeonGlyphs } from './NeonGlyphs/neonGlyphsSupport'

interface AuthSessionAttempt {
  generation: number
  sharedEpoch: SharedLogoutEpoch | null
}

export function isNip46ConnectionCancelled(signal?: AbortSignal): boolean {
  return signal?.aborted === true
}

export function readFormInput(
  event: Pick<FormEvent<HTMLFormElement>, 'currentTarget'>,
  name: string,
): string {
  const form = event.currentTarget
  return String(new FormData(form).get(name) ?? '')
}

async function captureAuthSessionAttempt(): Promise<AuthSessionAttempt> {
  const generation = getAuthSessionGeneration()
  if (getSharedAuthLogoutEpoch() === UNKNOWN_SHARED_AUTH_EPOCH) {
    return { generation, sharedEpoch: UNKNOWN_SHARED_AUTH_EPOCH }
  }
  try {
    return {
      generation,
      sharedEpoch: await readSharedAuthLogoutEpoch(),
    }
  } catch {
    return { generation, sharedEpoch: null }
  }
}
import { shortPublicId } from '../lib/display/publicId'
import { requestPersistentStorage } from '../lib/storage/persistentStorage'
import { isStandaloneMode } from '../lib/pwa/installRecommendation'

const NeonGlyphs = lazy(() => import('./NeonGlyphs/NeonGlyphs'))

const AUTH_NEON_COLORS = ['#a6f3fa', '#ea6fe0', '#6fd6f7', '#d351b6', '#5aaef0']
// Alternative palette: ['#1D9BF0', '#6EC6FF', '#90E0EF', '#48CAE4', '#CAF0F8']

function probeWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    if (!context) return false
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

declare global {
  interface Window {
    nostr?: WindowNostr
  }
}

type AuthView = 'entry' | 'create' | 'existing' | 'import' | 'bunker' | 'backup' | 'welcome'
type BunkerMode = 'bunker-uri' | 'nostr-connect'

const relayHints = ['wss://relay.damus.io', 'wss://nos.lol']

function readableError(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.'
}

export function AuthScreen({
  onExplore,
  message = '',
  requireUnlock = false,
}: {
  onExplore: () => void
  message?: string
  requireUnlock?: boolean
}) {
  const keepSessionOnDevice = useSessionPreferenceStore(
    (state) => state.keepSessionOnDevice,
  )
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
  const backupDraftRef = useRef<BackupDraft | null>(null)
  backupDraftRef.current = backupDraft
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
  const [neonGlyphsSupported, setNeonGlyphsSupported] = useState(false)
  const [documentHidden, setDocumentHidden] = useState(false)
  const [restoringSession, setRestoringSession] = useState(false)
  const [remoteSessionMigrationComplete, setRemoteSessionMigrationComplete] =
    useState(false)
  const [remoteSessionMigrationAuthorized, setRemoteSessionMigrationAuthorized] =
    useState(false)
  const [authSessionHintVerified, setAuthSessionHintVerified] = useState(false)
  const [restoreRequested, setRestoreRequested] = useState(false)
  const [sessionHint, setSessionHint] = useState(() => {
    try {
      return readAuthSessionHint()
    } catch {
      return null
    }
  })
  const standaloneWithoutSavedAccount = typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    isStandaloneMode(
      window.matchMedia('(display-mode: standalone)').matches,
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone),
    ) &&
    !vault &&
    (!sessionHint || sessionHint.method === 'local')

  const hasNip07 = typeof window !== 'undefined' && Boolean(window.nostr)

  useEffect(() => () => {
    disposeBackupDraft(backupDraftRef.current)
    backupDraftRef.current = null
  }, [])

  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateSupport = () => {
      const hardwareConcurrency = navigator.hardwareConcurrency
      const reducedMotion = motionPreference.matches
      if (reducedMotion || (hardwareConcurrency !== undefined && hardwareConcurrency <= 2)) {
        setNeonGlyphsSupported(false)
        return
      }
      setNeonGlyphsSupported(shouldEnableNeonGlyphs({
        reducedMotion,
        hardwareConcurrency,
        webgl2Available: probeWebGL2(),
      }))
    }
    updateSupport()
    motionPreference.addEventListener?.('change', updateSupport)
    return () => motionPreference.removeEventListener?.('change', updateSupport)
  }, [])

  useEffect(() => {
    const updateVisibility = () => setDocumentHidden(document.hidden)
    updateVisibility()
    document.addEventListener('visibilitychange', updateVisibility)
    return () => document.removeEventListener('visibilitychange', updateVisibility)
  }, [])

  useEffect(() => {
    if (message) setNotice(message)
  }, [message])

  useEffect(() => {
    if (!requireUnlock) return
    disposeBackupDraft(backupDraftRef.current)
    backupDraftRef.current = null
    setBackupDraft(null)
    setView('entry')
    setIsNewAccountFlow(false)
    setWelcomeStep(1)
  }, [requireUnlock])

  useEffect(() => {
    let cancelled = false
    async function migrateRemoteSession() {
      try {
        const migration = await migrateRemoteSessionPersistence()
        if (cancelled) return
        const sharedEpoch = migration.sharedEpoch
        if (getSharedAuthLogoutEpoch() !== UNKNOWN_SHARED_AUTH_EPOCH) {
          setSharedAuthLogoutEpoch(sharedEpoch)
        }
        setRemoteSessionMigrationAuthorized(migration.authorized)
        const hint = sessionHint ?? readAuthSessionHint()
        if (hint && !isAuthSessionHintCurrent(hint, sharedEpoch)) {
          clearAuthSessionHint()
          setSessionHint(null)
          setRemoteSessionMigrationAuthorized(false)
          setAuthSessionHintVerified(true)
          setNotice('La sesión guardada quedó invalidada. Conecta de nuevo para continuar.')
          if (!cancelled) setRemoteSessionMigrationComplete(true)
          return
        }
        setAuthSessionHintVerified(true)
        if (!migration.authorized && hint?.method === 'nip46') {
          clearAuthSessionHint()
          setSessionHint(null)
          setNotice(
            migration.removed
              ? 'Se eliminó una conexión NIP-46 guardada sin autorización vigente. Conecta de nuevo para continuar.'
              : 'La conexión NIP-46 no se guardó en este dispositivo. Conecta de nuevo para continuar.',
          )
        } else if (migration.removed) {
          setNotice('Se eliminó una conexión NIP-46 guardada sin autorización vigente.')
        }
        if (!cancelled) setRemoteSessionMigrationComplete(true)
      } catch (reason) {
        if (!cancelled) {
          setError(readableError(reason))
          const hint = sessionHint ?? readAuthSessionHint()
          if (hint?.method === 'nip46') {
            try {
              clearAuthSessionHint()
            } catch (clearError) {
              setError(
                `${readableError(reason)} No se pudo borrar el recordatorio de la conexión guardada: ${readableError(clearError)}`,
              )
            }
            setSessionHint(null)
            setNotice('No se pudo validar el acceso NIP-46 guardado. Conecta de nuevo para continuar.')
          } else {
            setNotice('')
          }
          setSharedAuthLogoutEpoch(null)
          setRemoteSessionMigrationAuthorized(false)
          setAuthSessionHintVerified(false)
          setRemoteSessionMigrationComplete(true)
        }
      }
    }
    void migrateRemoteSession()
    return () => {
      cancelled = true
    }
  }, [sessionHint])

  useEffect(() => {
    if (
      !remoteSessionMigrationComplete ||
      !authSessionHintVerified ||
      view !== 'entry' ||
      (requireUnlock &&
        (!restoreRequested || sessionHint?.method === 'local'))
    ) return
    let cancelled = false
    let savedHint: AuthSessionHint | null
    try {
      savedHint = sessionHint ?? readAuthSessionHint()
    } catch (reason) {
      showError(reason)
      return
    }
    if (!savedHint) return
    if (savedHint.method === 'nip46' && !remoteSessionMigrationAuthorized) return

    async function restoreSession(hint: AuthSessionHint) {
      setRestoringSession(true)
      const attempt = await captureAuthSessionAttempt()
      const isCurrentAttempt = async () =>
        !cancelled &&
        isAuthSessionGenerationCurrent(attempt.generation) &&
        await isSharedAuthLogoutEpochCurrent(attempt.sharedEpoch)
      try {
        if (!(await isCurrentAttempt())) return
        if (hint.method === 'local') {
          if (!vault) throw new Error('No se encontró la copia cifrada de esta cuenta.')
          if (!keepSessionOnDevice || !vault.pubkey) return
          const privateKey = await restoreRememberedPrivateKey(vault.pubkey)
          if (!(await isCurrentAttempt())) {
            privateKey?.fill(0)
            return
          }
          if (!privateKey) {
            throw new Error(
              'No se pudo restaurar la clave guardada en este dispositivo. Desbloquea la copia cifrada con tu contraseña o vuelve a entrar con tu clave respaldada.',
            )
          }
          const pubkey = getPublicKey(privateKey)
          if (pubkey !== vault.pubkey) {
            privateKey.fill(0)
            throw new Error('La clave guardada no coincide con esta cuenta.')
          }
          const activated = setAuthSessionForGeneration({
            pubkey,
            npub: npubEncode(pubkey),
            displayName: vault.displayName ?? hint.displayName,
            method: 'local',
            privateKey,
            backupConfirmed: true,
          }, attempt.generation, attempt.sharedEpoch)
          if (!activated) privateKey.fill(0)
          return
        }

        if (hint.method === 'nip07') {
          if (!window.nostr) {
            throw new Error('No se encontró la extensión de firma para restablecer la cuenta.')
          }
          const pubkey = await window.nostr.getPublicKey()
          if (!(await isCurrentAttempt())) return
          if (pubkey.toLowerCase() !== hint.pubkey) {
            throw new Error('La extensión está conectada a una cuenta distinta.')
          }
          const normalizedPubkey = pubkey.toLowerCase()
          setAuthSessionForGeneration({
            pubkey: normalizedPubkey,
            npub: npubEncode(normalizedPubkey),
            displayName: hint.displayName,
            method: 'nip07',
            privateKey: null,
            backupConfirmed: true,
          }, attempt.generation, attempt.sharedEpoch)
          return
        }

        const saved = await restoreRemoteSession()
        if (!saved) throw new Error('No se encontró la conexión guardada. Vuelve a conectarla.')
        const clientKey = saved.clientKey
        if (!(await isCurrentAttempt())) {
          clientKey.fill(0)
          return
        }
        const pool = new SimplePool()
        let signer: BunkerSigner | null = null
        try {
          if (saved.bunkerPointer) {
            signer = BunkerSigner.fromBunker(clientKey, saved.bunkerPointer, {
              pool,
              timeout: 60_000,
            })
            await signer.connect({ name: 'Cuak', url: window.location.origin })
            if (!(await isCurrentAttempt())) {
              clientKey.fill(0)
              await signer.close()
              pool.close(saved.relays)
              return
            }
          } else {
            signer = await BunkerSigner.fromURI(
              clientKey,
              saved.uri,
              { pool, timeout: 60_000 },
              60_000,
            )
          }
          const pubkey = await signer.getPublicKey()
          if (!(await isCurrentAttempt())) {
            clientKey.fill(0)
            await signer.close()
            pool.close(saved.relays)
            return
          }
          if (pubkey.toLowerCase() !== hint.pubkey || pubkey.toLowerCase() !== saved.pubkey.toLowerCase()) {
            throw new Error('La conexión guardada pertenece a otra cuenta.')
          }
          const normalizedPubkey = pubkey.toLowerCase()
          const activated = setAuthSessionForGeneration({
            pubkey: normalizedPubkey,
            npub: npubEncode(normalizedPubkey),
            displayName: hint.displayName,
            method: 'nip46',
            privateKey: null,
            backupConfirmed: true,
            bunkerSigner: signer,
            bunkerPool: pool,
            bunkerClientKey: clientKey,
            bunkerRelays: saved.relays,
            bunkerConnection: {
              uri: saved.uri,
              ...(saved.bunkerPointer
                ? { bunkerPointer: saved.bunkerPointer }
                : {}),
            },
          }, attempt.generation, attempt.sharedEpoch)
          if (!activated) {
            clientKey.fill(0)
            await signer.close()
            pool.close(saved.relays)
          }
        } catch (reason) {
          clientKey.fill(0)
          await signer?.close()
          pool.close(saved.relays)
          throw reason
        }
      } catch (reason) {
        if (!cancelled && isAuthSessionGenerationCurrent(attempt.generation)) {
          showError(reason)
        }
      } finally {
        if (!cancelled) {
          setRestoringSession(false)
          setRestoreRequested(false)
        }
      }
    }

    void restoreSession(savedHint)
    return () => {
      cancelled = true
    }
  }, [
    keepSessionOnDevice,
    remoteSessionMigrationAuthorized,
    remoteSessionMigrationComplete,
    authSessionHintVerified,
    requireUnlock,
    restoreRequested,
    sessionHint,
    vault,
    view,
  ])

  useEffect(() => {
    if (!backupDraft) return
    let timeout = 0
    const expireBackupFlow = () => {
      disposeBackupDraft(backupDraft)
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

  async function requestStoragePersistenceWarning(): Promise<string> {
    try {
      const status = await requestPersistentStorage()
      return status === 'granted'
        ? ''
        : 'El almacenamiento persistente no fue concedido. El sistema podría borrar los datos de este dispositivo; conserva tu clave respaldada.'
    } catch (reason) {
      return `No se pudo solicitar almacenamiento persistente: ${readableError(reason)} Conserva tu clave respaldada.`
    }
  }

  function openView(nextView: AuthView) {
    setError('')
    setNotice('')
    setView(nextView)
  }

  async function removeSavedVault() {
    const confirmed = window.confirm(
      'Esto elimina solo la copia cifrada de este navegador, no tu Cuenta de Cuak. Si no tienes otra copia de la clave, podrías perder el acceso para siempre. ¿Quieres continuar?',
    )
    if (!confirmed) return

    try {
      removeEncryptedVault()
      await deleteRememberedPrivateKey()
      clearAuthSessionHint()
      useSessionPreferenceStore.getState().setKeepSessionOnDevice(false)
      setVault(null)
      setSessionHint(null)
      setVaultError('')
      setNotice('Se eliminó la copia cifrada de este navegador.')
      setError('')
    } catch (reason) {
      showError(reason)
    }
  }

  async function activateSession(
    session: AuthSession,
    attempt: AuthSessionAttempt,
    abortSignal?: AbortSignal,
  ): Promise<boolean> {
    if (isNip46ConnectionCancelled(abortSignal)) {
      await disposeAuthSession(session)
      return false
    }
    const attemptIsCurrent = isAuthSessionGenerationCurrent(attempt.generation) &&
      await isSharedAuthLogoutEpochCurrent(attempt.sharedEpoch)
    if (isNip46ConnectionCancelled(abortSignal)) {
      await disposeAuthSession(session)
      return false
    }
    if (!attemptIsCurrent) {
      try {
        await disposeAuthSession(session)
      } finally {
        if (session.method === 'local' && keepSessionOnDevice) {
          await deleteRememberedPrivateKey()
        } else if (session.method === 'nip46') {
          await setRemoteSessionPersistence(false)
        }
      }
      setNotice('La sesión cambió durante la autenticación. Vuelve a intentarlo.')
      return false
    }
    setSharedAuthLogoutEpoch(attempt.sharedEpoch)
    try {
      saveAuthSessionHint({
        method: session.method,
        pubkey: session.pubkey.toLowerCase(),
        displayName: session.displayName,
        ...(attempt.sharedEpoch === null
          ? {}
          : { sharedLogoutEpoch: attempt.sharedEpoch }),
      })
      setSessionHint(readAuthSessionHint())
    } catch (reason) {
      setNotice(`No se pudo recordar esta cuenta en el dispositivo: ${readableError(reason)}`)
    }
    const activated = setAuthSessionForGeneration(
      session,
      attempt.generation,
      attempt.sharedEpoch,
    )
    if (!activated) await disposeAuthSession(session)
    return activated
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
      const persistenceWarning = await requestStoragePersistenceWarning()
      if (persistenceWarning) setNotice(persistenceWarning)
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
    const password = readFormInput(event, 'password')
    const attempt = await captureAuthSessionAttempt()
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

      if (keepSessionOnDevice) {
        const persistenceWarning = await requestStoragePersistenceWarning()
        try {
          await saveRememberedPrivateKey(pubkey, privateKey)
          if (persistenceWarning) setNotice(persistenceWarning)
        } catch (reason) {
          setNotice(
            `No se pudo habilitar el acceso en este dispositivo: ${readableError(reason)}`,
          )
        }
      }
      await activateSession({
        pubkey,
        npub: npubEncode(pubkey),
        displayName: payload.displayName,
        method: 'local',
        privateKey,
        backupConfirmed: true,
      }, attempt)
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
    const attempt = await captureAuthSessionAttempt()
    try {
      if (!window.nostr) {
        throw new Error('No se detectó una extensión de firma en este navegador.')
      }
      const pubkey = await window.nostr.getPublicKey()
      if (!/^[0-9a-f]{64}$/i.test(pubkey)) {
        throw new Error('La extensión devolvió una clave pública no válida.')
      }
      const normalizedPubkey = pubkey.toLowerCase()
      await activateSession({
        pubkey: normalizedPubkey,
        npub: npubEncode(normalizedPubkey),
        displayName: `@${shortPublicId(normalizedPubkey)}`,
        method: 'nip07',
        privateKey: null,
        backupConfirmed: true,
      }, attempt)
    } catch (reason) {
      showError(reason)
    } finally {
      setBusy(false)
    }
  }

  async function completeRemoteSession(
    pubkey: string,
    signer: BunkerSigner,
    pool: SimplePool,
    clientKey: Uint8Array,
    relays: string[],
    uri: string,
    attempt: AuthSessionAttempt,
    bunkerPointer?: BunkerPointer,
    abortSignal?: AbortSignal,
  ) {
    if (isNip46ConnectionCancelled(abortSignal)) {
      clientKey.fill(0)
      await signer.close()
      pool.close(relays)
      return
    }
    if (!/^[0-9a-f]{64}$/i.test(pubkey)) {
      throw new Error('El firmante devolvió una clave pública no válida.')
    }
    const normalizedPubkey = pubkey.toLowerCase()
    const npub = npubEncode(normalizedPubkey)
    const session: AuthSession = {
      pubkey: normalizedPubkey,
      npub,
      displayName: `@${shortPublicId(normalizedPubkey)}`,
      method: 'nip46',
      privateKey: null,
      backupConfirmed: true,
      bunkerSigner: signer,
      bunkerPool: pool,
      bunkerClientKey: clientKey,
      bunkerRelays: relays,
      bunkerConnection: {
        uri,
        ...(bunkerPointer ? { bunkerPointer } : {}),
      },
    }
    if (
      !isAuthSessionGenerationCurrent(attempt.generation) ||
      !(await isSharedAuthLogoutEpochCurrent(attempt.sharedEpoch))
    ) {
      await disposeAuthSession(session)
      return
    }
    if (isNip46ConnectionCancelled(abortSignal)) {
      await disposeAuthSession(session)
      return
    }
    try {
      await setRemoteSessionPersistence(keepSessionOnDevice, {
        uri,
        pubkey: normalizedPubkey,
        relays,
        clientKey: Array.from(clientKey),
        bunkerPointer,
      })
    } catch (reason) {
      setNotice(
        keepSessionOnDevice
          ? `La conexión funcionará, pero no se pudo guardar para la próxima visita: ${readableError(reason)}`
          : `La conexión funcionará, pero no se pudo borrar un acceso guardado anterior: ${readableError(reason)}`,
      )
    }
    if (abortSignal?.aborted) {
      await disposeAuthSession(session)
      await setRemoteSessionPersistence(false)
      return
    }
    await activateSession(session, attempt, abortSignal)
  }

  async function connectBunker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    const input = readFormInput(event, 'bunkerUri').trim()
    const attempt = await captureAuthSessionAttempt()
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
      await completeRemoteSession(
        pubkey,
        signer,
        pool,
        clientKey,
        relays,
        input,
        attempt,
        pointer,
      )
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
    const attempt = await captureAuthSessionAttempt()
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
      if (isNip46ConnectionCancelled(controller.signal)) {
        clientKey.fill(0)
        await signer.close()
        pool.close(relayHints)
        return
      }
      await completeRemoteSession(
        pubkey,
        signer,
        pool,
        clientKey,
        relayHints,
        uri,
        attempt,
        undefined,
        controller.signal,
      )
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

    const attempt = await captureAuthSessionAttempt()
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
        const sessionPrivateKey = backupDraft.privateKey.slice()
        await activateSession({
          pubkey,
          npub: npubEncode(pubkey),
          displayName: backupDraft.displayName,
          method: 'local',
          privateKey: sessionPrivateKey,
          backupConfirmed: true,
        }, attempt)
        disposeBackupDraft(backupDraft)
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
        const persistenceWarning = await requestStoragePersistenceWarning()
        if (persistenceWarning) setNotice(persistenceWarning)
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

  const onboardingSession: AuthSession | undefined =
    backupDraft && isNewAccountFlow && welcomeStep === 3
      ? {
          pubkey: getPublicKey(backupDraft.privateKey),
          npub: npubEncode(getPublicKey(backupDraft.privateKey)),
          displayName: backupDraft.displayName,
          method: 'local',
          privateKey: backupDraft.privateKey,
          backupConfirmed: true,
          localGeneration: getAuthSessionGeneration(),
          sharedLogoutEpoch: getSharedAuthLogoutEpoch(),
        }
      : undefined

  async function finishWelcome(destination?: string) {
    if (!backupDraft || !isNewAccountFlow || welcomeStep !== 3) return
    const attempt = await captureAuthSessionAttempt()
    const pubkey = getPublicKey(backupDraft.privateKey)
    const sessionPrivateKey = backupDraft.privateKey.slice()
    await activateSession({
      pubkey,
      npub: npubEncode(pubkey),
      displayName: backupDraft.displayName,
      method: 'local',
      privateKey: sessionPrivateKey,
      backupConfirmed: true,
    }, attempt)
    disposeBackupDraft(backupDraft)
    setBackupDraft(null)
    setIsNewAccountFlow(false)
    if (destination) window.location.hash = destination
  }

  return (
    <main className="auth-screen">
      {view === 'entry' && neonGlyphsSupported && (
        <div aria-hidden="true" className="auth-neon-background">
          <Suspense fallback={<div className="auth-neon-loading" />}>
            <NeonGlyphs
              aberration={0.5}
              brightness={0.7}
              burstOnClick={false}
              characters="CUAK0123456789#$%&*+=<>?!"
              cellSize={16}
              colors={AUTH_NEON_COLORS}
              depth={12}
              dpr={1}
              density={0.1}
              fade={0.75}
              flicker={0.5}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
              glow={0.75}
              intro
              lightMode={false}
              mouseInteraction
              opacity={0.55}
              paused={documentHidden || Boolean(vault)}
              perspective={60}
              rotation={0}
              scramble={0.5}
              speed={0.15}
              sway={0.5}
              tilt={25}
              trails={0.25}
              turn={0}
              variation={0}
            />
          </Suspense>
          <div className="auth-neon-scrim" />
        </div>
      )}
      <header className="auth-header">
        <a aria-label="Cuak" className="brand auth-brand" href="#/">
          <img
            alt=""
            aria-hidden="true"
            className="brand-logo"
            src="/pato.png"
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
              {standaloneWithoutSavedAccount && (
                <p className="auth-notice" role="status">
                  Esta app instalada no comparte la cuenta del navegador. Entra con tu clave respaldada.
                </p>
              )}
              {vault && (
                <form className="auth-unlock" onSubmit={unlockAccount}>
                  <div className="auth-panel-icon">
                    <UnlockKeyhole aria-hidden="true" size={20} />
                  </div>
                  <h2>
                    Desbloquear {vault.displayName || sessionHint?.displayName || 'cuenta guardada'}
                  </h2>
                  <p className="auth-muted">
                    Escribe tu contraseña para volver a entrar.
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
                    onClick={() => void removeSavedVault()}
                    type="button"
                  >
                    Eliminar copia cifrada de este dispositivo
                  </button>
                </form>
              )}
              {requireUnlock && !vault && sessionHint && (
                <div className="auth-unlock">
                  <div className="auth-panel-icon">
                    <UnlockKeyhole aria-hidden="true" size={20} />
                  </div>
                  <h2>Cuenta de {sessionHint.displayName}</h2>
                  <p className="auth-muted">Tu sesión está bloqueada.</p>
                  {sessionHint.method === 'nip07' || sessionHint.method === 'nip46' ? (
                    <button
                      className="auth-button auth-primary"
                      disabled={restoringSession}
                      onClick={() => setRestoreRequested(true)}
                      type="button"
                    >
                      {restoringSession ? 'Conectando…' : 'Desbloquear cuenta'}
                    </button>
                  ) : (
                    <>
                      <p className="auth-alert" role="alert">
                        No se encontró la copia cifrada de esta cuenta. Puedes volver a entrar con tu clave respaldada.
                      </p>
                      <button
                        className="auth-button auth-secondary"
                        onClick={() => openView('existing')}
                        type="button"
                      >
                        Ya tengo una clave
                      </button>
                    </>
                  )}
                </div>
              )}
              {restoringSession && !requireUnlock && (
                <p className="auth-muted" role="status">Restableciendo tu sesión…</p>
              )}
              {sessionHint && !vault && !requireUnlock && error && (
                <div className="auth-entry-options">
                  {sessionHint.method === 'local' ? (
                    <button
                      className="auth-button auth-primary"
                      onClick={() => openView('existing')}
                      type="button"
                    >
                      Ya tengo una clave
                    </button>
                  ) : (
                    <button
                      className="auth-button auth-primary"
                      disabled={restoringSession}
                      onClick={() => {
                        setError('')
                        setRestoreRequested(true)
                      }}
                      type="button"
                    >
                      {restoringSession ? 'Conectando…' : 'Reintentar conexión guardada'}
                    </button>
                  )}
                  <button
                    className="auth-button auth-quiet"
                    onClick={() => openView('existing')}
                    type="button"
                  >
                    Usar otra cuenta
                  </button>
                </div>
              )}
              {vaultError && (
                <p className="auth-alert" role="alert">
                  {vaultError} Puedes seguir explorando o elegir otra forma de entrar.
                </p>
              )}
              {!vault && !sessionHint && (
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
              )}
              {!vault && !sessionHint && !requireUnlock && (
                <PwaInstallRecommendation />
              )}
              {view === 'entry' && (
                <DownloadAccess
                  className="auth-download-link"
                  instructionsClassName="auth-download-instructions"
                >
                  Descargar para Android
                </DownloadAccess>
              )}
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
                    Latinoamérica reúne notas con hashtags de país. También puedes
                    usar Mundo o seguir cuentas; ningún hashtag se añadirá automáticamente.
                  </p>
                  <button
                    className="button-secondary welcome-hashtag-link"
                    onClick={() => finishWelcome('/explorar?tag=cuak')}
                    type="button"
                  >
                    Explorar #cuak
                  </button>
                  {onboardingSession && (
                    <OfficialAccountCard sessionOverride={onboardingSession} />
                  )}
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
