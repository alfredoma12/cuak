import { describe, expect, it } from 'vitest'
import { blossomUploadIsAdvertised } from './upload'

describe('compatibilidad de subida Blossom', () => {
  it('requiere PUT en ambos encabezados de descubrimiento BUD-01', () => {
    expect(blossomUploadIsAdvertised('PUT, HEAD, OPTIONS', 'PUT, HEAD, OPTIONS')).toBe(true)
    expect(blossomUploadIsAdvertised('PUT, HEAD, OPTIONS', null)).toBe(false)
    expect(blossomUploadIsAdvertised(null, 'PUT, HEAD, OPTIONS')).toBe(false)
    expect(blossomUploadIsAdvertised('GET, OPTIONS', 'GET, OPTIONS')).toBe(false)
  })

  it('compara métodos sin distinguir mayúsculas ni espacios', () => {
    expect(blossomUploadIsAdvertised('get, put, options', 'GET, PUT, OPTIONS')).toBe(true)
  })
})
