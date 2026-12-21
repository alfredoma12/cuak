import { useState } from 'react'
import { APK_URL } from '../config/android'
import {
  getCurrentDevicePlatform,
  getDownloadAccessMode,
  getHomeInstallNoticeMode,
  IOS_PWA_INSTRUCTIONS,
} from '../lib/platform/downloadAccess'
import {
  dismissAndroidDownloadNotice,
  getAndroidNoticeDismissedUntil,
  shouldShowAndroidDownloadNotice,
} from '../lib/pwa/androidDownloadNotice'
import { useTwaMode } from '../hooks/useTwaMode'
import { PwaInstallRecommendation, usePwaInstallAvailable } from './PwaInstall'

export function HomeInstallAccess() {
  const isTwa = useTwaMode()
  const mode = getDownloadAccessMode(getCurrentDevicePlatform(), isTwa, APK_URL)
  const pwaInstallAvailable = usePwaInstallAvailable()
  const noticeMode = getHomeInstallNoticeMode(mode, pwaInstallAvailable)
  const [dismissedUntil, setDismissedUntil] = useState(getAndroidNoticeDismissedUntil)

  if (noticeMode === 'ios-pwa') {
    return (
      <aside aria-label="Instalar Cuak en iPhone o iPad" className="ios-pwa-notice" role="note">
        {IOS_PWA_INSTRUCTIONS}
      </aside>
    )
  }
  if (noticeMode === 'pwa') return <PwaInstallRecommendation />
  if (noticeMode !== 'android') return null
  if (!shouldShowAndroidDownloadNotice(dismissedUntil)) return null

  return (
    <aside aria-label="Cuak para Android" className="android-availability-notice" role="status">
      <span>Cuak también está disponible como app para Android</span>
      <a className="button-secondary" href="/#/descargar">Descargar</a>
      <button
        className="install-dismiss"
        onClick={() => setDismissedUntil(dismissAndroidDownloadNotice())}
        type="button"
      >
        Ahora no
      </button>
    </aside>
  )
}
