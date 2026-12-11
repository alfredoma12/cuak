import { useRegisterSW } from 'virtual:pwa-register/react'
import { useComposerStore } from '../store/composerStore'

export function PwaStatus() {
  const draft = useComposerStore((state) => state.draft)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered() {},
    onRegisterError() {},
  })

  return (
    <div className="pwa-status" aria-live="polite">
      {needRefresh && (
        <div className="pwa-banner" role="status">
          <span>Hay una versión nueva de Cuak.</span>
          {draft.length > 0 && (
            <span className="pwa-draft-note">
              El borrador se guarda en este dispositivo; la actualización esperará hasta que lo publiques o descartes.
            </span>
          )}
          <button
            className="button-primary"
            disabled={draft.length > 0}
            onClick={() => void updateServiceWorker(true)}
            title={
              draft.length > 0
                ? 'Cierra o guarda el borrador antes de actualizar'
                : 'Actualizar ahora'
            }
            type="button"
          >
            Actualizar
          </button>
        </div>
      )}
    </div>
  )
}
