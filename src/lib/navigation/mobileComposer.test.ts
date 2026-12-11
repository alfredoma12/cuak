import { describe, expect, it } from 'vitest'
import { shouldShowMobileComposeButton } from './mobileComposer'

describe('botón móvil de publicación', () => {
  it('se oculta al abrir el compositor, con el teclado y en páginas excluidas', () => {
    expect(shouldShowMobileComposeButton('/', false, false)).toBe(true)
    expect(shouldShowMobileComposeButton('/', true, false)).toBe(false)
    expect(shouldShowMobileComposeButton('/', false, true)).toBe(false)
    expect(shouldShowMobileComposeButton('/ajustes', false, false)).toBe(false)
    expect(shouldShowMobileComposeButton('/reglas', false, false)).toBe(false)
    expect(shouldShowMobileComposeButton('/privacidad', false, false)).toBe(false)
  })
})
