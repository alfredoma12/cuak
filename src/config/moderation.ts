import blocklistData from './blocklist.json'
import { CONTACT_EMAIL } from './contact'

type CuakBlocklistEntryFields = {
  category: 'abuso sexual infantil' | 'amenazas directas' | 'violencia concreta' | 'doxxing' | 'estafa evidente'
  date: string
  reference: string
}

export type CuakBlocklistEntry = CuakBlocklistEntryFields & (
  | { id: string; pubkey?: never }
  | { pubkey: string; id?: never }
)

export const CUAK_BLOCKLIST: readonly CuakBlocklistEntry[] = blocklistData

export const CUAK_DEFAULT_RULE_CATEGORIES = [
  'Abuso sexual infantil',
  'Amenazas directas y llamados concretos a la violencia',
  'Doxxing',
  'Estafas evidentes',
] as const

// Las opiniones, la ideología, el humor y la crítica política o al gobierno nunca son reglas de filtrado.
export const CUAK_NEVER_FILTER_CATEGORIES = [
  'opiniones',
  'ideología',
  'crítica política',
  'crítica al gobierno',
  'humor',
] as const

export const MODERATION_LIST_READ_QUORUM = 2
export const MODERATION_SPAM_THRESHOLDS = {
  hashtags: 8,
  unknownMentions: 3,
} as const
export const MODERATION_LIST_LIMITS = {
  entries: 1000,
  wordCharacters: 128,
  hashtagCharacters: 64,
  tags: 5000,
  encryptedContentCharacters: 1_000_000,
} as const
export const MODERATION_DEFAULTS = {
  syncMode: 'encrypted',
  sensitiveContentMode: 'prompt',
  hideUnknownMedia: false,
  hideHashtagSpam: false,
  hideUnknownMentionSpam: false,
  hideNoProfileSpam: false,
  hideUnreadableContent: true,
} as const
export const RULES_LAST_UPDATED_ES = '10 de diciembre de 2026'
const DEFAULT_REPOSITORY_HISTORY_URL =
  'https://github.com/search?q=Cuak+Nostr&type=repositories'

export function resolveRepositoryHistoryUrl(value: string | undefined): string {
  if (value === undefined) return DEFAULT_REPOSITORY_HISTORY_URL
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && url.hostname && !url.username && !url.password) {
      return url.href
    }
  } catch {
    throw new Error('VITE_REPOSITORY_HISTORY_URL debe ser una URL HTTPS válida.')
  }
  throw new Error('VITE_REPOSITORY_HISTORY_URL debe ser una URL HTTPS válida.')
}

export const REPOSITORY_HISTORY_URL = resolveRepositoryHistoryUrl(
  import.meta.env.VITE_REPOSITORY_HISTORY_URL,
)

export function isValidDeploymentLegalContact(
  value: string | undefined = CONTACT_EMAIL,
): boolean {
  const legacyContact = ['legal', 'cuak.app'].join('@')
  return Boolean(
    value?.trim() &&
    value.trim() !== legacyContact &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()),
  )
}
