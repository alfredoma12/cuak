import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DownloadAccess } from './DownloadAccess'

function installTestEnvironment({
  userAgent,
  platform = '',
  maxTouchPoints = 0,
  referrer = '',
  standalone = false,
}: {
  userAgent: string
  platform?: string
  maxTouchPoints?: number
  referrer?: string
  standalone?: boolean
}) {
  const values = new Map<string, string>()
  vi.stubGlobal('navigator', { userAgent, platform, maxTouchPoints })
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
    matchMedia: () => ({ matches: standalone }),
  })
  vi.stubGlobal('document', { referrer })
}

function renderAccess() {
  return renderToStaticMarkup(
    createElement(DownloadAccess, {
      children: 'Descargar app',
      className: 'download-access',
    }),
  )
}

describe('accesos visibles de descarga', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    ['Android', 'Mozilla/5.0 (Linux; Android 14)', 'Android'],
    ['escritorio', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'desktop'],
  ])('muestra el enlace para %s con el APK configurado', (_name, userAgent) => {
    installTestEnvironment({ userAgent })
    const markup = renderAccess()

    expect(markup).toContain('href="/#/descargar"')
    expect(markup).toContain('Descargar app')
  })

  it('muestra instrucciones PWA, pero no enlace Android, en iOS', () => {
    installTestEnvironment({
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',
    })
    const markup = renderAccess()

    expect(markup).toContain('Compartir &gt; Añadir a pantalla de inicio')
    expect(markup).not.toContain('href="/#/descargar"')
  })

  it('oculta el acceso dentro de la TWA detectada por referrer', () => {
    installTestEnvironment({
      userAgent: 'Mozilla/5.0 (Linux; Android 14)',
      referrer: 'android-app://lat.cuak.twa',
    })

    expect(renderAccess()).toBe('')
  })

  it('mantiene el enlace en una PWA standalone normal sin referrer TWA', () => {
    installTestEnvironment({
      userAgent: 'Mozilla/5.0 (Linux; Android 14)',
      standalone: true,
    })

    expect(renderAccess()).toContain('href="/#/descargar"')
  })
})
