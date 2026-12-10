import { signEvent } from '../nostr/publish'
import type { AuthSession } from '../../store/authStore'
import type { MediaServer, ProcessedImage, UploadedImage } from './types'
import { IMAGE_UPLOAD_TIMEOUT_MS } from '../../config/media'
import { normalizeMediaServerUrl } from './serverUrl'

interface UploadProgress {
  loaded: number
  total: number
}

interface UploadResponse {
  url: string
  sha256: string
  size: number
  mime?: string
}

const blossomCapabilities = new Map<string, { expiresAt: number; promise: Promise<void> }>()
const BLOSSOM_AUTHORIZATION_TTL_SECONDS = 5 * 60

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hashBytes(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

function safeHttpsUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}

function readUploadResponse(
  bodyText: string,
  server: MediaServer,
): UploadResponse {
  let decoded: unknown
  try {
    decoded = JSON.parse(bodyText)
  } catch {
    throw new Error('El servidor devolvió una respuesta que no es JSON válida.')
  }
  if (typeof decoded !== 'object' || decoded === null) {
    throw new Error('El servidor devolvió una respuesta incompleta.')
  }

  let descriptor: unknown = decoded
  if (server.protocol === 'nostrbuild') {
    const data = (decoded as { data?: unknown }).data
    descriptor = Array.isArray(data) ? data[0] : data
    if ((decoded as { status?: unknown }).status !== 'success') {
      const message = (decoded as { message?: unknown }).message
      throw new Error(
        typeof message === 'string' ? message : 'nostr.build no aceptó la imagen.',
      )
    }
  }
  if (typeof descriptor !== 'object' || descriptor === null) {
    throw new Error('El servidor no devolvió los datos de la imagen.')
  }
  const fields = descriptor as Record<string, unknown>
  const url = safeHttpsUrl(fields.url)
  const sha256 =
    typeof fields.sha256 === 'string' ? fields.sha256.toLowerCase() : ''
  const size = Number(fields.size)
  const mime =
    typeof fields.mime === 'string'
      ? fields.mime
      : typeof fields.type === 'string' && fields.type.startsWith('image/')
        ? fields.type
        : undefined
  if (!url || !/^[0-9a-f]{64}$/.test(sha256) || !Number.isSafeInteger(size)) {
    throw new Error('El servidor devolvió una URL, hash o tamaño no válido.')
  }
  return { url, sha256, size, mime }
}

export function blossomUploadIsAdvertised(
  allow: string | null,
  advertisedMethods: string | null,
): boolean {
  const allowsPut = (value: string | null) =>
    Boolean(value?.split(',').some((method) => method.trim().toUpperCase() === 'PUT'))
  return allowsPut(allow) && allowsPut(advertisedMethods)
}

function makeMultipartBody(image: ProcessedImage): {
  body: Blob
  contentType: string
} {
  const boundary = `----Cuak${crypto.randomUUID().replace(/-/g, '')}`
  const extension = image.mime === 'image/jpeg' ? 'jpg' : image.mime.split('/')[1]
  const filename = `cuak-image.${extension}`.replace(/[^a-zA-Z0-9_.-]/g, '_')
  const opening = [
    `--${boundary}`,
    `Content-Disposition: form-data; name="file[]"; filename="${filename}"`,
    `Content-Type: ${image.mime}`,
    '',
    '',
  ].join('\r\n')
  const closing = `\r\n--${boundary}--\r\n`
  return {
    body: new Blob([opening, image.blob, closing]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  }
}

function xhrUpload(
  url: string,
  method: 'PUT' | 'POST',
  body: Blob,
  contentType: string,
  authorization: string,
  signal: AbortSignal,
  onProgress?: (progress: UploadProgress) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Carga cancelada.', 'AbortError'))
      return
    }
    const request = new XMLHttpRequest()
    const cleanup = () => signal.removeEventListener('abort', abort)
    const abort = () => request.abort()
    request.open(method, url, true)
    request.timeout = IMAGE_UPLOAD_TIMEOUT_MS
    request.responseType = 'text'
    request.setRequestHeader('Authorization', authorization)
    request.setRequestHeader('Content-Type', contentType)
    request.upload.onprogress = (event) => {
      onProgress?.({ loaded: event.loaded, total: event.total })
    }
    request.onload = () => {
      cleanup()
      if (request.status < 200 || request.status >= 300) {
        const detail =
          request.status === 402
            ? 'El servidor requiere un pago o una cuenta.'
            : request.status === 401 || request.status === 403
              ? 'El servidor rechazó la autorización.'
              : request.status === 413
                ? 'El servidor no acepta imágenes de este tamaño.'
                : `El servidor respondió con HTTP ${request.status}.`
        reject(new Error(detail))
        return
      }
      resolve(request.responseText)
    }
    request.onerror = () => {
      cleanup()
      reject(new Error('No se pudo conectar con el servidor de imágenes.'))
    }
    request.ontimeout = () => {
      cleanup()
      reject(new Error('La subida tardó demasiado y se canceló.'))
    }
    request.onabort = () => {
      cleanup()
      reject(new DOMException('Carga cancelada.', 'AbortError'))
    }
    signal.addEventListener('abort', abort, { once: true })
    request.send(body)
  })
}

function probeBlossomUpload(server: MediaServer, signal: AbortSignal): Promise<void> {
  const cached = blossomCapabilities.get(server.url)
  if (cached && cached.expiresAt > Date.now()) return cached.promise
  const url = `${server.url}/upload`
  const promise = new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Carga cancelada.', 'AbortError'))
      return
    }
    const request = new XMLHttpRequest()
    const cleanup = () => signal.removeEventListener('abort', abort)
    const abort = () => request.abort()
    request.open('OPTIONS', url, true)
    request.timeout = 10_000
    request.onload = () => {
      cleanup()
      if (request.status < 200 || request.status >= 300) {
        reject(new Error('El servidor Blossom no permite consultar sus funciones de subida.'))
        return
      }
      const allow = request.getResponseHeader('Allow')
      const advertised = request.getResponseHeader('Access-Control-Allow-Methods')
      if (!blossomUploadIsAdvertised(allow, advertised)) {
        reject(new Error('El servidor Blossom no anuncia compatibilidad con PUT /upload.'))
        return
      }
      resolve()
    }
    request.onerror = () => {
      cleanup()
      reject(new Error('No se pudo comprobar el soporte Blossom del servidor.'))
    }
    request.ontimeout = () => {
      cleanup()
      reject(new Error('La comprobación del servidor Blossom tardó demasiado.'))
    }
    request.onabort = () => {
      cleanup()
      reject(new DOMException('Carga cancelada.', 'AbortError'))
    }
    signal.addEventListener('abort', abort, { once: true })
    request.send()
  })
  blossomCapabilities.set(server.url, {
    expiresAt: Date.now() + 10 * 60_000,
    promise,
  })
  void promise.catch(() => blossomCapabilities.delete(server.url))
  return promise
}

async function blossomAuthorization(
  image: ProcessedImage,
  server: MediaServer,
  session: AuthSession,
): Promise<string> {
  const hostname = new URL(server.url).hostname.toLowerCase()
  const event = await signEvent(session, {
    kind: 24242,
    created_at: Math.floor(Date.now() / 1000),
    content: `Subir imagen procesada a ${hostname}`,
    tags: [
      ['t', 'upload'],
      ['x', image.sha256],
      ['server', hostname],
      [
        'expiration',
        String(Math.floor(Date.now() / 1000) + BLOSSOM_AUTHORIZATION_TTL_SECONDS),
      ],
    ],
  })
  return `Nostr ${toBase64Url(new TextEncoder().encode(JSON.stringify(event)))}`
}

async function nip98Authorization(
  url: string,
  body: Blob,
  session: AuthSession,
): Promise<string> {
  const payload = await hashBytes(await body.arrayBuffer())
  const event = await signEvent(session, {
    kind: 27235,
    created_at: Math.floor(Date.now() / 1000),
    content: '',
    tags: [
      ['u', url],
      ['method', 'POST'],
      ['payload', payload],
    ],
  })
  return `Nostr ${toBase64(new TextEncoder().encode(JSON.stringify(event)))}`
}

async function uploadToServer(
  image: ProcessedImage,
  server: MediaServer,
  session: AuthSession,
  signal: AbortSignal,
  onProgress?: (progress: UploadProgress) => void,
): Promise<UploadedImage> {
  let url: string
  let method: 'PUT' | 'POST'
  let body: Blob
  let contentType: string
  if (server.protocol === 'blossom') {
    url = `${server.url}/upload`
    method = 'PUT'
    body = image.blob
    contentType = image.mime
    await probeBlossomUpload(server, signal)
  } else {
    url = server.url
    method = 'POST'
    const multipart = makeMultipartBody(image)
    body = multipart.body
    contentType = multipart.contentType
  }

  const authorization =
    server.protocol === 'blossom'
      ? await blossomAuthorization(image, server, session)
      : await nip98Authorization(url, body, session)
  const responseText = await xhrUpload(
    url,
    method,
    body,
    contentType,
    authorization,
    signal,
    onProgress,
  )
  const descriptor = readUploadResponse(responseText, server)
  if (descriptor.sha256 !== image.sha256) {
    throw new Error('El hash devuelto no coincide con la imagen procesada; se descartó la respuesta.')
  }
  if (descriptor.size !== image.blob.size) {
    throw new Error('El tamaño devuelto no coincide con la imagen procesada; se descartó la respuesta.')
  }
  if (descriptor.mime && descriptor.mime !== image.mime) {
    throw new Error('El tipo devuelto no coincide con la imagen procesada; se descartó la respuesta.')
  }
  return { ...image, url: descriptor.url, size: descriptor.size }
}

export async function uploadImageWithFallback(
  image: ProcessedImage,
  servers: MediaServer[],
  session: AuthSession,
  signal: AbortSignal,
  onProgress?: (progress: UploadProgress) => void,
): Promise<UploadedImage> {
  if (servers.length === 0) {
    throw new Error('Agrega un servidor de imágenes en Ajustes antes de subir.')
  }
  const failures: string[] = []
  for (const configuredServer of servers) {
    if (signal.aborted) throw new DOMException('Carga cancelada.', 'AbortError')
    try {
      const server: MediaServer = {
        ...configuredServer,
        url: normalizeMediaServerUrl(
          configuredServer.url,
          configuredServer.protocol,
        ),
      }
      return await uploadToServer(image, server, session, signal, onProgress)
    } catch (reason) {
      if (signal.aborted || reason instanceof DOMException && reason.name === 'AbortError') {
        throw reason
      }
      let hostname = 'servidor configurado'
      try {
        hostname = new URL(configuredServer.url).hostname
      } catch {
        hostname = 'servidor configurado'
      }
      failures.push(`${hostname}: ${reason instanceof Error ? reason.message : 'error de subida'}`)
    }
  }
  throw new Error(`Fallaron todos los servidores configurados. ${failures.join(' ')}`)
}
