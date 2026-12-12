import { useCallback, useEffect, useRef, useState } from 'react'
import { useComposerStore } from '../store/composerStore'
import { shouldConfirmComposerClose } from '../lib/navigation/composerClose'
import {
  isMobileComposerViewport,
  updateComposerViewportVariables,
} from '../lib/navigation/composerViewport'
import { PostComposer } from './PostComposer'
import { ComposerModalShell } from './ComposerModalShell'

export function ComposerModalHost({
  onRequireAuth,
}: {
  onRequireAuth: () => void
}) {
  const intent = useComposerStore((state) => state.intent)
  const draft = useComposerStore((state) => state.draft)
  const closeComposer = useComposerStore((state) => state.closeComposer)
  const setDraft = useComposerStore((state) => state.setDraft)
  const [hasAttachments, setHasAttachments] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const dialogRef = useRef<HTMLElement>(null)
  const historyEntry = useRef(false)
  const previousFocus = useRef<HTMLElement | null>(null)
  const isDirty = draft.length > 0 || hasAttachments
  const isDirtyRef = useRef(isDirty)
  const requestCloseRef = useRef<(afterPublish?: boolean) => void>(() => undefined)
  const confirmCloseRef = useRef(confirmClose)
  isDirtyRef.current = isDirty
  confirmCloseRef.current = confirmClose

  const finishClose = useCallback(() => {
    setConfirmClose(false)
    closeComposer()
    if (historyEntry.current) {
      historyEntry.current = false
      window.history.back()
    }
  }, [closeComposer])

  const requestClose = useCallback((afterPublish = false) => {
    if (shouldConfirmComposerClose(isDirty, afterPublish)) {
      if (!isMobileComposerViewport(
        window.innerWidth,
        window.matchMedia('(pointer: coarse)').matches,
      )) {
        if (window.confirm('¿Cerrar el compositor? Tu borrador se conservará para continuar después.')) {
          finishClose()
        }
        return
      }
      setConfirmClose(true)
      return
    }
    finishClose()
  }, [finishClose, isDirty])
  requestCloseRef.current = requestClose

  useEffect(() => {
    if (!intent) return
    setHasAttachments(false)
    setConfirmClose(false)
    const mobile = isMobileComposerViewport(
      window.innerWidth,
      window.matchMedia('(pointer: coarse)').matches,
    )
    if (mobile) {
      updateComposerViewportVariables(
        document.documentElement.style,
        window.visualViewport ?? {
          height: window.innerHeight,
          offsetTop: 0,
        },
      )
    }
    previousFocus.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    let scrollY = 0
    let previousBodyStyles: { position: string; top: string; width: string; overflow: string } | null = null
    if (mobile) {
      scrollY = window.scrollY
      previousBodyStyles = {
        position: document.body.style.position,
        top: document.body.style.top,
        width: document.body.style.width,
        overflow: document.body.style.overflow,
      }
      document.body.style.position = 'fixed'
      document.body.style.top = `-${scrollY}px`
      document.body.style.width = '100%'
      document.body.style.overflow = 'hidden'
    }

    const closeOnKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        requestCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !mobile || !dialogRef.current) return
      const focusScope = confirmCloseRef.current
        ? dialogRef.current.querySelector<HTMLElement>('.composer-close-confirm') ?? dialogRef.current
        : dialogRef.current
      const focusable = Array.from(focusScope.querySelectorAll<HTMLElement>(
        'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.offsetParent !== null)
      if (focusable.length === 0) {
        event.preventDefault()
        focusScope.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    const closeOnBack = () => {
      if (!historyEntry.current) return
      historyEntry.current = false
      if (isDirtyRef.current) {
        setConfirmClose(true)
        window.history.pushState({ cuakComposer: true }, '')
        historyEntry.current = true
      } else {
        closeComposer()
      }
    }

    if (mobile) {
      window.history.pushState({ cuakComposer: true }, '')
      historyEntry.current = true
    }
    window.addEventListener('keydown', closeOnKeys)
    window.addEventListener('popstate', closeOnBack)
    return () => {
      window.removeEventListener('keydown', closeOnKeys)
      window.removeEventListener('popstate', closeOnBack)
      if (historyEntry.current) {
        historyEntry.current = false
        window.history.back()
      }
      if (previousBodyStyles) {
        document.body.style.position = previousBodyStyles.position
        document.body.style.top = previousBodyStyles.top
        document.body.style.width = previousBodyStyles.width
        document.body.style.overflow = previousBodyStyles.overflow
        window.scrollTo(0, scrollY)
      }
      previousFocus.current?.focus()
    }
  }, [closeComposer, intent])

  useEffect(() => {
    if (!confirmClose) return
    dialogRef.current
      ?.querySelector<HTMLButtonElement>('.composer-close-confirm button')
      ?.focus()
  }, [confirmClose])

  if (!intent) return null

  return (
    <ComposerModalShell
      dialogRef={dialogRef}
      onBackdropMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <PostComposer
        intent={intent}
        modal
        onAttachmentsChange={setHasAttachments}
        onClose={requestClose}
        onRequireAuth={onRequireAuth}
      />
      {confirmClose && (
        <div
          aria-labelledby="composer-close-title"
          aria-modal="true"
          className="composer-close-confirm"
          role="alertdialog"
        >
          <h2 id="composer-close-title">¿Guardar el borrador?</h2>
          <p>
            El texto quedará guardado para continuar después.
            {hasAttachments ? ' Las imágenes adjuntas se quitarán al cerrar.' : ''}
          </p>
          <div className="composer-close-actions">
            <button className="button-primary" onClick={finishClose} type="button">
              Guardar borrador
            </button>
            <button
              className="composer-discard-button"
              onClick={() => {
                setDraft('')
                finishClose()
              }}
              type="button"
            >
              Descartar
            </button>
            <button className="composer-cancel-close" onClick={() => setConfirmClose(false)} type="button">
              Seguir escribiendo
            </button>
          </div>
        </div>
      )}
    </ComposerModalShell>
  )
}
