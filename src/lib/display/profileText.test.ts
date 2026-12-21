import { describe, expect, it } from 'vitest'
import {
  getProfileDisplayName,
  sanitizeProfileBio,
  sanitizeProfileName,
} from './profileText'

describe('texto público de perfil', () => {
  it('elige display_name, name o ID y elimina controles bidi', () => {
    const pubkey = 'a'.repeat(64)
    expect(getProfileDisplayName(
      { display_name: 'Al\u202eice', name: 'Otro' },
      pubkey,
    )).toBe('Alice')
    expect(getProfileDisplayName({ name: '  Nombre  ' }, pubkey)).toBe('Nombre')
    const fallback = getProfileDisplayName({}, pubkey)
    expect(fallback.startsWith('npub1')).toBe(true)
    expect(fallback).toContain('…')
  })

  it('limpia controles sin quitar los saltos de línea de la biografía', () => {
    expect(sanitizeProfileName('Nombre\u0000\u2066 falso')).toBe('Nombre falso')
    expect(sanitizeProfileBio('Línea uno\nLínea\u202e dos')).toBe('Línea uno\nLínea dos')
  })
})
