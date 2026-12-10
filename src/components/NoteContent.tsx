import { parse as parseNip27 } from 'nostr-tools/nip27'
import { npubEncode } from 'nostr-tools/nip19'
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'

type ProfileMetadata = Record<string, unknown>

export interface RenderedNote {
  body: ReactNode
  images: RenderedImage[]
}

export interface RenderedImage {
  url: string
  mime?: string
  width?: number
  height?: number
  alt: string
}

function safeHttpsUrl(value: string): string | null {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function isImageUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      /\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname)
    )
  } catch {
    return false
  }
}

function shortNpub(pubkey: string): string {
  const npub = npubEncode(pubkey)
  return `${npub.slice(0, 10)}…${npub.slice(-5)}`
}

function profileLabel(pubkey: string, profiles: Record<string, ProfileMetadata>) {
  const profile = profiles[pubkey]
  for (const field of ['display_name', 'name']) {
    const value = profile?.[field]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return shortNpub(pubkey)
}

export function renderNoteContent(
  content: string,
  profiles: Record<string, ProfileMetadata>,
  tags: string[][] = [],
): RenderedNote {
  const images: RenderedImage[] = []
  const rendered: ReactNode[] = []
  const metadataByUrl = new Map<string, Partial<RenderedImage>>()

  for (const tag of tags) {
    if (tag[0] !== 'imeta') continue
    const metadata: Record<string, string> = {}
    for (const value of tag.slice(1)) {
      const separator = value.indexOf(' ')
      if (separator <= 0) continue
      metadata[value.slice(0, separator)] = value.slice(separator + 1)
    }
    const url = safeHttpsUrl(metadata.url ?? '')
    if (!url) continue
    const dimensions = /^(\d{1,5})x(\d{1,5})$/.exec(metadata.dim ?? '')
    const width = dimensions ? Number(dimensions[1]) : 0
    const height = dimensions ? Number(dimensions[2]) : 0
    metadataByUrl.set(url, {
      url,
      mime: metadata.m,
      width: width > 0 && width <= 30_000 ? width : undefined,
      height: height > 0 && height <= 30_000 ? height : undefined,
      alt: metadata.alt ?? 'Imagen adjunta a la publicación',
    })
  }

  for (const [index, block] of [...parseNip27(content)].entries()) {
    const key = `${block.start}-${block.end}-${index}`
    if (block.type === 'image' || (block.type === 'url' && isImageUrl(block.url))) {
      const imageUrl = safeHttpsUrl(block.url)
      if (
        imageUrl &&
        isImageUrl(imageUrl) &&
        !images.some((image) => image.url === imageUrl)
      ) {
        images.push({
          url: imageUrl,
          alt: 'Imagen adjunta a la publicación',
          ...metadataByUrl.get(imageUrl),
        })
      } else if (imageUrl) {
        rendered.push(
          <a
            href={imageUrl}
            key={key}
            rel="noopener noreferrer nofollow"
            target="_blank"
          >
            {block.url}
          </a>,
        )
      } else {
        rendered.push(<span key={key}>{block.url}</span>)
      }
      continue
    }

    if (block.type === 'text') {
      rendered.push(<span key={key}>{block.text}</span>)
      continue
    }

    if (block.type === 'hashtag') {
      const hashtag = block.value.replace(/^#/, '')
      rendered.push(
        <Link key={key} to={`/explorar?tag=${encodeURIComponent(hashtag)}`}>
          {block.value.startsWith('#') ? block.value : `#${block.value}`}
        </Link>,
      )
      continue
    }

    if (block.type === 'reference' && 'pubkey' in block.pointer) {
      const pubkey = block.pointer.pubkey
      rendered.push(
        <Link
          aria-label={`Perfil de ${profileLabel(pubkey, profiles)}`}
          key={key}
          to={`/perfil/${encodeURIComponent(pubkey)}`}
        >
          @{profileLabel(pubkey, profiles)}
        </Link>,
      )
      continue
    }

    if (block.type === 'reference' && 'id' in block.pointer) {
      rendered.push(
        <Link
          aria-label="Abrir nota referenciada"
          key={key}
          to={`/nota/${block.pointer.id}`}
        >
          nota citada
        </Link>,
      )
      continue
    }

    if (block.type === 'reference' && 'author' in block.pointer && block.pointer.author) {
      const pubkey = block.pointer.author
      rendered.push(
        <Link
          aria-label={`Perfil de ${profileLabel(pubkey, profiles)}`}
          key={key}
          to={`/perfil/${encodeURIComponent(pubkey)}`}
        >
          @{profileLabel(pubkey, profiles)}
        </Link>,
      )
      continue
    }

    if (block.type === 'url' || block.type === 'video' || block.type === 'audio') {
      const href = safeHttpsUrl(block.url)
      rendered.push(
        href ? (
          <a
            href={href}
            key={key}
            rel="noopener noreferrer nofollow"
            target="_blank"
          >
            {block.url}
          </a>
        ) : (
          <span key={key}>{block.url}</span>
        ),
      )
      continue
    }

    rendered.push(
      <span key={key}>
        {'url' in block ? block.url : 'value' in block ? `#${block.value}` : ''}
      </span>,
    )
  }

  return { body: rendered, images }
}
