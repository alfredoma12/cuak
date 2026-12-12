import { describe, expect, it } from 'vitest'
import { canFetchFilteredPage } from './useFilteredPageFill'

describe('relleno de páginas filtradas', () => {
  it('solicita páginas extra solo si hacen falta y no supera dos por ciclo', () => {
    const base = {
      visibleCount: 18,
      pageCount: 2,
      hasNextPage: true,
      lastAutoPageCount: 2,
    }

    expect(canFetchFilteredPage({ ...base, extraPages: 0, lastAutoPageCount: 1 })).toBe(true)
    expect(canFetchFilteredPage({ ...base, extraPages: 2, lastAutoPageCount: 1 })).toBe(false)
    expect(canFetchFilteredPage({ ...base, visibleCount: 30, extraPages: 0 })).toBe(false)
    expect(canFetchFilteredPage({ ...base, hasNextPage: false, extraPages: 0 })).toBe(false)
  })
})
