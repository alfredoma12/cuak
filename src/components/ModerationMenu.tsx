import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { MoreHorizontal, X } from 'lucide-react'
import type { Event, EventTemplate } from 'nostr-tools/pure'
import { useAuthStore } from '../store/authStore'
import { useModerationStore } from '../store/moderationStore'
import { shortPublicId } from '../lib/display/publicId'
import { AuthenticationRequiredError, useNostrPublish } from '../hooks/useNostrPublish'

type ReportCategory = 'spam' | 'illegal' | 'impersonation' | 'other'

const reportCategories: { value: ReportCategory; label: string }[] = [
  { value: 'spam', label: 'Spam' },
  { value: 'illegal', label: 'Contenido posiblemente ilegal' },
  { value: 'impersonation', label: 'Suplantación' },
  { value: 'other', label: 'Otro' },
]

export function ModerationMenu({
  pubkey,
  event,
  onRequireAuth,
  children,
}: {
  pubkey: string
  event?: Event
  onRequireAuth?: () => void
  children?: ReactNode
}) {
  const session = useAuthStore((state) => state.session)
  const moderation = useModerationStore()
  const [open, setOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const isMuted = moderation.mutedPubkeys.includes(pubkey)
  const isBlocked = moderation.blockedPubkeys.includes(pubkey)

  return (
    <div className="post-menu-wrap is-more-menu">
      <button
        aria-expanded={open}
        aria-label={`Más opciones para la cuenta ${shortPublicId(pubkey)}`}
        className="post-more"
        onClick={(click) => {
          click.stopPropagation()
          setOpen((value) => !value)
        }}
        type="button"
      >
        <MoreHorizontal aria-hidden="true" size={18} />
      </button>
      {open && (
        <div
          className="post-action-menu"
          onClick={(click) => {
            click.stopPropagation()
            if ((click.target as HTMLElement).closest('button, a')) setOpen(false)
          }}
        >
          {children}
          {session?.pubkey !== pubkey && (
            <>
              <button
                onClick={() => {
                  if (isMuted) moderation.removeMutedPubkey(pubkey)
                  else moderation.addMutedPubkey(pubkey)
                  setOpen(false)
                }}
                type="button"
              >
                {isMuted ? 'Dejar de silenciar' : 'Silenciar cuenta'}
              </button>
              <button
                onClick={() => {
                  if (isBlocked) moderation.removeBlockedPubkey(pubkey)
                  else moderation.addBlockedPubkey(pubkey)
                  setOpen(false)
                }}
                type="button"
              >
                {isBlocked ? 'Desbloquear cuenta' : 'Bloquear cuenta'}
              </button>
              <button
                onClick={() => {
                  setReportOpen(true)
                  setOpen(false)
                }}
                type="button"
              >
                Reportar…
              </button>
            </>
          )}
          <Link onClick={() => setOpen(false)} to="/reglas">Reglas de Cuak</Link>
        </div>
      )}
      {reportOpen && (
        <ReportDialog
          event={event}
          onClose={() => setReportOpen(false)}
          onRequireAuth={onRequireAuth}
          pubkey={pubkey}
        />
      )}
    </div>
  )
}

function ReportDialog({
  event,
  pubkey,
  onClose,
  onRequireAuth,
}: {
  event?: Event
  pubkey: string
  onClose: () => void
  onRequireAuth?: () => void
}) {
  const session = useAuthStore((state) => state.session)
  const { publish } = useNostrPublish()
  const dialogRef = useRef<HTMLDivElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const [category, setCategory] = useState<ReportCategory>('spam')
  const [description, setDescription] = useState('')
  const [publicConfirmed, setPublicConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reported, setReported] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    previousFocus.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    dialogRef.current?.querySelector<HTMLElement>('select, button, input')?.focus()
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault()
        onClose()
      }
      if (keyEvent.key !== 'Tab' || !dialogRef.current) return
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href]',
      )]
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (keyEvent.shiftKey && document.activeElement === first) {
        keyEvent.preventDefault()
        last.focus()
      } else if (!keyEvent.shiftKey && document.activeElement === last) {
        keyEvent.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      previousFocus.current?.focus()
    }
  }, [onClose])

  async function submitReport() {
    if (!session) {
      onRequireAuth?.()
      return
    }
    if (!publicConfirmed || busy) return
    setBusy(true)
    setError('')
    const tags: string[][] = [['p', pubkey, category]]
    if (event) tags.unshift(['e', event.id, category])
    const template: EventTemplate = {
      kind: 1984,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content: description.trim(),
    }
    try {
      await publish(template)
      setReported(true)
    } catch (reason) {
      if (reason instanceof AuthenticationRequiredError) onRequireAuth?.()
      else setError(reason instanceof Error ? reason.message : 'No se pudo enviar el reporte.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="report-modal-backdrop"
      onClick={(click) => click.stopPropagation()}
      onMouseDown={(click) => {
        click.stopPropagation()
        if (click.target === click.currentTarget) onClose()
      }}
    >
      <div
        aria-labelledby="report-dialog-title"
        aria-modal="true"
        className="report-modal"
        ref={dialogRef}
        role="dialog"
      >
        <header className="report-modal-header">
          <h2 id="report-dialog-title">{reported ? 'Reporte enviado' : 'Reportar contenido'}</h2>
          <button aria-label="Cerrar" className="relay-remove" onClick={onClose} type="button"><X aria-hidden="true" size={18} /></button>
        </header>
        {reported ? (
          <>
            <p>El reporte es público. Puedes silenciar a esta cuenta para que no aparezca en tu experiencia.</p>
            <button
              className="button-primary"
              onClick={() => {
                useModerationStore.getState().addMutedPubkey(pubkey)
                onClose()
              }}
              type="button"
            >
              Silenciar cuenta
            </button>
            <button className="report-secondary-button" onClick={onClose} type="button">Listo</button>
          </>
        ) : (
          <>
            <p>El reporte se comparte públicamente: otras personas y servicios podrán verlo.</p>
            <label className="settings-field" htmlFor="report-category">
              <span>Categoría</span>
              <select
                id="report-category"
                onChange={(change) => setCategory(change.currentTarget.value as ReportCategory)}
                value={category}
              >
                {reportCategories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="settings-field" htmlFor="report-description">
              <span>Información adicional (opcional)</span>
              <textarea
                id="report-description"
                maxLength={500}
                onChange={(change) => setDescription(change.currentTarget.value)}
                rows={3}
                value={description}
              />
            </label>
            <label className="settings-toggle">
              <input
                checked={publicConfirmed}
                onChange={(change) => setPublicConfirmed(change.currentTarget.checked)}
                type="checkbox"
              />
              <span>Entiendo que este reporte será público.</span>
            </label>
            {error && <p className="settings-message is-error" role="alert">{error}</p>}
            <div className="report-modal-actions">
              <Link to="/reglas" onClick={onClose}>Leer las reglas de Cuak</Link>
              <button className="button-primary" disabled={!publicConfirmed || busy} onClick={() => void submitReport()} type="button">
                {busy ? 'Enviando…' : 'Enviar reporte'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
