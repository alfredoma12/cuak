import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dismissInstallRecommendation,
  getInstallDismissedUntil,
  INSTALL_SNOOZE_MS,
  isAppInstalled,
  markAppInstalled,
  isStandaloneMode,
  shouldShowInstallRecommendation,
} from './installRecommendation'
import { detectTwaSession, TWA_SESSION_KEY } from './twaDetection'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

describe('recomendación de instalación', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createStorage())
  })

  describe('detección de TWA', () => {
    it('reconoce el referrer Android y conserva el resultado en sessionStorage', () => {
      const values = new Map<string, string>()
      const sessionStorage = {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      }

      expect(detectTwaSession('android-app://lat.cuak.twa', sessionStorage)).toBe(true)
      expect(values.get(TWA_SESSION_KEY)).toBe('true')
      expect(detectTwaSession('', sessionStorage)).toBe(true)
    })

    it('no confunde una PWA standalone con una TWA', () => {
      const values = new Map<string, string>()
      const sessionStorage = {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      }

      expect(detectTwaSession('', sessionStorage)).toBe(false)
      expect(values.get(TWA_SESSION_KEY)).toBe('false')
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('no aparece en modo independiente ni con la sesión bloqueada', () => {
    expect(isStandaloneMode(true, false)).toBe(true)
    expect(shouldShowInstallRecommendation({
      standalone: true,
      installed: false,
      locked: false,
      dismissedUntil: 0,
    })).toBe(false)
    expect(shouldShowInstallRecommendation({
      standalone: false,
      installed: false,
      locked: true,
      dismissedUntil: 0,
    })).toBe(false)
  })

  it('Ahora no oculta el aviso durante 14 días', () => {
    const now = 1_800_000_000_000
    const dismissedUntil = dismissInstallRecommendation(now)
    expect(getInstallDismissedUntil()).toBe(now + INSTALL_SNOOZE_MS)
    expect(shouldShowInstallRecommendation({
      standalone: false,
      installed: false,
      locked: false,
      dismissedUntil,
      now: now + INSTALL_SNOOZE_MS - 1,
    })).toBe(false)
    expect(shouldShowInstallRecommendation({
      standalone: false,
      installed: false,
      locked: false,
      dismissedUntil,
      now: now + INSTALL_SNOOZE_MS,
    })).toBe(true)
  })

  it('no vuelve a recomendarse después de confirmar la instalación', () => {
    dismissInstallRecommendation(1_800_000_000_000)
    markAppInstalled()
    expect(isAppInstalled()).toBe(true)
    expect(getInstallDismissedUntil()).toBe(0)
    expect(shouldShowInstallRecommendation({
      standalone: false,
      installed: true,
      locked: false,
      dismissedUntil: 0,
    })).toBe(false)
  })
})
