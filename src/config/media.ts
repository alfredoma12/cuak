import type { MediaServer } from '../lib/media/types'

export const DEFAULT_MEDIA_SERVERS: MediaServer[] = [
  {
    id: 'blossom:https://cdn.nostrcheck.me',
    url: 'https://cdn.nostrcheck.me',
    protocol: 'blossom',
  },
]

export const NOSTR_BUILD_UPLOAD_URL = 'https://nostr.build/api/v2/upload/files'
export const MAX_IMAGE_INPUT_BYTES = 10 * 1024 * 1024
export const MAX_IMAGE_OUTPUT_BYTES = 5 * 1024 * 1024
export const IMAGE_UPLOAD_TIMEOUT_MS = 60_000
