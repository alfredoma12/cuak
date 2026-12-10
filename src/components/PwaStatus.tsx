import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useComposerStore } from '../store/composerStore'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>
}

export function PwaStatus() {
  const draft = useComposerStore((state) => state.draft)
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered() {},
    onRegisterError() {},
  })

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setInstallPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches

  return (
    <div className="pwa-status" aria-live="polite">
      {needRefresh && (
        <div className="pwa-banner" role="status">
          <span>Hay una versión nueva de Cuak.</span>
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
      {!installed && !isStandalone && installPrompt && (
        <div className="pwa-banner">
          <span>Instala Cuak para abrirla como una app.</span>
          <button
            className="button-secondary"
            onClick={() => {
              void installPrompt.prompt()
              void installPrompt.userChoice.finally(() => setInstallPrompt(null))
            }}
            type="button"
          >
            Instalar app
          </button>
        </div>
      )}
      {!installed && !isStandalone && isIos && (
        <p className="pwa-ios-note">
          En iPhone o iPad: pulsa Compartir y luego «Añadir a pantalla de inicio».
        </p>
      )}
    </div>
  )
}
