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
  it('mantiene vacíos los datos del APK que todavía no existen', () => {
    expect(APK_URL).toBe('')
    expect(APK_SHA256).toBe('')
    expect(APK_VERSION).toBe('')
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
})
