import {
  Bell,
  House,
  LogIn,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  UserRound,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useThemeStore } from '../store/themeStore'
import { useAuthStore } from '../store/authStore'

const navigation = [
  { label: 'Inicio', to: '/', icon: House },
  { label: 'Explorar', to: '/explorar', icon: Search },
  { label: 'Notificaciones', to: '/notificaciones', icon: Bell },
  { label: 'Perfil', to: '/perfil', icon: UserRound },
  { label: 'Ajustes', to: '/ajustes', icon: Settings },
]

function shortNpub(npub: string) {
  return `${npub.slice(0, 10)}…${npub.slice(-5)}`
}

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
  const preference = useThemeStore((state) => state.preference)
  const setPreference = useThemeStore((state) => state.setPreference)
  const session = useAuthStore((state) => state.session)
  const isDark =
    preference === 'dark' ||
    (preference === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)

  function toggleTheme() {
    setPreference(isDark ? 'light' : 'dark')
  }

  return (
    <aside className="sidebar" aria-label="Navegación principal">
      <NavLink aria-label="Cuak, ir al inicio" className="brand" to="/">
        <img
          alt=""
          aria-hidden="true"
          className="brand-logo"
          src={`${import.meta.env.BASE_URL}pato.png`}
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
        <button
          aria-label={`Cambiar a modo ${isDark ? 'claro' : 'oscuro'}`}
          className="theme-toggle"
          onClick={toggleTheme}
          title={isDark ? 'Modo claro' : 'Modo oscuro'}
          type="button"
        >
          {isDark ? (
            <Sun aria-hidden="true" size={20} strokeWidth={1.7} />
          ) : (
            <Moon aria-hidden="true" size={20} strokeWidth={1.7} />
          )}
          <span>{isDark ? 'Modo claro' : 'Modo oscuro'}</span>
        </button>
        {session ? (
          <div className="account-row">
            <div aria-hidden="true" className="avatar account-avatar">
              {session.displayName.slice(0, 1).toUpperCase()}
            </div>
            <div className="account-details">
              <strong>{session.displayName}</strong>
              <span>{shortNpub(session.npub)}</span>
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
