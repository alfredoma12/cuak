const DEFAULT_LEGAL_CONTACT = 'legal@cuak.app'
const { decode } = await import('nostr-tools/nip19')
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

const officialSource = await import('node:fs/promises').then(({ readFile }) =>
  readFile(new URL('../src/config/official.ts', import.meta.url), 'utf8'),
)
const officialNpub = officialSource.match(/const OFFICIAL_NPUB\s*=\s*'([^']*)'/)?.[1]
const officialPubkey = officialSource.match(/const OFFICIAL_PUBKEY\s*=\s*'([^']*)'/)?.[1]
let decodedOfficialPubkey = ''
try {
  const decoded = decode(officialNpub ?? '')
  if (decoded.type === 'npub') decodedOfficialPubkey = decoded.data
} catch {
  decodedOfficialPubkey = ''
}

if (
  !officialNpub ||
  !/^[0-9a-f]{64}$/i.test(decodedOfficialPubkey) ||
  decodedOfficialPubkey !== officialPubkey
) {
  console.error(
    'Build detenido: el ID público de CuakOficial no es válido o su pubkey hexadecimal no coincide.',
  )
  process.exit(1)
}

console.log('Configuración legal y cuenta oficial válidas.')
