import { describe, expect, it } from 'vitest'
import { shouldConfirmComposerClose } from './composerClose'

describe('cierre del compositor', () => {
  it('pide confirmación al cerrar un borrador y no después de publicar', () => {
    expect(shouldConfirmComposerClose('texto pendiente'.length > 0)).toBe(true)
    expect(shouldConfirmComposerClose(true, true)).toBe(false)
    expect(shouldConfirmComposerClose(false)).toBe(false)
  })
})
