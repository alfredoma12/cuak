import { describe, expect, it } from 'vitest'
import { isGarbageContent } from './contentQuality'

describe('isGarbageContent', () => {
  it('detecta texto base64 largo y contenido NIP-04', () => {
    expect(isGarbageContent('A1b2+/='.repeat(20))).toBe(true)
    expect(
      isGarbageContent(
        `mensaje cifrado?iv=${'Ab9+/C4dEfGhIjKlMnOpQrStUvWxYz0123456789'.repeat(2)}==`,
      ),
    ).toBe(true)
  })

  it('conserva español normal, URLs largas y palabras legítimas largas', () => {
    expect(isGarbageContent('¡Qué bonito día! ¿Vamos a tomar café?')).toBe(false)
    expect(
      isGarbageContent(`Mira este enlace: https://example.com/${'x'.repeat(180)}`),
    ).toBe(false)
    expect(
      isGarbageContent('electroencefalografistasupercalifragilistico'.repeat(4)),
    ).toBe(false)
  })

  it('quita hashtags y referencias antes de evaluar el contenido restante', () => {
    expect(isGarbageContent(`#${'hashtag'.repeat(18)}`)).toBe(false)
    expect(isGarbageContent(`nostr:${'a'.repeat(100)}`)).toBe(false)
  })
})
