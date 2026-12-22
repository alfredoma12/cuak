import {
  Bell,
  Download,
  House,
  LogIn,
  LogOut,
  MessageCircle,
  Search,
  Settings,
  UserRound,
} from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { FEEDBACK_MAILTO } from '../config/feedback'
import { shortPublicId } from '../lib/display/publicId'
import { getRefreshKeyForNavigation } from '../lib/navigation/pageRefresh'
import { useHomeFeedStore } from '../store/homeFeedStore'
import { usePageRefreshStore } from '../store/pageRefreshStore'
import { Avatar } from './Avatar'
import { getProfileDisplayName, getProfilePicture } from '../lib/display/profileText'
import { useProfiles } from '../hooks/useProfiles'
import { DownloadAccess } from './DownloadAccess'

const navigation = [
  { label: 'Inicio', to: '/', icon: House },
  { label: 'Explorar', to: '/explorar', icon: Search },
  { label: 'Notificaciones', to: '/notificaciones', icon: Bell },
  { label: 'Perfil', to: '/perfil', icon: UserRound },
  { label: 'Ajustes', to: '/ajustes', icon: Settings },
]

export function Sidebar({
  onCompose,
  onLogin,
  onLogout,
  unreadNotifications = 0,
}: {
  onCompose: () => void
  onLogin: () => void
  onLogout: () => void
  unreadNotifications?: number
}) {
  const session = useAuthStore((state) => state.session)
  const profileQuery = useProfiles(session ? [session.pubkey] : [])
  const { pathname } = useLocation()
  const homeTab = useHomeFeedStore((state) => state.activeTab)

  return (
    <aside className="sidebar" aria-label="Navegación principal">
      <NavLink aria-label="Cuak, ir al inicio" className="brand" to="/">
        <img
          alt=""
          aria-hidden="true"
          className="brand-logo"
          src="/pato.png"
        />
        <span>Cuak</span>
      </NavLink>

      <nav className="primary-nav">
        {navigation.map(({ label, to, icon: Icon }) => (
          <NavLink
            aria-label={
              label === 'Notificaciones' && unreadNotifications > 0
                ? `${label}, ${unreadNotifications} sin leer`
                : label
            }
            className={({ isActive }) =>
              `nav-link${isActive ? ' is-active' : ''}`
            }
            end={to === '/'}
            key={to}
            onClick={(event) => {
              const refreshKey = getRefreshKeyForNavigation(pathname, to, homeTab)
              if (!refreshKey) return
              event.preventDefault()
              window.scrollTo({ top: 0, behavior: 'smooth' })
              void usePageRefreshStore.getState().refresh(refreshKey)
            }}
            title={label}
            to={to}
          >
            <Icon aria-hidden="true" size={23} strokeWidth={1.7} />
            <span>{label}</span>
            {label === 'Notificaciones' && unreadNotifications > 0 && (
              <span aria-hidden="true" className="nav-notification-badge">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <button
        className="button-primary publish-button"
        onClick={onCompose}
        title="Crear una publicación"
        type="button"
      >
        Publicar
      </button>

      <div className="sidebar-bottom">
        <DownloadAccess
          className="nav-link download-access-link"
          instructionsClassName="nav-link download-access-instructions"
        >
          <Download aria-hidden="true" size={22} strokeWidth={1.7} />
          <span>Descargar app</span>
        </DownloadAccess>
        <a
          aria-label="Contacto y comentarios"
          className="nav-link feedback-nav-link"
          href={FEEDBACK_MAILTO}
          title="Contacto y comentarios"
        >
          <MessageCircle aria-hidden="true" size={22} strokeWidth={1.7} />
          <span>Contacto y comentarios</span>
        </a>
        {session ? (
          <div className="account-row">
            <Avatar
              className="avatar account-avatar"
              name={getProfileDisplayName(profileQuery.data?.[session.pubkey], session.pubkey)}
              picture={getProfilePicture(profileQuery.data?.[session.pubkey])}
            />
            <div className="account-details">
              <strong>{getProfileDisplayName(profileQuery.data?.[session.pubkey], session.pubkey)}</strong>
              <span>ID público · {shortPublicId(session.pubkey)}</span>
            </div>
            <button
              aria-label="Cerrar sesión"
              className="account-menu-button"
              onClick={onLogout}
              title="Cerrar sesión"
              type="button"
            >
              <LogOut aria-hidden="true" size={18} />
            </button>
          </div>
        ) : (
          <button
            aria-label="Iniciar sesión"
            className="account-row guest-account"
            onClick={onLogin}
            title="Iniciar sesión"
            type="button"
          >
            <div aria-hidden="true" className="avatar account-avatar">?</div>
            <div className="account-details">
              <strong>Modo lectura</strong>
              <span>Iniciar sesión</span>
            </div>
            <LogIn aria-hidden="true" size={18} />
          </button>
        )}
      </div>
    </aside>
  )
}
