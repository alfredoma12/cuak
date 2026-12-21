import { normalizeHttpsApkUrl } from '../../config/android'

export type DevicePlatform = 'android' | 'ios' | 'desktop' | 'other'
export type DownloadAccessMode = 'download' | 'ios-pwa' | null
export type HomeInstallNoticeMode = 'pwa' | 'android' | 'ios-pwa' | null

export const IOS_PWA_INSTRUCTIONS =
  'Para instalar Cuak en iPhone o iPad: Compartir > Añadir a pantalla de inicio.'

export function getDevicePlatform(
  userAgent: string,
  platform = '',
  maxTouchPoints = 0,
): DevicePlatform {
  if (
    /iphone|ipad|ipod/i.test(userAgent) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  ) {
    return 'ios'
  }
  if (/android/i.test(userAgent)) return 'android'
  if (/mobi|tablet|phone|blackberry|iemobile|opera mini/i.test(userAgent)) return 'other'
  return 'desktop'
}

export function getCurrentDevicePlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'desktop'
  return getDevicePlatform(
    navigator.userAgent,
    navigator.platform,
    navigator.maxTouchPoints,
  )
}

export function getDownloadAccessMode(
  platform: DevicePlatform,
  isTwa: boolean,
  apkUrl: string,
): DownloadAccessMode {
  if (isTwa) return null
  if (platform === 'ios') return 'ios-pwa'
  if ((platform === 'android' || platform === 'desktop') && normalizeHttpsApkUrl(apkUrl)) {
    return 'download'
  }
  return null
}

export function getHomeInstallNoticeMode(
  accessMode: DownloadAccessMode,
  pwaInstallAvailable: boolean,
): HomeInstallNoticeMode {
  if (accessMode === 'ios-pwa') return 'ios-pwa'
  if (accessMode !== 'download') return null
  return pwaInstallAvailable ? 'pwa' : 'android'
}
