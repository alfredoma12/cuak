const DEFAULT_LEGAL_CONTACT = 'legal@cuak.app'
const configured =
  process.env.VITE_MODERATION_LEGAL_CONTACT?.trim()
  || process.env.MODERATION_LEGAL_CONTACT?.trim()

const source = await import('node:fs/promises').then(({ readFile }) =>
  readFile(new URL('../src/config/moderation.ts', import.meta.url), 'utf8'),
)
const sourceHasDefaultFallback = source.includes("?? 'legal@cuak.app'")
const value = configured || (sourceHasDefaultFallback ? DEFAULT_LEGAL_CONTACT : '')

if (!value || value === DEFAULT_LEGAL_CONTACT) {
  console.error(
    'Build detenido: configura VITE_MODERATION_LEGAL_CONTACT con un contacto legal real.',
  )
  process.exit(1)
}

console.log('Configuración legal de despliegue válida.')
