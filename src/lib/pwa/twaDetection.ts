export const TWA_SESSION_KEY = 'cuak.twa-referrer-session'
const TWA_REFERRER_PREFIX = 'android-app://lat.cuak.twa'

export function detectTwaSession(
  referrer: string,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
): boolean {
  const cached = storage.getItem(TWA_SESSION_KEY)
  if (cached !== null) return cached === 'true'

  const detected = referrer.startsWith(TWA_REFERRER_PREFIX)
  storage.setItem(TWA_SESSION_KEY, String(detected))
  return detected
}
