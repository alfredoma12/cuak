import { describe, expect, it } from 'vitest'
import { normalizeMediaServerUrl } from './serverUrl'

describe('URLs de servidores de medios', () => {
  it('acepta servidores HTTPS', () => {
    expect(normalizeMediaServerUrl('https://media.example', 'nostrbuild'))
      .toBe('https://media.example')
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,payload',
    'vbscript:msgbox(1)',
    'http://media.example',
    `https://user:password${String.fromCharCode(64)}media.example`,
  ])('rechaza URL hostil o insegura: %s', (url) => {
    expect(() => normalizeMediaServerUrl(url, 'nostrbuild')).toThrow()
  })
})
