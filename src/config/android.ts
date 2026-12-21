export const APK_URL = 'https://github.com/alfredoma12/cuak/releases/download/android-v1.0.0/Cuak.apk'
export const APK_SHA256 = 'cb9f340f244b16fc41341d6034fbbebf581492c9f86ece128a93100da7254480'
export const APK_VERSION = '1.0.0'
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
