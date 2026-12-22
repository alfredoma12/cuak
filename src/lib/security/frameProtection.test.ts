import { describe, expect, it, vi } from 'vitest'
import { startAppUnlessFramed } from './frameProtection'

class FakeElement {
  className = ''
  href = ''
  rel = ''
  target = ''
  textContent = ''
  attributes: Record<string, string> = {}
  children: (FakeElement | string)[] = []

  append(...children: (FakeElement | string)[]) {
    this.children.push(...children)
  }

  replaceChildren(...children: FakeElement[]) {
    this.children = children
  }

  setAttribute(name: string, value: string) {
    this.attributes[name] = value
  }
}

function fakeDocument(root: FakeElement) {
  return {
    getElementById: vi.fn(() => root),
    createElement: vi.fn(() => new FakeElement()),
  } as unknown as Pick<Document, 'getElementById' | 'createElement'>
}

describe('protección de framing', () => {
  it('muestra el aviso y no monta la app si top y self son distintos', () => {
    const root = new FakeElement()
    const documentRef = fakeDocument(root)
    const mountApp = vi.fn()

    const started = startAppUnlessFramed(
      { top: {}, self: {} } as unknown as Pick<Window, 'top' | 'self'>,
      documentRef,
      mountApp,
    )

    const notice = root.children[0] as FakeElement
    const message = notice.children[0] as FakeElement
    const link = message.children[1] as FakeElement
    expect(started).toBe(false)
    expect(mountApp).not.toHaveBeenCalled()
    expect(notice.className).toBe('frame-protection-notice')
    expect(notice.attributes).toEqual({ 'aria-live': 'assertive', role: 'alert' })
    expect(message.children[0]).toBe('Abre Cuak directamente en ')
    expect(link.textContent).toBe('cuak.lat')
    expect(link.href).toBe('https://cuak.lat/')
    expect(link.target).toBe('_top')
    expect(link.rel).toBe('noopener')
  })

  it('monta la app cuando la ventana no está dentro de un marco', () => {
    const root = {}
    const mountApp = vi.fn()
    const self = {}

    expect(
      startAppUnlessFramed(
        { top: self, self } as unknown as Pick<Window, 'top' | 'self'>,
        fakeDocument(root as FakeElement),
        mountApp,
      ),
    ).toBe(true)
    expect(mountApp).toHaveBeenCalledOnce()
  })
})
