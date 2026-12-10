import type { MediaServerProtocol } from './types'

export function normalizeMediaServerUrl(
  value: string,
  protocol: MediaServerProtocol,
): string {
  if (protocol !== 'blossom' && protocol !== 'nostrbuild') {
    throw new Error('Selecciona un protocolo de subida válido.')
  }
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('Escribe una URL de servidor válida.')
  }
  if (
    url.protocol !== 'https:' ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('El servidor de imágenes debe usar HTTPS y no incluir credenciales ni parámetros.')
  }
  if (protocol === 'blossom' && url.pathname !== '/' && url.pathname !== '') {
    throw new Error('Los servidores Blossom se configuran con su dominio raíz.')
  }
  if (
    protocol === 'blossom' &&
    (url.hostname.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(url.hostname))
  ) {
    throw new Error('El tag de autorización Blossom requiere un nombre de dominio, no una IP literal.')
  }
  return protocol === 'blossom' ? url.origin : url.href.replace(/\/$/, '')
}
