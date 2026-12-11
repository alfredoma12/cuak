import { useCallback, useEffect } from 'react'
import { useComposerStore } from '../store/composerStore'
import { PostComposer } from './PostComposer'

export function ComposerModalHost({
  onRequireAuth,
}: {
  onRequireAuth: () => void
}) {
  const intent = useComposerStore((state) => state.intent)
  const draft = useComposerStore((state) => state.draft)
  const closeComposer = useComposerStore((state) => state.closeComposer)
  const requestClose = useCallback((afterPublish = false) => {
    if (
      !afterPublish &&
      draft.trim() &&
      !window.confirm('¿Cerrar el compositor? Tu borrador se conservará para continuar después.')
    ) return
    closeComposer()
  }, [closeComposer, draft])

  useEffect(() => {
    if (!intent) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [intent, requestClose])

  if (!intent) return null

  return (
    <div
      className="composer-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <section
        aria-label="Compositor de publicaciones"
        aria-modal="true"
        className="composer-modal"
        role="dialog"
      >
        <PostComposer
          intent={intent}
          modal
          onClose={requestClose}
          onRequireAuth={onRequireAuth}
        />
      </section>
    </div>
  )
}
