import { useQuery } from '@tanstack/react-query'
import { usePrivacyPreferenceStore } from '../store/privacyPreferenceStore'

interface Nip05Record {
  name: string
  domain: string
}

function parseNip05(value: string): Nip05Record | null {
  const separator = value.lastIndexOf('@')
  if (separator <= 0 || separator === value.length - 1) return null

  const name = value.slice(0, separator).trim()
  const domain = value.slice(separator + 1).trim()
  if (
    !/^[a-z0-9._-]+$/i.test(name) ||
    !domain ||
    /[\\/:?#@\s]/.test(domain)
  ) {
    return null
  }

  try {
    const url = new URL(`https://${domain}`)
    const hostname = url.hostname.replace(/\.$/, '').toLowerCase()
    if (
      url.protocol !== 'https:' ||
      !hostname.includes('.') ||
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.test') ||
      hostname.endsWith('.invalid') ||
      /^\d+(?:\.\d+){3}$/.test(hostname)
    ) {
      return null
    }
    return { name, domain: hostname }
  } catch {
    return null
  }
}

async function fetchNip05Pubkey(
  record: Nip05Record,
  signal: AbortSignal,
): Promise<string | null> {
  if (signal.aborted) throw new DOMException('Verificación cancelada.', 'AbortError')
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  let timedOut = false
  const timeout = window.setTimeout(() => {
    timedOut = true
    abort()
  }, 5_000)

  try {
    const response = await fetch(
      `https://${record.domain}/.well-known/nostr.json?name=${encodeURIComponent(record.name)}`,
      {
        signal: controller.signal,
        headers: { Accept: 'application/nostr+json, application/json' },
        credentials: 'omit',
        mode: 'cors',
        redirect: 'error',
        cache: 'no-store',
      },
    )
    if (!response.ok) return null
    const body = await response.text()
    if (body.length > 64 * 1024) return null

    const parsed: unknown = JSON.parse(body)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null
    }
    const names = (parsed as Record<string, unknown>).names
    if (typeof names !== 'object' || names === null || Array.isArray(names)) {
      return null
    }
    if (!Object.prototype.hasOwnProperty.call(names, record.name)) return null
    const resolved = (names as Record<string, unknown>)[record.name]
    return typeof resolved === 'string' && /^[0-9a-f]{64}$/i.test(resolved)
      ? resolved.toLowerCase()
      : null
  } catch (error) {
    if (signal.aborted && !timedOut) throw error
    return null
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

async function verifyNip05(
  record: Nip05Record,
  pubkey: string,
  signal: AbortSignal,
): Promise<boolean> {
  const resolved = await fetchNip05Pubkey(record, signal)
  return resolved === pubkey.toLowerCase()
}

export async function resolveNip05Pubkey(
  identifier: string,
  signal: AbortSignal,
): Promise<string | null> {
  const record = parseNip05(identifier)
  return record ? fetchNip05Pubkey(record, signal) : null
}

export function useNip05Resolution(identifier: string) {
  const enabled = usePrivacyPreferenceStore(
    (state) => state.verifyNip05Automatically,
  )
  const query = useQuery({
    queryKey: ['nip05-resolution', identifier.trim().toLowerCase(), enabled],
    queryFn: ({ signal }) => resolveNip05Pubkey(identifier, signal),
    enabled: identifier.includes('@') && enabled,
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
  })
  return query
}

export function useNip05Verification(identifier: string, pubkey: string): boolean {
  const enabled = usePrivacyPreferenceStore(
    (state) => state.verifyNip05Automatically,
  )
  const record = parseNip05(identifier)
  const query = useQuery({
    queryKey: ['nip05-verification', record?.name, record?.domain, pubkey],
    queryFn: ({ signal }) => {
      if (!record) return Promise.resolve(false)
      return verifyNip05(record, pubkey, signal)
    },
    enabled: enabled && Boolean(record && /^[0-9a-f]{64}$/i.test(pubkey)),
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
  })

  return enabled && query.data === true
}
