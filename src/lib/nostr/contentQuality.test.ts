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

  it('detecta hashes hexadecimales largos y JSON de telemetría', () => {
    expect(isGarbageContent('45c40f17c87ed2dbc27b9cae71155223aa9216ade1874d6a')).toBe(true)
    expect(
      isGarbageContent(
        '{"type":"zone_presence","zone":"north","devicePk":"abc","relays":["wss://r.example"],"metrics":{"online":1},"ttl":120}',
      ),
    ).toBe(true)
  })

  it('detecta texto largo dominado por símbolos, llaves y cifras', () => {
    expect(isGarbageContent('{"x":1234567890,"y":9876543210,"z":[1,2,3,4,5]}........')).toBe(true)
  })

  it('no oculta frases normales, números en una frase, código corto ni URLs', () => {
    expect(isGarbageContent('Hoy caminamos por el parque y luego tomamos un café.')).toBe(false)
    expect(isGarbageContent('El número de referencia es 123456789012345678901234.')).toBe(false)
    expect(isGarbageContent('El código "a1b2-c3d4" aparece en la pantalla.')).toBe(false)
    expect(isGarbageContent(`https://example.com/${'a'.repeat(180)}`)).toBe(false)
  })
})
