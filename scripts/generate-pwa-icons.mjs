import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('../public/pato.png', import.meta.url))
const publicDir = new URL('../public/', import.meta.url)

await mkdir(publicDir, { recursive: true })

await sharp(source)
  .resize(192, 192, { fit: 'contain', background: '#111827' })
  .png()
  .toFile(fileURLToPath(new URL('pwa-192x192.png', publicDir)))

await sharp(source)
  .resize(512, 512, { fit: 'contain', background: '#111827' })
  .png()
  .toFile(fileURLToPath(new URL('pwa-512x512.png', publicDir)))

await sharp({
  create: {
    width: 512,
    height: 512,
    channels: 4,
    background: '#111827',
  },
})
  .composite([
    {
      input: await sharp(source)
        .resize(410, 410, { fit: 'contain', background: { r: 17, g: 24, b: 39, alpha: 0 } })
        .png()
        .toBuffer(),
      gravity: 'centre',
    },
  ])
  .png()
  .toFile(fileURLToPath(new URL('pwa-maskable-512x512.png', publicDir)))

await sharp(source)
  .resize(180, 180, { fit: 'contain', background: '#111827' })
  .png()
  .toFile(fileURLToPath(new URL('apple-touch-icon.png', publicDir)))

console.log('PWA icons generated in public/')
