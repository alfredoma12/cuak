import { useState } from 'react'
import { Copy } from 'lucide-react'
import {
  abbreviatePublicId,
  encodePublicId,
} from '../lib/display/publicId'

export async function copyPublicIdToClipboard(npub: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(npub)
    return
  } catch {
    const input = document.createElement('input')
    input.value = npub
    input.readOnly = true
    input.tabIndex = -1
    input.setAttribute('aria-hidden', 'true')
    input.style.position = 'fixed'
    input.style.opacity = '0'
    input.style.pointerEvents = 'none'
    document.body.appendChild(input)
    try {
      input.select()
      input.setSelectionRange(0, input.value.length)
      if (!document.execCommand('copy')) {
        throw new Error('El navegador no permitió copiar el ID.')
      }
    } finally {
      input.remove()
    }
  }
}

export function PublicIdCopy({
  pubkey,
  showLabel = true,
}: {
  pubkey: string
  showLabel?: boolean
}) {
  const [notice, setNotice] = useState('')
  const npub = encodePublicId(pubkey)
  const abbreviated = abbreviatePublicId(npub)
  const accessibleName = `Copiar ID público completo: ${npub}`

  async function copy() {
    try {
      await copyPublicIdToClipboard(npub)
      setNotice('ID copiado')
    } catch {
      setNotice('No se pudo copiar. Selecciona el ID e inténtalo de nuevo.')
    }
  }

  return (
    <div className="public-id-block">
      <div className="public-id-control">
        {showLabel && <span className="public-id-label">ID público ·</span>}
        <button
          aria-label={accessibleName}
          className="public-id-value"
          onClick={() => void copy()}
          title={accessibleName}
          type="button"
        >
          {abbreviated}
        </button>
        <button
          aria-label={accessibleName}
          className="public-id-copy"
          onClick={() => void copy()}
          title={accessibleName}
          type="button"
        >
          <Copy aria-hidden="true" size={14} />
          <span>Copiar</span>
        </button>
      </div>
      <span aria-live="polite" className="public-id-notice" role="status">
        {notice}
      </span>
    </div>
  )
}
