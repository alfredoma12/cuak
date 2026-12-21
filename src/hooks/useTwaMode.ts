import { useState } from 'react'
import { detectTwaSession } from '../lib/pwa/twaDetection'

export function useTwaMode(): boolean {
  const [isTwa] = useState(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false
    const standalone = typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches
    return detectTwaSession(document.referrer, standalone, window.sessionStorage)
  })
  return isTwa
}
