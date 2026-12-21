export const APK_URL = ''
export const APK_SHA256 = ''
export const APK_VERSION = ''
export const PACKAGE_NAME = 'lat.cuak.twa'

export function normalizeHttpsApkUrl(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
      return null
    }
    return url.href
  } catch {
    return null
  }
}
