export const TWA_SESSION_KEY = 'cuak.twa-session'
const TWA_REFERRER_PREFIX = 'android-app://lat.cuak.twa'

export function detectTwaSession(
  referrer: string,
  standalone: boolean,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
): boolean {
  const cached = storage.getItem(TWA_SESSION_KEY)
  if (cached !== null) return cached === 'true'

  const detected = referrer.startsWith(TWA_REFERRER_PREFIX) || standalone
  storage.setItem(TWA_SESSION_KEY, String(detected))
  return detected
}
