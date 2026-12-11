export const INSTALL_DISMISSED_UNTIL_KEY = 'cuak.install-dismissed-until'
export const INSTALLED_KEY = 'cuak.installed'
export const INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000

export function shouldShowInstallRecommendation({
  standalone,
  installed,
  locked,
  dismissedUntil,
  now = Date.now(),
}: {
  standalone: boolean
  installed: boolean
  locked: boolean
  dismissedUntil: number
  now?: number
}): boolean {
  return !standalone && !installed && !locked && dismissedUntil <= now
}

export function dismissInstallRecommendation(now = Date.now()): number {
  const until = now + INSTALL_SNOOZE_MS
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(INSTALL_DISMISSED_UNTIL_KEY, String(until))
  }
  return until
}

export function markAppInstalled(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(INSTALLED_KEY, 'true')
    localStorage.removeItem(INSTALL_DISMISSED_UNTIL_KEY)
  }
}

export function getInstallDismissedUntil(): number {
  if (typeof localStorage === 'undefined') return 0
  const value = Number(localStorage.getItem(INSTALL_DISMISSED_UNTIL_KEY) ?? 0)
  return Number.isFinite(value) ? value : 0
}

export function isAppInstalled(): boolean {
  return typeof localStorage !== 'undefined' &&
    localStorage.getItem(INSTALLED_KEY) === 'true'
}

export function isStandaloneMode(
  displayModeStandalone: boolean,
  navigatorStandalone: boolean,
): boolean {
  return displayModeStandalone || navigatorStandalone
}
