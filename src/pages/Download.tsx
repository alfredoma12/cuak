import { useState } from 'react'
import {
  APK_SHA256,
  APK_URL,
  APK_VERSION,
  normalizeHttpsApkUrl,
} from '../config/android'
import { useTwaMode } from '../hooks/useTwaMode'
import { getCurrentDevicePlatform, IOS_PWA_INSTRUCTIONS } from '../lib/platform/downloadAccess'

export function DownloadPage() {
  const [copyMessage, setCopyMessage] = useState('')
  const isTwa = useTwaMode()
  const platform = getCurrentDevicePlatform()
  const hasConfiguredUrl = APK_URL.trim().length > 0
  const downloadUrl = hasConfiguredUrl ? normalizeHttpsApkUrl(APK_URL) : null

  async function copyHash() {
    try {
      await navigator.clipboard.writeText(APK_SHA256)
      setCopyMessage('Hash copiado.')
    } catch {
      setCopyMessage('No se pudo copiar. Selecciona el hash y cópialo manualmente.')
    }
  }

  if (isTwa) return null

  if (platform === 'ios') {
    return (
      <article aria-labelledby="download-title" className="rules-page android-download-page">
        <header className="rules-header">
          <h1 id="download-title">Instalar Cuak</h1>
          <p>{IOS_PWA_INSTRUCTIONS}</p>
        </header>
      </article>
    )
  }

  if (platform === 'other') {
    return (
      <article aria-labelledby="download-title" className="rules-page android-download-page">
        <header className="rules-header">
          <h1 id="download-title">Descargar Cuak</h1>
          <p>Abre esta página desde Android o un ordenador para continuar.</p>
        </header>
      </article>
    )
  }

  return (
    <article aria-labelledby="download-title" className="rules-page android-download-page">
      <header className="rules-header">
        <h1 id="download-title">Descargar Cuak</h1>
        <p>Información para instalar Cuak en tu dispositivo.</p>
      </header>

      <section className="android-download-section">
        <h2>Android</h2>
        {!hasConfiguredUrl ? (
          <p role="status">La descarga para Android no está configurada en este momento.</p>
        ) : !downloadUrl ? (
          <p role="alert">
            El enlace de descarga no es válido. Solo se permiten enlaces HTTPS.
          </p>
        ) : (
          <>
            <a
              className="button-primary android-download-button"
              href={downloadUrl}
              rel="noopener noreferrer"
            >
              Descargar para Android
            </a>
            <dl className="android-download-details">
              <div>
                <dt>Versión</dt>
                <dd>{APK_VERSION || 'Aún no publicada'}</dd>
              </div>
              <div>
                <dt>SHA-256</dt>
                <dd className="android-download-hash">{APK_SHA256 || 'Aún no publicado'}</dd>
              </div>
            </dl>
            {APK_SHA256 && (
              <button className="button-secondary" onClick={() => void copyHash()} type="button">
                Copiar hash
              </button>
            )}
            {copyMessage && <p role="status">{copyMessage}</p>}

            <section>
              <h3>Comprueba el archivo</h3>
              <p>Después de descargarlo, calcula el hash y compáralo con el que aparece arriba.</p>
              <p>Windows:</p>
              <code className="android-download-command">certutil -hashfile archivo.apk SHA256</code>
              <p>Mac o Linux:</p>
              <code className="android-download-command">shasum -a 256 archivo.apk</code>
            </section>
            <p>
              Android puede pedir permiso para instalar aplicaciones desconocidas.
              Permítelo para el navegador o el gestor de archivos desde el que abras
              el APK y, si quieres, desactívalo después.
            </p>
            <p>Play Protect puede mostrar una advertencia porque Cuak no está en la tienda.</p>
          </>
        )}

        <aside className="android-download-warning" role="note">
          <strong>Aviso de seguridad</strong>
          <p>
            Descarga Cuak solo desde cuak.lat o el repositorio oficial.
            Cualquier otra copia puede ser falsa.
          </p>
        </aside>
      </section>

    </article>
  )
}
