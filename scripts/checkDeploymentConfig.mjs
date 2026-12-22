const { decode } = await import('nostr-tools/nip19')
const { loadEnv } = await import('vite')
const fileEnv = loadEnv('production', process.cwd(), '')
const configured = process.env.VITE_MODERATION_LEGAL_CONTACT
  ?? fileEnv.VITE_MODERATION_LEGAL_CONTACT
  ?? process.env.VITE_FEEDBACK_EMAIL
  ?? fileEnv.VITE_FEEDBACK_EMAIL
const legacyContact = ['legal', 'cuak.app'].join('@')

const source = await import('node:fs/promises').then(({ readFile }) =>
  readFile(new URL('../src/config/contact.ts', import.meta.url), 'utf8'),
)
const defaultContact = source.match(/DEFAULT_CONTACT_EMAIL\s*=\s*'([^']*)'/)?.[1]
const value = configured === undefined ? defaultContact : configured.trim()
const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value ?? '')

if (!value || value === legacyContact || !validEmail) {
  console.error(
    'Build detenido: configura un correo de contacto válido y no vacío.',
  )
  process.exit(1)
}

const repositoryHistoryUrl =
  process.env.VITE_REPOSITORY_HISTORY_URL
  ?? fileEnv.VITE_REPOSITORY_HISTORY_URL
if (repositoryHistoryUrl !== undefined) {
  let validRepositoryHistoryUrl = false
  try {
    const url = new URL(repositoryHistoryUrl)
    validRepositoryHistoryUrl =
      url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password
  } catch {
    validRepositoryHistoryUrl = false
  }
  if (!validRepositoryHistoryUrl) {
    console.error(
      'Build detenido: VITE_REPOSITORY_HISTORY_URL debe ser una URL HTTPS válida.',
    )
    process.exit(1)
  }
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
