import { Share } from 'lucide-react'
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import {
  dismissInstallRecommendation,
  getInstallDismissedUntil,
  isAppInstalled,
  isStandaloneMode,
  markAppInstalled,
  shouldShowInstallRecommendation,
} from '../lib/pwa/installRecommendation'
import { useTwaMode } from '../hooks/useTwaMode'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>
}

interface InstallState {
  promptEvent: BeforeInstallPromptEvent | null
  installed: boolean
  setPromptEvent: (event: BeforeInstallPromptEvent | null) => void
  setInstalled: (installed: boolean) => void
}

const useInstallStore = create<InstallState>((set) => ({
  promptEvent: null,
  installed: isAppInstalled(),
  setPromptEvent: (promptEvent) => set({ promptEvent }),
  setInstalled: (installed) => set({ installed }),
}))

export function usePwaInstallAvailable(): boolean {
  return useInstallStore((state) => Boolean(state.promptEvent))
}

export function PwaInstallCoordinator() {
  const setPromptEvent = useInstallStore((state) => state.setPromptEvent)
  const setInstalled = useInstallStore((state) => state.setInstalled)

  useEffect(() => {
    const beforeInstall = (event: Event) => {
      event.preventDefault()
      setPromptEvent(event as BeforeInstallPromptEvent)
    }
    const installed = () => {
      markAppInstalled()
      setInstalled(true)
      setPromptEvent(null)
    }
    window.addEventListener('beforeinstallprompt', beforeInstall)
    window.addEventListener('appinstalled', installed)
    return () => {
      window.removeEventListener('beforeinstallprompt', beforeInstall)
      window.removeEventListener('appinstalled', installed)
    }
  }, [setInstalled, setPromptEvent])

  return null
}

async function promptInstall(
  event: BeforeInstallPromptEvent | null,
  setPromptEvent: (event: BeforeInstallPromptEvent | null) => void,
): Promise<boolean> {
  if (!event) return false
  await event.prompt()
  const choice = await event.userChoice
  setPromptEvent(null)
  return choice.outcome === 'accepted'
}

function isInAppBrowser(): boolean {
  return /instagram|fban|fbav|messenger|line\/|twitter|tiktok/i.test(navigator.userAgent)
}

function isIosSafari(): boolean {
  const userAgent = navigator.userAgent
  return /iphone|ipad|ipod/i.test(userAgent) &&
    /safari/i.test(userAgent) &&
    !/crios|fxios|edgios/i.test(userAgent)
}

export function InstallAppButton() {
  const isTwa = useTwaMode()
  const promptEvent = useInstallStore((state) => state.promptEvent)
  const setPromptEvent = useInstallStore((state) => state.setPromptEvent)
  const [guidance, setGuidance] = useState('')

  async function install() {
    if (isInAppBrowser()) {
      setGuidance('Abre Cuak en Safari o Chrome para instalarla.')
      return
    }
    if (promptEvent) {
      try {
        const installed = await promptInstall(promptEvent, setPromptEvent)
        if (installed) {
          markAppInstalled()
          useInstallStore.getState().setInstalled(true)
        }
      } catch {
        setGuidance('No se pudo abrir la instalación. Inténtalo desde el menú del navegador.')
      }
      return
    }
    setGuidance(
      isInAppBrowser()
        ? 'Abre Cuak en Safari o Chrome para instalarla.'
        : isIosSafari()
          ? 'Toca Compartir y luego «Añadir a pantalla de inicio». Después, abre Cuak desde el icono e inicia sesión o crea tu cuenta.'
          : 'Usa la opción «Instalar app» del menú de tu navegador.',
    )
  }

  if (isTwa) return null

  return (
    <div>
      <button className="button-secondary" onClick={() => void install()} type="button">
        Instalar app
      </button>
      {guidance && <p className="settings-footnote" role="status">{guidance}</p>}
    </div>
  )
}

export function PwaInstallRecommendation({
  locked = false,
}: {
  locked?: boolean
}) {
  const isTwa = useTwaMode()
  const promptEvent = useInstallStore((state) => state.promptEvent)
  const setPromptEvent = useInstallStore((state) => state.setPromptEvent)
  const installed = useInstallStore((state) => state.installed)
  const setInstalled = useInstallStore((state) => state.setInstalled)
  const [dismissedUntil, setDismissedUntil] = useState(getInstallDismissedUntil)
  const [showGuidance, setShowGuidance] = useState(false)
  const standalone = typeof window !== 'undefined' && typeof navigator !== 'undefined'
    ? isStandaloneMode(
        window.matchMedia('(display-mode: standalone)').matches,
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone),
      )
    : false
  const visible = shouldShowInstallRecommendation({
    standalone,
    installed,
    locked,
    dismissedUntil,
  })

  useEffect(() => {
    if (isAppInstalled() && !installed) setInstalled(true)
  }, [installed, setInstalled])

  if (isTwa || !visible) return null

  async function install() {
    if (isInAppBrowser()) {
      setShowGuidance(true)
      return
    }
    if (promptEvent) {
      try {
        const accepted = await promptInstall(promptEvent, setPromptEvent)
        if (accepted) {
          markAppInstalled()
          setInstalled(true)
        }
      } catch {
        setShowGuidance(true)
      }
    } else {
      setShowGuidance(true)
    }
  }

  function dismiss() {
    setDismissedUntil(dismissInstallRecommendation())
  }

  return (
    <aside aria-label="Instalar Cuak" className="install-recommendation" role="status">
      <div className="install-recommendation-copy">
        <p>Instala Cuak en tu dispositivo para abrirla como una app.</p>
        {showGuidance && (
          <p className="install-guidance">
            {isInAppBrowser()
              ? 'Abre Cuak en el navegador para instalarla.'
              : isIosSafari()
                ? <><Share aria-hidden="true" size={16} /> Toca Compartir y luego «Añadir a pantalla de inicio». Después, abre Cuak desde el icono e inicia sesión o crea tu cuenta.</>
                : 'Usa la opción «Instalar app» del menú de tu navegador.'}
          </p>
        )}
      </div>
      <div className="install-recommendation-actions">
        <button className="button-secondary" onClick={() => void install()} type="button">
          Instalar
        </button>
        <button className="install-dismiss" onClick={dismiss} type="button">
          Ahora no
        </button>
      </div>
    </aside>
  )
}
