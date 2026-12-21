// @ts-expect-error Vitest runs in Node, but this project does not include Node type declarations.
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

const stylesheet = readFileSync(new URL('./index.css', import.meta.url), 'utf8')
const rules = Array.from(
  stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g),
  ([, selector = '', declarations = '']) => ({ selector: selector.trim(), declarations }),
)

describe('contenedores desplazables de index.css', () => {
  it('declara overscroll-behavior-y en cada selector con overflow auto o scroll', () => {
    const scrollRules = rules.filter(({ declarations }) =>
      /\boverflow(?:-[xy])?\s*:\s*[^;]*\b(?:auto|scroll)\b/i.test(declarations),
    )
    const missingOverscroll = scrollRules
      .filter(({ declarations }) => !/\boverscroll-behavior-y\s*:/i.test(declarations))
      .map(({ selector }) => selector)

    expect(scrollRules.length).toBeGreaterThan(0)
    expect(missingOverscroll).toEqual([])
  })
})

describe('truncado de nombres de perfil', () => {
  it('limita un nombre de 200 caracteres a una línea con elipsis', () => {
    const name = 'N'.repeat(200)
    const markup = renderToStaticMarkup(
      createElement('span', { className: 'profile-name-truncate' }, name),
    )
    const rule = stylesheet.match(/^\s*\.profile-name-truncate\s*\{([^{}]*)\}/m)
    const declarations = rule?.[1] ?? ''

    expect(markup).toContain(`class="profile-name-truncate">${name}</span>`)
    expect(rule).not.toBeNull()
    expect(declarations).toMatch(/min-width:\s*0\s*;/)
    expect(declarations).toMatch(/max-width:\s*100%\s*;/)
    expect(declarations).toMatch(/overflow:\s*hidden\s*;/)
    expect(declarations).toMatch(/text-overflow:\s*ellipsis\s*;/)
    expect(declarations).toMatch(/white-space:\s*nowrap\s*;/)
  })
})
