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

  it('conserva el borrador al cerrar y volver a abrir el compositor', async () => {
    const storage = createStorage()
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('window', { localStorage: storage })
    const { useComposerStore } = await import('./composerStore')

    useComposerStore.getState().setDraft('borrador para continuar')
    const {
      openMobileComposer,
      shouldShowMobileComposeButton,
    } = await import('../lib/navigation/mobileComposer')
    openMobileComposer(useComposerStore.getState().openComposer)
    expect(useComposerStore.getState().intent).toEqual({ kind: 'note' })
    expect(shouldShowMobileComposeButton('/', Boolean(useComposerStore.getState().intent), false)).toBe(false)
    useComposerStore.getState().closeComposer()
    expect(useComposerStore.getState().intent).toBeNull()
    expect(useComposerStore.getState().draft).toBe('borrador para continuar')

    useComposerStore.getState().openComposer({ kind: 'note' })
    expect(useComposerStore.getState().draft).toBe('borrador para continuar')
    expect(shouldShowMobileComposeButton('/', Boolean(useComposerStore.getState().intent), false)).toBe(false)
  })
})
