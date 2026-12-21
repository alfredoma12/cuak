import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ANDROID_NOTICE_DISMISSED_UNTIL_KEY,
  ANDROID_NOTICE_SNOOZE_MS,
  dismissAndroidDownloadNotice,
  getAndroidNoticeDismissedUntil,
  shouldShowAndroidDownloadNotice,
} from './androidDownloadNotice'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
}

describe('aviso de descarga Android', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createStorage())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('Ahora no lo oculta durante 14 días usando solo localStorage', () => {
    const now = 1_800_000_000_000
    const dismissedUntil = dismissAndroidDownloadNotice(now)
    expect(dismissedUntil).toBe(now + ANDROID_NOTICE_SNOOZE_MS)
    expect(getAndroidNoticeDismissedUntil()).toBe(dismissedUntil)
    expect(localStorage.getItem(ANDROID_NOTICE_DISMISSED_UNTIL_KEY)).toBe(String(dismissedUntil))
    expect(shouldShowAndroidDownloadNotice(dismissedUntil, now)).toBe(false)
    expect(shouldShowAndroidDownloadNotice(dismissedUntil, now + ANDROID_NOTICE_SNOOZE_MS))
      .toBe(true)
  })
})
