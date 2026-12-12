export function normalizeRelayUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed.startsWith('wss://')) return null

  try {
    const url = new URL(trimmed)
    if (
      url.protocol !== 'wss:' ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.hash
    ) {
      return null
    }
    return url.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

export function normalizePublicRelayUrl(value: string): string | null {
  const normalized = normalizeRelayUrl(value)
  if (!normalized) return null
  try {
    const hostname = new URL(normalized).hostname
      .replace(/^\[|\]$/g, '')
      .toLowerCase()
      .replace(/\.$/, '')
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      !hostname.includes('.') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.lan') ||
      hostname.endsWith('.home') ||
      hostname.endsWith('.test') ||
      hostname.endsWith('.invalid') ||
      hostname.includes(':') ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)
    ) {
      return null
    }
    return normalized
  } catch {
    return null
  }
}
