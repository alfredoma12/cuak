import { describe, expect, it } from 'vitest'
import { CONTACT_EMAIL, DEFAULT_CONTACT_EMAIL, resolveContactEmail } from './contact'
import { FEEDBACK_EMAIL } from './feedback'

describe('contacto centralizado', () => {
  it('usa el contacto predeterminado y lo comparte con comentarios', () => {
    expect(resolveContactEmail()).toBe(DEFAULT_CONTACT_EMAIL)
    expect(CONTACT_EMAIL).toBe(resolveContactEmail(
      import.meta.env.VITE_MODERATION_LEGAL_CONTACT,
      import.meta.env.VITE_FEEDBACK_EMAIL,
    ))
    expect(FEEDBACK_EMAIL).toBe(CONTACT_EMAIL)
  })

  it('permite ambas variables y prioriza el contacto legal', () => {
    const legal = ['legal', 'example.org'].join('@')
    const feedback = ['feedback', 'example.org'].join('@')
    expect(resolveContactEmail(undefined, feedback)).toBe(feedback)
    expect(resolveContactEmail(legal, feedback)).toBe(legal)
    expect(resolveContactEmail('', feedback)).toBe('')
  })
})
