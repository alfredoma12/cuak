import { Bell, House, Search, UserRound } from 'lucide-react'
import { NavLink } from 'react-router-dom'

const mobileItems = [
  { label: 'Inicio', to: '/', icon: House },
  { label: 'Explorar', to: '/explorar', icon: Search },
  { label: 'Notificaciones', to: '/notificaciones', icon: Bell },
  { label: 'Perfil', to: '/perfil', icon: UserRound },
]

export function MobileNav({ unreadNotifications = 0 }: { unreadNotifications?: number }) {
  return (
    <nav aria-label="Navegación móvil" className="mobile-nav">
      {mobileItems.map(({ label, to, icon: Icon }) => (
        <NavLink
          aria-label={
            label === 'Notificaciones' && unreadNotifications > 0
              ? `${label}, ${unreadNotifications} sin leer`
              : label
          }
          className={({ isActive }) =>
            `mobile-nav-link${isActive ? ' is-active' : ''}`
          }
          end={to === '/'}
          key={to}
          title={label}
          to={to}
        >
          <Icon aria-hidden="true" size={23} strokeWidth={1.7} />
          {label === 'Notificaciones' && unreadNotifications > 0 && (
            <span aria-hidden="true" className="mobile-notification-badge">
              {unreadNotifications > 99 ? '99+' : unreadNotifications}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
