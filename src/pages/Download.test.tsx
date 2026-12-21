import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DownloadPage } from './Download'

describe('página de descarga', () => {
  it('no ofrece botón cuando la URL del APK aún está vacía', () => {
    const markup = renderToStaticMarkup(createElement(DownloadPage))

    expect(markup).toContain('La descarga para Android estará disponible pronto')
    expect(markup).not.toContain('Descargar para Android')
    expect(markup).toContain('No hay APK para iPhone')
    expect(markup).toContain('Cualquier otra copia puede ser falsa.')
  })
})
