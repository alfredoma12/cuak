import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { LockKeyhole, Plus } from 'lucide-react'
import { AuthScreen } from './components/AuthScreen'
import { MobileHeader } from './components/MobileHeader'
import { MobileNav } from './components/MobileNav'
import { ComposerModalHost } from './components/ComposerModalHost'
import { AppBackground } from './components/AppBackground'
import { RightRail } from './components/RightRail'
import { Sidebar } from './components/Sidebar'
import { Home } from './pages/Home'
const Settings = lazy(() => import('./pages/Settings').then((module) => ({ default: module.Settings })))
const Thread = lazy(() => import('./pages/Thread').then((module) => ({ default: module.Thread })))
const ProfilePage = lazy(() => import('./pages/Profile').then((module) => ({ default: module.ProfilePage })))
const ConnectionsPage = lazy(() => import('./pages/Connections').then((module) => ({ default: module.ConnectionsPage })))
const Explore = lazy(() => import('./pages/Explore').then((module) => ({ default: module.Explore })))
const NotificationsPage = lazy(() => import('./pages/Notifications').then((module) => ({ default: module.NotificationsPage })))
const RulesPage = lazy(() => import('./pages/Rules').then((module) => ({ default: module.RulesPage })))
const PrivacyPage = lazy(() => import('./pages/Privacy').then((module) => ({ default: module.PrivacyPage })))
const DownloadPage = lazy(() => import('./pages/Download').then((module) => ({ default: module.DownloadPage })))
import { RelayConnectionMonitor } from './hooks/useRelayMonitor'
import {
  invalidateAuthSession,
  isAuthSessionCurrent,
  setCrossTabLogoutSyncAvailable,
  setSharedAuthLogoutEpoch,
  UNKNOWN_SHARED_AUTH_EPOCH,
  useAuthStore,
} from './store/authStore'
import { useComposerStore, type ComposerIntent } from './store/composerStore'
import { useRelayStore } from './store/relayStore'
import { useNip65RelayList } from './lib/nostr/nip65'
import { useNotifications } from './hooks/useNotifications'
import { useMuteListSync } from './hooks/useMuteListSync'
import { useQueryClient } from '@tanstack/react-query'
import { PwaStatus } from './components/PwaStatus'
import {
  advanceSharedAuthLogoutEpoch,
  clearSavedSessionKeys,
  clearAuthSessionHint,
} from './lib/auth/sessionPersistence'
import { useSessionPreferenceStore } from './store/sessionPreferenceStore'
import { PwaInstallCoordinator } from './components/PwaInstall'
import { PageRefreshStatus } from './hooks/usePageRefresh'
import { getPageRefreshKey } from './lib/navigation/pageRefresh'
import {
  openMobileComposer,
  shouldShowMobileComposeButton,
} from './lib/navigation/mobileComposer'
import { useHomeFeedStore } from './store/homeFeedStore'
import { useProfiles } from './hooks/useProfiles'
import { updateComposerViewportVariables } from './lib/navigation/composerViewport'
import { DownloadAccess } from './components/DownloadAccess'
import { getCurrentDevicePlatform, getDownloadAccessMode } from './lib/platform/downloadAccess'
import { APK_URL } from './config/android'
import { useTwaMode } from './hooks/useTwaMode'
import { createAuthLogoutSync, type AuthLogoutSync } from './lib/auth/sessionLogoutSync'

const pageTitles: Record<string, string> = {
  '/explorar': 'Explorar',
  '/notificaciones': 'Notificaciones',
  '/reglas': 'Reglas de Cuak',
  '/privacidad': 'Privacidad',
  '/descargar': 'Descargar Cuak',
}

function AppLayout() {
  const { pathname } = useLocation()
  const isTwa = useTwaMode()
  const homeTab = useHomeFeedStore((state) => state.activeTab)
  const refreshKey = getPageRefreshKey(pathname, homeTab)
  const session = useAuthStore((state) => state.session)
  useProfiles(session ? [session.pubkey] : [])
  const configuredRelays = useRelayStore((state) => state.relays)
  const setUserRelayList = useRelayStore((state) => state.setUserRelayList)
  const clearUserRelayList = useRelayStore((state) => state.clearUserRelayList)
  const relayListQuery = useNip65RelayList(session?.pubkey, configuredRelays)
  const readOnly = useAuthStore((state) => state.readOnly)
  const enterReadOnly = useAuthStore((state) => state.enterReadOnly)
  const notifications = useNotifications(session?.pubkey)
  useEffect(() => {
    const sectionTitle = pageTitles[pathname]
    document.title = notifications.unreadCount > 0
      ? `${notifications.unreadCount} sin leer · ${sectionTitle ?? 'Cuak'}`
      : sectionTitle
        ? `${sectionTitle} · Cuak`
        : 'Cuak — conversaciones abiertas'

    if (!('setAppBadge' in navigator) && !('clearAppBadge' in navigator)) return
    const badgeNavigator = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>
      clearAppBadge?: () => Promise<void>
    }
    const updateBadge = notifications.unreadCount > 0
      ? badgeNavigator.setAppBadge?.(notifications.unreadCount)
      : badgeNavigator.clearAppBadge?.()
    void updateBadge?.catch((error: unknown) => {
      if (import.meta.env.DEV) {
        console.warn('[Cuak dev] No se pudo actualizar la insignia de la app.', error)
      }
    })
  }, [notifications.unreadCount, pathname])
  useMuteListSync()
  const queryClient = useQueryClient()
  const [authMessage, setAuthMessage] = useState('')
  const [sessionError, setSessionError] = useState('')
  const [requireUnlock, setRequireUnlock] = useState(false)
  const [keyboardVisible, setKeyboardVisible] = useState(false)
  const logoutSyncRef = useRef<AuthLogoutSync | null>(null)
  const logoutBroadcastedRef = useRef(false)
  const composerIntent = useComposerStore((state) => state.intent)
  const inactivityTimeout = useSessionPreferenceStore(
    (state) => state.inactivityTimeout,
  )
  const setKeepSessionOnDevice = useSessionPreferenceStore(
    (state) => state.setKeepSessionOnDevice,
  )
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const updateViewport = () => {
      updateComposerViewportVariables(document.documentElement.style, viewport)
      setKeyboardVisible(
        window.innerWidth <= 768 && window.innerHeight - viewport.height > 120,
      )
    }
    updateViewport()
    viewport.addEventListener('resize', updateViewport)
    viewport.addEventListener('scroll', updateViewport)
    return () => {
      viewport.removeEventListener('resize', updateViewport)
      viewport.removeEventListener('scroll', updateViewport)
      document.documentElement.style.removeProperty('--visual-viewport-height')
      document.documentElement.style.removeProperty('--visual-viewport-offset-top')
      document.documentElement.style.removeProperty('--composer-screen-height')
      setKeyboardVisible(false)
    }
  }, [])

  useEffect(() => {
    clearUserRelayList()
  }, [session?.pubkey, clearUserRelayList])

  useEffect(() => {
    if (session && relayListQuery.data) {
      setUserRelayList(session.pubkey, relayListQuery.data.read, relayListQuery.data.write)
    }
  }, [relayListQuery.data, session, setUserRelayList])

  const lockSession = useCallback(
    async (message = '', explicitLogout = false, notifyOtherTabs = false) => {
      const disposal = invalidateAuthSession().then(
        () => ({ ok: true as const }),
        (error: unknown) => ({ ok: false as const, error }),
      )
      const epochUpdate = explicitLogout
        ? advanceSharedAuthLogoutEpoch().then(
            (epoch) => ({ ok: true as const, epoch }),
            (error: unknown) => ({ ok: false as const, error }),
          )
        : Promise.resolve(null)
      const [disposalResult, epochResult] = await Promise.all([
        disposal,
        epochUpdate,
      ])
      if (!disposalResult.ok) {
        setSessionError(
          disposalResult.error instanceof Error
            ? `No se pudo cerrar el firmante correctamente: ${disposalResult.error.message}`
            : 'No se pudo cerrar el firmante correctamente.',
        )
      }
      if (explicitLogout) {
        if (epochResult?.ok) {
          setSharedAuthLogoutEpoch(epochResult.epoch)
        } else {
          setSharedAuthLogoutEpoch(UNKNOWN_SHARED_AUTH_EPOCH)
          setSessionError(
            epochResult?.error instanceof Error
              ? `La sesión se cerró, pero no se pudo guardar la invalidación compartida: ${epochResult.error.message}`
              : 'La sesión se cerró, pero no se pudo guardar la invalidación compartida.',
          )
        }
      }
      queryClient.clear()
      if (explicitLogout) {
        try {
          clearAuthSessionHint()
          localStorage.removeItem('cuak-notifications')
          localStorage.removeItem('cuak-contact-lists')
        } catch (error) {
          setSessionError(
            error instanceof Error
              ? `La sesión se cerró, pero no se pudieron borrar todos sus datos locales: ${error.message}`
              : 'La sesión se cerró, pero no se pudieron borrar todos sus datos locales.',
          )
        }
        try {
          setKeepSessionOnDevice(false)
        } catch (error) {
          setSessionError(
            error instanceof Error
              ? `La sesión se cerró, pero no se pudo actualizar la preferencia del dispositivo: ${error.message}`
              : 'La sesión se cerró, pero no se pudo actualizar la preferencia del dispositivo.',
          )
        }
        try {
          await clearSavedSessionKeys()
        } catch (error) {
          setSessionError(
            error instanceof Error
              ? `La sesión se cerró, pero no se pudo borrar el acceso guardado: ${error.message}`
              : 'La sesión se cerró, pero no se pudo borrar el acceso guardado.',
          )
        }
        if ('caches' in window) {
          void caches.keys().then((names) =>
            Promise.all(
              names
                .filter((name) => name.includes('cuak-data') || name.includes('runtime'))
                .map((name) => caches.delete(name)),
            ),
          ).catch((error: unknown) => {
            setSessionError(
              error instanceof Error
                ? `La sesión se cerró, pero no se pudieron limpiar las cachés: ${error.message}`
                : 'La sesión se cerró, pero no se pudieron limpiar las cachés.',
            )
          })
        }
      }
      if (notifyOtherTabs && !logoutBroadcastedRef.current) {
        const broadcasted = logoutSyncRef.current?.broadcastLogout() ?? false
        logoutBroadcastedRef.current = broadcasted
        if (!broadcasted) {
          setSessionError(
            'La sesión se cerró, pero no se pudo avisar a las otras pestañas abiertas.',
          )
        }
      }
      setAuthMessage(message)
      setRequireUnlock(true)
    },
    [queryClient, setKeepSessionOnDevice],
  )

  useEffect(() => {
    const sync = createAuthLogoutSync(() => {
      try {
        useSessionPreferenceStore.getState().setKeepSessionOnDevice(false)
      } catch (error) {
        setSessionError(
          error instanceof Error
            ? `No se pudo actualizar la preferencia del dispositivo: ${error.message}`
            : 'No se pudo actualizar la preferencia del dispositivo.',
        )
      }
      void lockSession()
    })
    logoutSyncRef.current = sync
    setCrossTabLogoutSyncAvailable(sync.transportAvailable)
    return () => {
      sync.close()
      setCrossTabLogoutSyncAvailable(false)
      if (logoutSyncRef.current === sync) logoutSyncRef.current = null
    }
  }, [lockSession])

  useEffect(() => {
    if (session) logoutBroadcastedRef.current = false
  }, [session])

  useEffect(() => {
    if (!session) return
    let active = true
    const validateSession = async () => {
      const isCurrent = await isAuthSessionCurrent(session)
      if (
        active &&
        !isCurrent &&
        useAuthStore.getState().session === session
      ) {
        void lockSession('La sesión dejó de estar vigente. Conecta de nuevo para continuar.')
      }
    }
    const interval = window.setInterval(() => {
      void validateSession()
    }, 2_000)
    void validateSession()
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [lockSession, session])

  useEffect(() => {
    if (!session || inactivityTimeout === 0) return
    let timeout = 0
    const resetInactivityTimer = () => {
      window.clearTimeout(timeout)
      timeout = window.setTimeout(() => {
        void lockSession('Sesión bloqueada por inactividad. Desbloquea tu cuenta para continuar.')
      }, inactivityTimeout * 60 * 1000)
    }

    const activityEvents = ['pointerdown', 'keydown', 'touchstart']
    activityEvents.forEach((eventName) =>
      window.addEventListener(eventName, resetInactivityTimer, { passive: true }),
    )
    resetInactivityTimer()

    return () => {
      window.clearTimeout(timeout)
      activityEvents.forEach((eventName) =>
        window.removeEventListener(eventName, resetInactivityTimer),
      )
    }
  }, [inactivityTimeout, session, lockSession])

  useEffect(() => {
    if (session) setRequireUnlock(false)
  }, [session])

  if (
    !session &&
    !readOnly &&
    pathname !== '/ajustes' &&
    pathname !== '/reglas' &&
    pathname !== '/privacidad' &&
    pathname !== '/descargar'
  ) {
    return (
      <AuthScreen
        message={authMessage}
        requireUnlock={requireUnlock}
        onExplore={() => {
          setAuthMessage('')
          enterReadOnly()
        }}
      />
    )
  }

  const onLogout = () => {
    setSessionError('')
    void lockSession('', true, true)
  }

  const requireAuth = () => {
    setAuthMessage('Inicia sesión para publicar e interactuar con notas.')
    useAuthStore.setState({ readOnly: false })
  }
  const requestComposer = (intent: ComposerIntent) => {
    useComposerStore.getState().openComposer(intent)
    if (!session) requireAuth()
  }

  return (
    <>
      <AppBackground active={Boolean(composerIntent)}>
        <a className="skip-link" href="#main-content">Saltar al contenido</a>
        <RelayConnectionMonitor />
        <div className="app-layout">
          <Sidebar
            onCompose={() => requestComposer({ kind: 'note' })}
            unreadNotifications={notifications.unreadCount}
            onLogin={() => {
              setAuthMessage('')
              useAuthStore.setState({ readOnly: false })
            }}
            onLogout={onLogout}
          />
          <main className="main-column" id="main-content">
            <MobileHeader
              onLogin={() => {
                if (!session) useAuthStore.setState({ readOnly: false })
              }}
              onLogout={onLogout}
            />
            {session && !session.backupConfirmed && (
              <div className="backup-reminder" role="alert">
                <LockKeyhole aria-hidden="true" size={17} />
                <span>Aún no confirmaste que guardaste una copia de tu llave.</span>
                <button onClick={onLogout} type="button">Revisar respaldo</button>
              </div>
            )}
            {sessionError && <p className="session-error" role="alert">{sessionError}</p>}
            <PwaStatus />
            {refreshKey && <PageRefreshStatus pageKey={refreshKey} />}
            <Suspense
              fallback={<div className="route-loading" role="status">Cargando…</div>}
            >
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/explorar" element={<Explore />} />
                <Route
                  path="/notificaciones"
                  element={
                    <NotificationsPage
                      notifications={notifications}
                      onLogin={() => useAuthStore.setState({ readOnly: false })}
                    />
                  }
                />
                <Route path="/ajustes" element={<Settings />} />
                <Route path="/reglas" element={<RulesPage />} />
                <Route path="/privacidad" element={<PrivacyPage />} />
                <Route path="/descargar" element={<DownloadPage />} />
                <Route path="/nota/:id" element={<Thread />} />
                <Route path="/perfil" element={<ProfilePage />} />
                <Route path="/perfil/:id" element={<ProfilePage />} />
                <Route path="/perfil/:id/seguidores" element={<ConnectionsPage kind="followers" />} />
                <Route path="/perfil/:id/siguiendo" element={<ConnectionsPage kind="following" />} />
                <Route path="*" element={<Home />} />
              </Routes>
            </Suspense>
            <footer className="app-content-footer">
              <Link to="/reglas">Reglas y reportes</Link>
              <span aria-hidden="true"> · </span>
              <Link to="/privacidad">Privacidad</Link>
              {getDownloadAccessMode(getCurrentDevicePlatform(), isTwa, APK_URL) && (
                <>
                  <span aria-hidden="true"> · </span>
                  <DownloadAccess className="app-content-download-access">
                    Descargar app
                  </DownloadAccess>
                </>
              )}
            </footer>
          </main>
          <RightRail />
        </div>
        <MobileNav unreadNotifications={notifications.unreadCount} />
        {shouldShowMobileComposeButton(pathname, Boolean(composerIntent), keyboardVisible) && (
          <button
            aria-label="Publicar"
            className="mobile-compose-button"
            onClick={() => {
              openMobileComposer(useComposerStore.getState().openComposer)
              if (!session) requireAuth()
            }}
            title="Publicar"
            type="button"
          >
            <Plus aria-hidden="true" size={26} strokeWidth={2} />
          </button>
        )}
      </AppBackground>
      <ComposerModalHost onRequireAuth={requireAuth} />
      <span aria-live="polite" className="sr-only">
        {pageTitles[pathname] ? `Sección: ${pageTitles[pathname]}` : ''}
      </span>
    </>
  )
}

export default function App() {
  const session = useAuthStore((state) => state.session)
  const readOnly = useAuthStore((state) => state.readOnly)

  useEffect(() => {
    if (!session && !readOnly) return
    return () => {
      if (session?.privateKey) session.privateKey.fill(0)
      if (session?.bunkerClientKey) session.bunkerClientKey.fill(0)
    }
  }, [session, readOnly])

  return (
    <>
      <PwaInstallCoordinator />
      <AppLayout />
    </>
  )
}
