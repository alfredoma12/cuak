import { describe, expect, it } from 'vitest'
import { CONTACT_EMAIL } from './contact'
import { isValidDeploymentLegalContact } from './moderation'

describe('configuración de despliegue', () => {
  it('acepta el contacto oficial y rechaza el correo antiguo o vacío', () => {
    expect(isValidDeploymentLegalContact(CONTACT_EMAIL)).toBe(true)
    expect(isValidDeploymentLegalContact(['legal', 'cuak.app'].join('@'))).toBe(false)
    expect(isValidDeploymentLegalContact('')).toBe(false)
    expect(isValidDeploymentLegalContact(['moderacion', 'example.org'].join('@'))).toBe(true)
  })
})
