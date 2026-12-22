// @ts-expect-error Node.js fs is available in Vitest, but @types/node is not installed.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')

function parseDirectives(policy: string) {
  return Object.fromEntries(
    policy.split(';').map((directive) => {
      const [name, ...values] = directive.trim().split(/\s+/)
      return [name, values.join(' ')]
    }),
  )
}

describe('cabeceras de seguridad para hosting compatible', () => {
  it('mantiene la CSP de respuesta equivalente a la CSP meta y añade restricciones de respuesta', () => {
    const metaPolicy = indexHtml.match(
      /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i,
    )?.[1]
    const responsePolicy = headers.match(
      /^\s+Content-Security-Policy:\s*(.+)$/m,
    )?.[1]

    expect(metaPolicy).toBeDefined()
    expect(responsePolicy).toBeDefined()
    const metaDirectives = parseDirectives(metaPolicy ?? '')
    const responseDirectives = parseDirectives(responsePolicy ?? '')
    expect(responseDirectives).toMatchObject(metaDirectives)
    expect(responseDirectives).toMatchObject({
      'base-uri': "'self'",
      'form-action': "'self'",
      'frame-ancestors': "'none'",
      'object-src': "'none'",
    })
  })

  it('permite WebSocket seguro, medios HTTPS y el service worker/TWA', () => {
    const responsePolicy = headers.match(
      /^\s+Content-Security-Policy:\s*(.+)$/m,
    )?.[1]
    const directives = parseDirectives(responsePolicy ?? '')

    expect(directives['connect-src']).toContain('wss:')
    expect(directives['connect-src']).toContain('https:')
    expect(directives['img-src']).toContain('https:')
    expect(directives['worker-src']).toContain("'self'")
    expect(directives['worker-src']).toContain('blob:')
    expect(directives['script-src']).toBe("'self'")
    expect(directives['manifest-src']).toBe("'self'")
  })

  it('define las cabeceras de assetlinks y evita cachear sw.js', () => {
    expect(headers).toMatch(/\/\.well-known\/assetlinks\.json\s+Content-Type: application\/json/)
    expect(headers).toMatch(/\/sw\.js\s+Cache-Control: no-cache/)
  })

  it('define las protecciones de transporte, tipo de contenido, referrer y permisos', () => {
    expect(headers).toContain('Strict-Transport-Security: max-age=31536000; includeSubDomains')
    expect(headers).toContain('X-Content-Type-Options: nosniff')
    expect(headers).toContain('Referrer-Policy: no-referrer')
    expect(headers).toContain(
      'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
    )
  })
})
