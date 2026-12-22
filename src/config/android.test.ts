// @ts-expect-error Node.js fs is available in Vitest, but @types/node is not installed.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  APK_SHA256,
  APK_URL,
  APK_VERSION,
  normalizeHttpsApkUrl,
  PACKAGE_NAME,
} from './android'

interface AssetLink {
  relation: string[]
  target: {
    namespace: string
    package_name: string
    sha256_cert_fingerprints: string[]
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isAssetLinkDocument(value: unknown): value is AssetLink[] {
  return Array.isArray(value) && value.every((entry: unknown) => {
    if (!isRecord(entry) || !Array.isArray(entry.relation) || !isRecord(entry.target)) {
      return false
    }
    return entry.relation.every((relation: unknown) => typeof relation === 'string') &&
      typeof entry.target.namespace === 'string' &&
      typeof entry.target.package_name === 'string' &&
      Array.isArray(entry.target.sha256_cert_fingerprints) &&
      entry.target.sha256_cert_fingerprints.every(
        (fingerprint: unknown) => typeof fingerprint === 'string',
      )
  })
}

describe('configuración Android', () => {
  it('valida los datos publicados del APK', () => {
    expect(APK_URL).toBe('https://github.com/alfredoma12/cuak/releases/download/android-v1.0.0/Cuak.apk')
    expect(APK_SHA256).toBe('cb9f340f244b16fc41341d6034fbbebf581492c9f86ece128a93100da7254480')
    expect(APK_VERSION).toBe('1.0.0')
    expect(normalizeHttpsApkUrl(APK_URL)).toBe(APK_URL)
    expect(APK_SHA256).toMatch(/^[a-f0-9]{64}$/i)
    expect(PACKAGE_NAME).toBe('lat.cuak.twa')
  })

  it('valida el archivo assetlinks y su huella SHA-256', () => {
    const source = readFileSync(
      new URL('../../public/.well-known/assetlinks.json', import.meta.url),
      'utf8',
    )
    const parsed: unknown = JSON.parse(source)

    expect(isAssetLinkDocument(parsed)).toBe(true)
    if (!isAssetLinkDocument(parsed)) throw new Error('assetlinks.json no tiene el formato esperado.')

    expect(parsed[0]?.target.package_name).toBe(PACKAGE_NAME)
    const fingerprint = parsed[0]?.target.sha256_cert_fingerprints[0]
    expect(fingerprint).toMatch(/^(?:[0-9a-f]{2}:){31}[0-9a-f]{2}$/i)
  })

  it('solo acepta enlaces HTTPS para el APK', () => {
    expect(normalizeHttpsApkUrl('https://downloads.example/cuak.apk'))
      .toBe('https://downloads.example/cuak.apk')
    expect(normalizeHttpsApkUrl('http://downloads.example/cuak.apk')).toBeNull()
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
  ])('rechaza el esquema hostil %s en el enlace del APK', (url) => {
    expect(normalizeHttpsApkUrl(url)).toBeNull()
  })
})
