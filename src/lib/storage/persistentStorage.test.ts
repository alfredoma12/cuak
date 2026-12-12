import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getPersistentStorageStatus,
  requestPersistentStorage,
} from './persistentStorage'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('almacenamiento persistente', () => {
  it('informa si la persistencia se concede o no', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        persisted: vi.fn().mockResolvedValue(false),
        persist: vi.fn().mockResolvedValue(true),
      },
    })

    expect(await getPersistentStorageStatus()).toBe('not-granted')
    expect(await requestPersistentStorage()).toBe('granted')
  })

  it('indica cuando el navegador no ofrece almacenamiento persistente', async () => {
    vi.stubGlobal('navigator', { storage: {} })

    expect(await getPersistentStorageStatus()).toBe('unsupported')
    expect(await requestPersistentStorage()).toBe('unsupported')
  })
})
