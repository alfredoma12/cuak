export const ANDROID_NOTICE_DISMISSED_UNTIL_KEY = 'cuak.android-download-dismissed-until'
export const ANDROID_NOTICE_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000

export function shouldShowAndroidDownloadNotice(
  dismissedUntil: number,
  now = Date.now(),
): boolean {
  return dismissedUntil <= now
}

export function dismissAndroidDownloadNotice(now = Date.now()): number {
  const until = now + ANDROID_NOTICE_SNOOZE_MS
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(ANDROID_NOTICE_DISMISSED_UNTIL_KEY, String(until))
  }
  return until
}

export function getAndroidNoticeDismissedUntil(): number {
  if (typeof localStorage === 'undefined') return 0
  const value = Number(localStorage.getItem(ANDROID_NOTICE_DISMISSED_UNTIL_KEY) ?? 0)
  return Number.isFinite(value) ? value : 0
}
