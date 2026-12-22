import { describe, expect, it } from 'vitest'

const sourceFiles = import.meta.glob<string>('../**/*.{ts,tsx,css}', {
  eager: true,
  import: 'default',
  query: '?raw',
})
const projectFiles = import.meta.glob<string>(
  '../../{README.md,index.html,vite.config.ts,public/**/*.{html,json,webmanifest},public/.well-known/assetlinks.json,scripts/**/*.{js,mjs},.github/workflows/**/*.{yml,yaml}}',
  {
    eager: true,
    import: 'default',
    query: '?raw',
  },
)

describe('textos públicos', () => {
  it('no contiene etiquetas de prueba o beta en la copia distribuida', () => {
    // Test sources and fixtures are excluded; "comprueba" is an unrelated verb.
    const sources = [
      ...Object.entries(sourceFiles).filter(([file]) => !/\.test\.[^.]+$/.test(file)),
      ...Object.entries(projectFiles),
    ]
    const bannedCopy = /\b(?:prueba|beta)\b|versión\s+de\s+prueba/i
    const matches = sources
      .filter(([, source]) => bannedCopy.test(source))
      .map(([file]) => file)

    expect(matches).toEqual([])
  })
})
