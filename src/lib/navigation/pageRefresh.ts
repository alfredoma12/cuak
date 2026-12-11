import type { HomeFeedTab } from '../../store/homeFeedStore'

export function getRefreshKeyForNavigation(
  pathname: string,
  target: string,
  homeTab: HomeFeedTab,
): string | null {
  if (target === '/' && pathname === '/') return `home:${homeTab}`
  if (target === '/explorar' && pathname === target) return 'explore'
  if (target === '/notificaciones' && pathname === target) return 'notifications'
  if (target === '/perfil' && pathname.startsWith('/perfil')) return 'profile'
  return null
}

export function getPageRefreshKey(pathname: string, homeTab: HomeFeedTab): string | null {
  if (pathname === '/') return `home:${homeTab}`
  if (pathname.startsWith('/explorar')) return 'explore'
  if (pathname.startsWith('/notificaciones')) return 'notifications'
  if (pathname.startsWith('/perfil')) return 'profile'
  return null
}
