import type { MouseEvent, ReactNode, Ref } from 'react'

export function ComposerModalShell({
  children,
  dialogRef,
  onBackdropMouseDown,
}: {
  children: ReactNode
  dialogRef?: Ref<HTMLElement>
  onBackdropMouseDown: (event: MouseEvent<HTMLDivElement>) => void
}) {
  return (
    <div
      className="composer-modal-backdrop is-mobile-fullscreen"
      onMouseDown={onBackdropMouseDown}
    >
      <section
        aria-label="Compositor de publicaciones"
        aria-modal="true"
        className="composer-modal"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        {children}
      </section>
    </div>
  )
}
