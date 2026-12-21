import { describe, expect, it } from 'vitest'
import { APK_URL } from '../../config/android'
import {
  getDevicePlatform,
  getDownloadAccessMode,
  getHomeInstallNoticeMode,
} from './downloadAccess'
import { detectTwaSession } from '../pwa/twaDetection'

describe('accesos de descarga por plataforma', () => {
  it.each([
    ['android', false, APK_URL, 'download'],
    ['desktop', false, APK_URL, 'download'],
    ['ios', false, APK_URL, 'ios-pwa'],
    ['ios', false, '', 'ios-pwa'],
    ['android', true, APK_URL, null],
    ['desktop', false, '', null],
    ['other', false, APK_URL, null],
  ] as const)('resuelve el acceso para %s (TWA: %s)', (platform, isTwa, apkUrl, expected) => {
    expect(getDownloadAccessMode(platform, isTwa, apkUrl)).toBe(expected)
  })

  it('mantiene el enlace en una PWA normal instalada en Android', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    }

    expect(detectTwaSession('', storage)).toBe(false)
    expect(getDownloadAccessMode('android', false, APK_URL)).toBe('download')
  })

  it('prioriza el aviso PWA y nunca selecciona dos avisos a la vez', () => {
    expect(getHomeInstallNoticeMode('download', true)).toBe('pwa')
    expect(getHomeInstallNoticeMode('download', false)).toBe('android')
    expect(getHomeInstallNoticeMode('ios-pwa', true)).toBe('ios-pwa')
    expect(getHomeInstallNoticeMode(null, false)).toBeNull()
  })

  it('reconoce iPhone, Android y iPadOS sin confundir iPad con escritorio', () => {
    expect(getDevicePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'))
      .toBe('ios')
    expect(getDevicePlatform('Mozilla/5.0 (Linux; Android 14)')).toBe('android')
    expect(getDevicePlatform('Mozilla/5.0 (Macintosh)', 'MacIntel', 5)).toBe('ios')
    expect(getDevicePlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'))
      .toBe('desktop')
  })
})
