import { useState } from 'react'
import { detectTwaSession } from '../lib/pwa/twaDetection'

export function useTwaMode(): boolean {
  const [isTwa] = useState(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false
    return detectTwaSession(document.referrer, window.sessionStorage)
  })
  return isTwa
}
