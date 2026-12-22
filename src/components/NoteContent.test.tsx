import { npubEncode } from 'nostr-tools/nip19'
import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { renderNoteContent } from './NoteContent'

function renderBody(content: string, profiles: Record<string, Record<string, unknown>> = {}) {
  const { body } = renderNoteContent(content, profiles)
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(Fragment, null, body),
    ),
  )
}

describe('contenido de nota hostil', () => {
  it('renderiza etiquetas HTML y nombres de mención como texto escapado', () => {
    const payload = '<img src=x onerror=alert(1)>'
    const pubkey = 'a'.repeat(64)
    const markup = renderBody(
      `Texto ${payload} nostr:${npubEncode(pubkey)}`,
      { [pubkey]: { display_name: payload } },
    )

    expect(markup).toContain('&lt;img')
    expect(markup).not.toMatch(/<img\b/i)
  })

  it('mantiene enlaces remotos HTTPS y trata hashtags hostiles como texto', () => {
    const markup = renderBody(
      'https://links.example/path #<script>alert(1)</script>',
    )

    expect(markup).toContain('href="https://links.example/path"')
    expect(markup).not.toMatch(/<script\b/i)
    expect(markup).not.toMatch(/href="(?:javascript|data|vbscript):/i)
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
  ])('no genera enlaces ni imágenes ejecutables para %s', (url) => {
    const note = renderNoteContent(url, {}, [
      ['imeta', `url ${url}`, 'alt <img src=x onerror=alert(1)>'],
    ])
    const markup = renderBody(url)

    expect(note.images).toEqual([])
    expect(markup).not.toMatch(/(?:href|src)="(?:javascript|data|vbscript):/i)
    expect(markup).not.toMatch(/<img\b/i)
  })

  it('restringe imeta a URL HTTPS, dimensiones acotadas y texto alternativo escapado', () => {
    const imageUrl = 'https://media.example/image.png'
    const alt = '<svg onload="alert(1)">'
    const note = renderNoteContent(imageUrl, {}, [[
      'imeta',
      `url ${imageUrl}`,
      `alt ${alt}`,
      'm text/html',
      'dim 99999x99999',
    ]])
    const image = note.images[0]
    const markup = image
      ? renderToStaticMarkup(createElement('img', { src: image.url, alt: image.alt }))
      : ''

    expect(image).toMatchObject({ url: imageUrl, alt })
    expect(image?.width).toBeUndefined()
    expect(image?.height).toBeUndefined()
    expect(markup).toContain('src="https://media.example/image.png"')
    expect(markup).toContain('alt="&lt;svg onload=&quot;alert(1)&quot;&gt;"')
    expect(markup).not.toContain('<svg')
  })
})
