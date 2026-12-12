import { describe, expect, it } from 'vitest'
import {
  isMobileComposerViewport,
  updateComposerViewportVariables,
} from './composerViewport'

describe('geometría del compositor móvil', () => {
  it('usa la altura y el desplazamiento del viewport visible sin dejar hueco al teclado', () => {
    const values = new Map<string, string>()
    updateComposerViewportVariables(
      { setProperty: (name, value) => values.set(name, value ?? '') },
      { height: 412, offsetTop: 24 },
    )

    expect(values.get('--visual-viewport-height')).toBe('412px')
    expect(values.get('--visual-viewport-offset-top')).toBe('24px')
    expect(values.get('--composer-screen-height')).toBe('436px')

    updateComposerViewportVariables(
      { setProperty: (name, value) => values.set(name, value ?? '') },
      { height: 360, offsetTop: 16 },
    )
    expect(values.get('--composer-screen-height')).toBe('376px')
  })

  it('mantiene el compositor móvil en pantalla completa al rotar un teléfono', () => {
    expect(isMobileComposerViewport(844, true)).toBe(true)
    expect(isMobileComposerViewport(390, false)).toBe(true)
    expect(isMobileComposerViewport(1024, false)).toBe(false)
  })
})
