import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

describe('persistencia del borrador', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('restaura el texto tras recargar y lo conserva al abrir el compositor', async () => {
    const storage = createStorage()
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('window', { localStorage: storage })
    const firstLoad = await import('./composerStore')
    firstLoad.useComposerStore.getState().setDraft('nota sin publicar')

    vi.resetModules()
    const secondLoad = await import('./composerStore')
    expect(secondLoad.useComposerStore.getState().draft).toBe('nota sin publicar')
    secondLoad.useComposerStore.getState().openComposer({ kind: 'note' })
    expect(secondLoad.useComposerStore.getState().draft).toBe('nota sin publicar')
  })
})
