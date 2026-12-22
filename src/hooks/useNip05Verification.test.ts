import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveNip05Pubkey } from './useNip05Verification'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('identificadores NIP-05 hostiles', () => {
  it.each([
    'alice@javascript:alert(1)',
    'alice@data:text/html,payload',
    'alice@vbscript:msgbox(1)',
    '<img src=x onerror=alert(1)>@example.com',
  ])('rechaza %s antes de realizar una petición', async (identifier) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      resolveNip05Pubkey(identifier, new AbortController().signal),
    ).resolves.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
