import { describe, expect, it } from 'vitest'
import { isValidDeploymentLegalContact } from './moderation'

describe('configuración de despliegue', () => {
  it('rechaza el contacto legal por defecto y acepta un correo real', () => {
    expect(isValidDeploymentLegalContact('legal@cuak.app')).toBe(false)
    expect(isValidDeploymentLegalContact('')).toBe(false)
    expect(isValidDeploymentLegalContact('moderacion@example.org')).toBe(true)
  })
})
