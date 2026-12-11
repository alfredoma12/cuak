import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'
import { npubEncode } from 'nostr-tools/nip19'
import { PublicIdCopy, copyPublicIdToClipboard } from '../../components/PublicIdCopy'
import {
  abbreviatePublicId,
  encodePublicId,
  shortPublicId,
} from './publicId'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ID público abreviado y copiable', () => {
  const pubkey = 'a'.repeat(64)
  const npub = npubEncode(pubkey)

  it('muestra el npub abreviado en el control, sin exponer hexadecimal', () => {
    const abbreviated = `${npub.slice(0, 10)}…${npub.slice(-6)}`
    const markup = renderToString(<PublicIdCopy pubkey={pubkey} />)
    const visibleText = markup.replace(/<[^>]*>/g, '')

    expect(encodePublicId(pubkey)).toBe(npub)
    expect(shortPublicId(pubkey)).toBe(abbreviated)
    expect(visibleText).toContain(abbreviated)
    expect(visibleText).not.toContain(npub)
    expect(markup).toContain(npub)
    expect(markup).toContain(`title="Copiar ID público completo: ${npub}"`)
    expect(markup).toContain(`aria-label="Copiar ID público completo: ${npub}"`)
    expect(npub).toHaveLength(63)
    expect(npub).toMatch(/^npub1/)
    expect(abbreviatePublicId(npub)).toBe(abbreviated)
    expect(markup).not.toContain(pubkey)
  })

  it('copia el npub completo de 63 caracteres', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    await copyPublicIdToClipboard(npub)

    expect(writeText).toHaveBeenCalledWith(npub)
    expect(writeText.mock.calls[0][0]).toHaveLength(63)
  })

  it('usa la selección temporal cuando el portapapeles no está disponible', async () => {
    const input = {
      value: '',
      readOnly: false,
      tabIndex: 0,
      style: {} as CSSStyleDeclaration,
      setAttribute: vi.fn(),
      select: vi.fn(),
      setSelectionRange: vi.fn(),
      remove: vi.fn(),
    }
    const appendChild = vi.fn()
    const execCommand = vi.fn().mockReturnValue(true)
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } })
    vi.stubGlobal('document', {
      createElement: vi.fn(() => input),
      body: { appendChild },
      execCommand,
    })

    await expect(copyPublicIdToClipboard(npub)).resolves.toBeUndefined()

    expect(input.value).toBe(npub)
    expect(input.select).toHaveBeenCalledOnce()
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(input.remove).toHaveBeenCalledOnce()
  })
})
