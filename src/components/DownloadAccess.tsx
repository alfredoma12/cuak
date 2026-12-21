import type { ReactNode } from 'react'
import { APK_URL } from '../config/android'
import {
  getCurrentDevicePlatform,
  getDownloadAccessMode,
  IOS_PWA_INSTRUCTIONS,
} from '../lib/platform/downloadAccess'
import { useTwaMode } from '../hooks/useTwaMode'

export function DownloadAccess({
  children,
  className,
  instructionsClassName,
  onActivate,
}: {
  children: ReactNode
  className?: string
  instructionsClassName?: string
  onActivate?: () => void
}) {
  const isTwa = useTwaMode()
  const mode = getDownloadAccessMode(
    getCurrentDevicePlatform(),
    isTwa,
    APK_URL,
  )

  if (mode === 'ios-pwa') {
    return <p className={instructionsClassName ?? className}>{IOS_PWA_INSTRUCTIONS}</p>
  }
  if (mode !== 'download') return null
  if (onActivate) {
    return <button className={className} onClick={onActivate} type="button">{children}</button>
  }
  return <a className={className} href="/#/descargar">{children}</a>
}
