import { describe, expect, it } from 'vitest'
import {
  COUNTRY_HASHTAGS,
  countryCodesInText,
  createPublicNoteTemplate,
  extractHashtagTags,
  hasExcessCountryHashtags,
  toggleCountryHashtag,
} from './countryTags'

describe('hashtags de país', () => {
  it('detecta hashtags de país y bloquea eventos que etiquetan más de tres países', () => {
    expect(countryCodesInText('Hola #chile y #santiago')).toEqual(new Set(['cl']))
    const event = {
      content: '#chile #mexico #peru #argentina',
      tags: [],
    }
    expect(hasExcessCountryHashtags(event)).toBe(true)
    expect(hasExcessCountryHashtags({ content: '#chile #mexico #peru', tags: [] })).toBe(false)
  })

  it('añade y quita el hashtag del chip y produce tags t en minúsculas', () => {
    const withTag = toggleCountryHashtag('Texto de prueba', 'Chile')
    expect(withTag).toBe('Texto de prueba\n\n#chile')
    expect(extractHashtagTags(withTag)).toContainEqual(['t', 'chile'])
    expect(toggleCountryHashtag(withTag, 'chile')).toBe('Texto de prueba')
  })

  it('mantiene la preferencia del país fuera del contenido y los tags del evento', () => {
    const country = COUNTRY_HASHTAGS.find((item) => item.code === 'cl')!
    const template = createPublicNoteTemplate('Nota pública', [], 123)
    expect(JSON.stringify(template)).not.toContain('"country"')
    expect(JSON.stringify(template)).not.toContain(country.code)
    expect(template.tags).toEqual([])
  })
})
