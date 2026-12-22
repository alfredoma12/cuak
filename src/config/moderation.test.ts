import { describe, expect, it } from 'vitest'
import { CONTACT_EMAIL } from './contact'
import {
  isValidDeploymentLegalContact,
  resolveRepositoryHistoryUrl,
} from './moderation'

describe('configuración de despliegue', () => {
  it('acepta el contacto oficial y rechaza el correo antiguo o vacío', () => {
    expect(isValidDeploymentLegalContact(CONTACT_EMAIL)).toBe(true)
    expect(isValidDeploymentLegalContact(['legal', 'cuak.app'].join('@'))).toBe(false)
    expect(isValidDeploymentLegalContact('')).toBe(false)
    expect(isValidDeploymentLegalContact(['moderacion', 'example.org'].join('@'))).toBe(true)
  })

  it('solo permite HTTPS en la URL externa del historial', () => {
    expect(resolveRepositoryHistoryUrl(undefined)).toBe(
      'https://github.com/search?q=Cuak+Nostr&type=repositories',
    )
    expect(resolveRepositoryHistoryUrl('https://history.example/path'))
      .toBe('https://history.example/path')

    for (const value of [
      'javascript:alert(1)',
      'data:text/html,payload',
      'vbscript:msgbox(1)',
      'http://history.example',
      `https://user:password${String.fromCharCode(64)}history.example`,
      '',
    ]) {
      expect(() => resolveRepositoryHistoryUrl(value)).toThrow(
        'VITE_REPOSITORY_HISTORY_URL debe ser una URL HTTPS válida.',
      )
    }
  })
})
