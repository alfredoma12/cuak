import countryData from '../../config/countryHashtags.json'
import type { Event, EventTemplate } from 'nostr-tools/pure'

export interface CountryHashtags {
  code: string
  name: string
  primary: string
  secondary: string[]
}

export const COUNTRY_HASHTAGS = countryData as CountryHashtags[]

const COUNTRY_BY_TAG = new Map(
  COUNTRY_HASHTAGS.flatMap((country) =>
    [country.primary, ...country.secondary].map((tag) => [tag.toLowerCase(), country.code] as const),
  ),
)
const TEXT_HASHTAG = /#([\p{L}\p{N}_-]+)/gu

export function countryCodesFromHashtags(values: Iterable<string>): Set<string> {
  const countries = new Set<string>()
  for (const raw of values) {
    const tag = raw.replace(/^#/, '').trim().normalize('NFKC').toLowerCase()
    const code = COUNTRY_BY_TAG.get(tag)
    if (code) countries.add(code)
  }
  return countries
}

export function countryCodesInText(text: string): Set<string> {
  const tags = [...text.matchAll(TEXT_HASHTAG)].map((match) => match[1])
  return countryCodesFromHashtags(tags)
}

export function countryCodesInEvent(event: Pick<Event, 'content' | 'tags'>): Set<string> {
  const contentTags = [...event.content.matchAll(TEXT_HASHTAG)].map((match) => match[1])
  const eventTags = event.tags
    .filter((tag) => tag[0] === 't' && tag[1])
    .map((tag) => tag[1])
  return countryCodesFromHashtags([...contentTags, ...eventTags])
}

export function hasExcessCountryHashtags(event: Pick<Event, 'content' | 'tags'>): boolean {
  return countryCodesInEvent(event).size > 3
}

export function toggleCountryHashtag(text: string, countryTag: string): string {
  const normalized = countryTag.replace(/^#/, '').toLowerCase()
  const escapedTag = normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const exactHashtag = new RegExp(
    `(^|[^\\p{L}\\p{N}_#])#${escapedTag}(?=$|[^\\p{L}\\p{N}_-])`,
    'iu',
  )
  if (exactHashtag.test(text)) {
    return text.replace(exactHashtag, '$1').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trimEnd()
  }
  return `${text.trimEnd()}${text.trim() ? '\n\n' : ''}#${normalized}`
}

export function extractHashtagTags(text: string): string[][] {
  return [...new Set([...text.matchAll(TEXT_HASHTAG)].map((match) => match[1].normalize('NFKC').toLowerCase()))]
    .map((tag) => ['t', tag])
}

export function createPublicNoteTemplate(
  content: string,
  tags: string[][],
  createdAt: number,
): EventTemplate {
  return { kind: 1, content, tags, created_at: createdAt }
}

