import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { AppBackground } from './AppBackground'
import { ComposerModalShell } from './ComposerModalShell'

describe('compositor móvil accesible', () => {
  it('renderiza el host de pantalla completa y oculta el feed de tecnologías asistivas', () => {
    const background = renderToString(
      createElement(AppBackground, {
        active: true,
        children: createElement('main', null, 'Feed'),
      }),
    )
    const composer = renderToString(
      createElement(
        ComposerModalShell,
        {
          children: createElement('form', null, 'Publicar'),
          onBackdropMouseDown: () => undefined,
        },
      ),
    )

    expect(background).toContain('aria-hidden="true"')
    expect(background).toContain('inert=""')
    expect(composer).toContain('is-mobile-fullscreen')
    expect(composer).toContain('aria-modal="true"')
  })
})
