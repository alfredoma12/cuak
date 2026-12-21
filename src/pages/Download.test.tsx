import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { APK_SHA256, APK_URL, APK_VERSION } from '../config/android'
import { DownloadPage } from './Download'

describe('página de descarga', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('muestra la versión, el hash y el enlace HTTPS publicado', () => {
    const markup = renderToStaticMarkup(createElement(DownloadPage))

    expect(markup).toContain(`href="${APK_URL}"`)
    expect(markup).toContain('rel="noopener noreferrer"')
    expect(markup).toContain(APK_VERSION)
    expect(markup).toContain(APK_SHA256)
    expect(markup).toContain('Copiar hash')
    expect(markup).toContain('Cualquier otra copia puede ser falsa.')
  })

  it('en iPhone muestra instrucciones PWA sin contenido Android', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      platform: 'iPhone',
      maxTouchPoints: 1,
    })

    const markup = renderToStaticMarkup(createElement(DownloadPage))

    expect(markup).toContain('Compartir &gt; Añadir a pantalla de inicio')
    expect(markup).not.toContain('Android')
    expect(markup).not.toContain('APK')
  })
})
