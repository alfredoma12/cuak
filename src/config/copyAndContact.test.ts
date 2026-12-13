import { describe, expect, it } from 'vitest'

import readme from '../../README.md?raw'

const sourceFiles = import.meta.glob<string>('../**/*.{ts,tsx,css}', {
  eager: true,
  import: 'default',
  query: '?raw',
})
const projectFiles = import.meta.glob<string>('../../{index.html,vite.config.ts,scripts/**/*.{js,mjs}}', {
  eager: true,
  import: 'default',
  query: '?raw',
})
const sources = [
  ...Object.entries(sourceFiles),
  ...Object.entries(projectFiles),
  ['../../README.md', readme],
]

describe('textos públicos y correos', () => {
  it('no conserva la etiqueta anterior en la interfaz ni documentación', () => {
    const oldLabel = ['Para', 'ti'].join(' ')
    const matches = sources
      .filter(([, source]) => source.toLocaleLowerCase().includes(oldLabel.toLocaleLowerCase()))
      .map(([file]) => file)
    expect(matches).toEqual([])
  })

  it('mantiene direcciones solo en la constante de configuración', () => {
    const emailPattern = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
    const matches = sources.flatMap(([file, source]) =>
      [...source.matchAll(emailPattern)].map(() => file),
    )
    expect(matches).toEqual(['./contact.ts'])
  })
})
