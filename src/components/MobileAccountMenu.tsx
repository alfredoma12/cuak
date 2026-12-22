import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  Download,
  LockKeyhole,
  LogIn,
  LogOut,
  MessageCircle,
  Settings,
  Shield,
  UserRound,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { FEEDBACK_MAILTO } from '../config/feedback'
import { Avatar } from './Avatar'
import { InstallAppButton } from './PwaInstall'
import { useTwaMode } from '../hooks/useTwaMode'
import { DownloadAccess } from './DownloadAccess'
import { getCurrentDevicePlatform } from '../lib/platform/downloadAccess'

export function MobileAccountMenu({
  displayName,
  picture,
  signedIn,
  onLogin,
  onLogout,
}: {
  displayName: string
  picture: string
  signedIn: boolean
  onLogin: () => void
  onLogout: () => void
}) {
  const navigate = useNavigate()
  const isTwa = useTwaMode()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const menuHistoryEntry = useRef(false)

  const closeMenu = useCallback((restoreHistory = true) => {
    const shouldRestoreHistory = menuHistoryEntry.current
    menuHistoryEntry.current = false
    setOpen(false)
    if (restoreHistory && shouldRestoreHistory) window.history.back()
  }, [])

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.querySelector<HTMLElement>(
      'button:not(:disabled), a[href]',
    )?.focus()

    const handlePopState = () => {
      if (!menuHistoryEntry.current) return
      menuHistoryEntry.current = false
      closeMenu(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu()
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href]',
      )]
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('popstate', handlePopState)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('keydown', handleKeyDown)
      previousFocus?.focus()
    }
  }, [closeMenu, open])

  function openMenu() {
    const currentState: unknown = window.history.state
    const historyState =
      typeof currentState === 'object' && currentState !== null && !Array.isArray(currentState)
        ? currentState
        : {}
    window.history.pushState({ ...historyState, cuakAccountMenu: true }, '')
    menuHistoryEntry.current = true
    setOpen(true)
  }

  function navigateTo(path: string) {
    menuHistoryEntry.current = false
    setOpen(false)
    navigate(path, { replace: true })
  }

  return (
    <>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Abrir menú de cuenta"
        className="mobile-account-trigger"
        onClick={openMenu}
        ref={triggerRef}
        type="button"
      >
        {signedIn ? (
          <Avatar
            className="avatar mobile-avatar"
            interactive={false}
            name={displayName}
            picture={picture}
          />
        ) : (
          <span aria-hidden="true" className="avatar mobile-avatar">C</span>
        )}
      </button>
      {open && (
        <div
          className="mobile-account-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeMenu()
          }}
        >
          <section
            aria-labelledby="mobile-account-menu-title"
            aria-modal="true"
            className="mobile-account-dialog"
            ref={dialogRef}
            role="dialog"
          >
            <header className="mobile-account-menu-header">
              <h2 id="mobile-account-menu-title">Cuenta</h2>
              <button
                aria-label="Cerrar menú de cuenta"
                className="mobile-account-close"
                onClick={() => closeMenu()}
                type="button"
              >
                <X aria-hidden="true" size={22} />
              </button>
            </header>
            {signedIn && (
              <div className="mobile-account-identity">
                <Avatar
                  className="avatar mobile-avatar"
                  interactive={false}
                  name={displayName}
                  picture={picture}
                />
                <span className="profile-name-truncate">{displayName}</span>
              </div>
            )}
            <nav aria-label="Menú de cuenta" className="mobile-account-menu-items">
              <button onClick={() => navigateTo('/perfil')} type="button">
                <UserRound aria-hidden="true" size={19} />Perfil
              </button>
              <button onClick={() => navigateTo('/ajustes')} type="button">
                <Settings aria-hidden="true" size={19} />Ajustes
              </button>
              <button
                onClick={() => navigateTo('/ajustes#moderation-settings-title')}
                type="button"
              >
                <Shield aria-hidden="true" size={19} />Moderación
              </button>
              <button onClick={() => navigateTo('/reglas')} type="button">
                <BookOpen aria-hidden="true" size={19} />Reglas
              </button>
              <button onClick={() => navigateTo('/privacidad')} type="button">
                <LockKeyhole aria-hidden="true" size={19} />Privacidad
              </button>
              <DownloadAccess
                className="mobile-account-menu-download-access"
                instructionsClassName="mobile-account-menu-download-instructions"
                onActivate={() => navigateTo('/descargar')}
              >
                <Download aria-hidden="true" size={19} />Descargar app
              </DownloadAccess>
              <a
                href={FEEDBACK_MAILTO}
                onClick={() => closeMenu()}
              >
                <MessageCircle aria-hidden="true" size={19} />Contacto y comentarios
              </a>
              {!isTwa && getCurrentDevicePlatform() !== 'ios' && (
                <div className="mobile-account-install">
                  <InstallAppButton />
                </div>
              )}
              {signedIn ? (
                <button
                  className="is-danger"
                  onClick={() => {
                    closeMenu()
                    onLogout()
                  }}
                  type="button"
                >
                  <LogOut aria-hidden="true" size={19} />Cerrar sesión
                </button>
              ) : (
                <button
                  onClick={() => {
                    navigateTo('/')
                    onLogin()
                  }}
                  type="button"
                >
                  <LogIn aria-hidden="true" size={19} />Iniciar sesión
                </button>
              )}
            </nav>
          </section>
        </div>
      )}
    </>
  )
}
