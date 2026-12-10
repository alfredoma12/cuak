import { useEffect } from 'react'
import { useComposerStore } from '../store/composerStore'
import { PostComposer } from './PostComposer'

export function ComposerModalHost({
  onRequireAuth,
}: {
  onRequireAuth: () => void
}) {
  const intent = useComposerStore((state) => state.intent)
  const closeComposer = useComposerStore((state) => state.closeComposer)

  useEffect(() => {
    if (!intent) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeComposer()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [intent, closeComposer])

  if (!intent) return null

  return (
    <div
      className="composer-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeComposer()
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
          onClose={closeComposer}
          onRequireAuth={onRequireAuth}
        />
      </section>
    </div>
  )
}
