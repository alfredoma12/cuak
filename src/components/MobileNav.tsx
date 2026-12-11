import { Bell, House, Search, UserRound } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { getRefreshKeyForNavigation } from '../lib/navigation/pageRefresh'
import { useHomeFeedStore } from '../store/homeFeedStore'
import { usePageRefreshStore } from '../store/pageRefreshStore'

const mobileItems = [
  { label: 'Inicio', to: '/', icon: House },
  { label: 'Explorar', to: '/explorar', icon: Search },
  { label: 'Notificaciones', to: '/notificaciones', icon: Bell },
  { label: 'Perfil', to: '/perfil', icon: UserRound },
]

export function MobileNav({ unreadNotifications = 0 }: { unreadNotifications?: number }) {
  const { pathname } = useLocation()
  const homeTab = useHomeFeedStore((state) => state.activeTab)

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
