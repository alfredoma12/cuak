import { describe, expect, it } from 'vitest'
import { selectNip50Relays } from './search'

describe('selección de relays NIP-50', () => {
  it('usa solo los relays configurados que anuncian soporte', () => {
    expect(
      selectNip50Relays(
        ['wss://one.example', 'wss://two.example'],
        ['unsupported', 'supported'],
        ['wss://fallback.example'],
      ),
    ).toEqual({
      usedRelays: ['wss://two.example'],
      fallbackUsed: false,
      unknownRelays: [],
    })
  })

  it('usa el respaldo si los configurados no anuncian soporte y conserva los desconocidos', () => {
    expect(
      selectNip50Relays(
        ['wss://one.example', 'wss://two.example'],
        ['unsupported', 'unknown'],
        ['wss://fallback.example', 'https://invalid.example'],
      ),
    ).toEqual({
      usedRelays: ['wss://fallback.example'],
      fallbackUsed: true,
      unknownRelays: ['wss://two.example'],
    })
  })
})
