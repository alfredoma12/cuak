import { useAuthStore } from '../store/authStore'
import { NavLink } from 'react-router-dom'

export function MobileHeader({ onLogin }: { onLogin: () => void }) {
  const session = useAuthStore((state) => state.session)
  const initials = session?.displayName.slice(0, 1).toUpperCase() ?? 'C'

  return (
    <header className="mobile-header">
      {session ? (
        <NavLink
          aria-label={`Ir al perfil de ${session.displayName}`}
          className="avatar mobile-avatar"
          to="/perfil"
        >
          {initials}
        </NavLink>
      ) : (
        <button
          aria-label="Iniciar sesión"
          className="avatar mobile-avatar"
          onClick={onLogin}
          type="button"
        >
          {initials}
        </button>
      )}
      <a aria-label="Cuak, inicio" className="mobile-brand" href="#/">
        <img
          alt=""
          aria-hidden="true"
          className="brand-logo"
          src={`${import.meta.env.BASE_URL}pato.png`}
        />
        <strong>Cuak</strong>
      </a>
      <span className="mobile-header-spacer" aria-hidden="true" />
    </header>
  )
}
