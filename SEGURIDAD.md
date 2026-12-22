# Informe de seguridad de Cuak

**Fecha:** 2026-12-22  
**Evidencia usada:** revisión de seguridad de solo lectura, revisión de configuración, ejecución de pruebas y compilación local. No se usaron claves ni datos sensibles.

## 1. Resumen ejecutivo y veredicto

**Veredicto: no declarar todavía Cuak lista para producción desde el punto de vista de seguridad.** El último build pasa y la auditoría completa actual no reporta vulnerabilidades, pero el sitio publicado no entrega protecciones contra framing ni HSTS y quedan controles centrales sin evidencia suficiente para afirmar que están verificados.

La revisión de seguridad reportó un hallazgo de severidad media en las cabeceras HTTP del sitio. Antes de la mitigación, `npm audit` reportaba 10 altas y 23 moderadas, todas en dependencias de desarrollo; tras actualizar Lighthouse y su árbol de Puppeteer y aplicar un override compatible con el build para `glob`, la auditoría completa actual (`npm audit`) y la de producción (`npm audit --omit=dev`) reportan cero vulnerabilidades. El workflow falla ante avisos de producción y registra la auditoría completa como informativa. Las acciones del workflow están fijadas a SHA verificados y Dependabot revisa actualizaciones semanalmente.

| Nivel de evidencia | Interpretación |
|---|---|
| Código revisado | Comprobación estática del código o configuración citados. |
| Test | Resultado de un test o comando automatizado indicado. |
| Prueba manual | Comprobación local o contra el sitio indicado; no implica una prueba en dispositivos reales. |
| No verificado | No hay evidencia suficiente para afirmar que el control se cumple. |

## 2. Hallazgos

| ID | Severidad | Archivo y línea | Descripción | Riesgo | Cómo reproducirlo | Corrección propuesta | Estado | Nivel de evidencia |
|---|---|---|---|---|---|---|---|---|
| SEC-01 | Media | `index.html:10-11`; `src/lib/security/frameProtection.ts:4-36` | La CSP está definida como meta y no declara `frame-ancestors`; `frame-ancestors` no se aplica desde una meta. La respuesta publicada tampoco incluye `X-Frame-Options`, CSP de respuesta con `frame-ancestors` ni HSTS. | Un sitio externo podría enmarcar Cuak y superponer controles; sin HSTS, el navegador no recibe una política de transporte estricta desde el servidor. | La revisión de seguridad reportó `curl -I -L https://cuak.lat/` sin esas cabeceras. El test `frameProtection.test.ts` comprueba que una ventana enmarcada solo recibe el aviso y no monta la app. | Se añadió detección local antes del montaje de React. La mitigación completa requiere cabeceras de respuesta (por ejemplo, configuradas en un proxy/CDN compatible); GitHub Pages no permite definirlas desde este repositorio. | Mitigado parcialmente; cabeceras pendientes de decisión de hosting. | Código revisado y test automatizado; cabeceras verificadas manualmente por la revisión de seguridad. |
| SEC-02 | Alta | `package.json:32`; `package-lock.json` (rutas Lighthouse/Puppeteer) | Antes de la mitigación, `npm audit` reportaba 10 vulnerabilidades altas en dependencias transitivas de desarrollo, incluidas `basic-ftp`, `extract-zip` y `zod`, dentro del árbol Lighthouse/Puppeteer. | Afectaban herramientas de desarrollo/CI si procesaban entradas hostiles; no estaban en el árbol de producción. | Ejecutar `npm audit`; verificar las versiones con `npm ls lighthouse puppeteer-core @puppeteer/browsers chromium-bidi basic-ftp extract-zip zod`. | Se actualizó Lighthouse a 13.9.1; el árbol resultante usa Puppeteer Core 26.3.0, browsers 3.3.3 y zod 4.6.7. | Corregido; `npm audit` actual reporta cero vulnerabilidades. | Tests y build pasaron; `npm audit` y `npm audit --omit=dev` reportaron cero. |
| SEC-03 | Media | `package.json:37`; `package-lock.json` (rutas `vite-plugin-pwa`/Workbox) | Antes de la mitigación, `npm audit` reportaba 23 vulnerabilidades moderadas en el árbol de desarrollo, incluidas `glob` y `minimatch` transitivas de Workbox. | Riesgo principalmente para herramientas de build/CI y sus datos de entrada; no estaban en el árbol de producción. | Ejecutar `npm audit`; verificar las versiones con `npm ls glob minimatch`. | Se fijó un override de `glob` a la versión 15.0.9, que usa `minimatch` 11.0.21; se validó el build PWA. | Corregido; `npm audit` actual reporta cero vulnerabilidades. | Tests, build y auditorías automatizadas. |
| SEC-04 | Media | `.github/workflows/deploy.yml:27-50`; `.github/dependabot.yml:1-9` | Se eliminaron referencias de acciones a etiquetas mutables; checkout, setup-node, configure-pages, upload-pages-artifact y deploy-pages usan SHAs completos. Dependabot está configurado para revisar GitHub Actions y npm semanalmente. | Una etiqueta mutable o una cuenta/acción comprometida podría cambiar el código ejecutado en el workflow; fijar SHA mitiga cambios inadvertidos de tag, pero no garantiza que el código sea benigno. | Inspeccionar cada referencia `uses:` y compararla con el commit oficial consultado; revisar `.github/dependabot.yml`. | Mantener revisiones humanas de las actualizaciones y verificar el diff de cada bump. | Corregido; SHAs resueltos mediante GitHub para los tags v4/v5/v3/v4. El workflow todavía requiere una ejecución en GitHub para validar el despliegue. | Código revisado y consulta de commits oficiales. |
| SEC-05 | Informativa | `package.json:18-38` | `npm outdated` mostró actualizaciones dentro de rango para varias dependencias, entre ellas `@tanstack/react-query` (5.108.7 → 5.108.9), `react-router-dom` (7.18.7 → 7.18.8), `react-virtuoso` (4.18.25 → 4.18.27) y Zustand (5.1.0 → 5.1.1). También hay versiones nuevas mayores fuera de los rangos actuales. | Mantener versiones antiguas puede retrasar correcciones y compatibilidad; no implica por sí solo una vulnerabilidad. | Ejecutar `npm outdated`. El comando termina con código distinto de cero cuando encuentra paquetes desactualizados. | Actualizar en cambios separados con pruebas; evaluar por separado las versiones mayores. | Pendiente. | Test/comando de dependencias. |

## 3. Correcciones aplicadas

- La configuración de compilación elimina llamadas a `console.*` de los chunks de producción. En el código fuente hay dos `console.warn` en `src/hooks/useProfiles.ts` que no están dentro de `import.meta.env.DEV`; no se clasifican aquí como registros exclusivos de desarrollo. En el último build no se encontraron llamadas `console.*` en `dist/assets`; Workbox conserva su propio `console.warn` en `dist/workbox-9c191d2f.js`. Evidencia limitada a ese build.
- SEC-01: se añadió el aviso accesible de framing antes del montaje de React; `src/lib/security/frameProtection.test.ts` verifica aviso, destino del enlace y que no se monta la app. Esto no sustituye las cabeceras HTTP.
- Se ejecutaron `npm run build` y `npx vite build` con `VITE_MODERATION_LEGAL_CONTACT=contacto@cuak.lat`; ambos finalizaron correctamente. Los builds fallan con un contacto compuesto solo por espacios o con el contacto antiguo.
- Se actualizaron Lighthouse a `13.9.1` y el árbol de Puppeteer; `package.json` fija `glob` en `^15.0.9` para resolver los avisos transitivos de Workbox. La actualización mayor de Lighthouse se aplicó tras autorización del usuario.
- Tras los cambios, `npm audit` y `npm audit --omit=dev` finalizaron con cero vulnerabilidades. `npm run typecheck`, `npm test` (57 archivos, 164 tests), `npx lighthouse --version` y `npm run build` pasaron con `VITE_MODERATION_LEGAL_CONTACT=contacto@cuak.lat`. El build requiere Node `>=22.19` para Lighthouse; el workflow fija Node `22.19.0`.
- Se fijaron las cinco acciones usadas en `.github/workflows/deploy.yml` a SHA completos consultados para sus tags oficiales, y se añadió Dependabot semanal para npm y GitHub Actions. No se modificaron cabeceras de respuesta: requieren configuración del hosting/CDN.

## 4. Lo que no se pudo verificar y cómo probarlo a mano

La revisión disponible no aporta evidencia suficiente para marcar como seguros los controles siguientes. No se afirma que estén ausentes; se requiere una revisión con evidencia específica.

| Área | Estado y evidencia disponible |
|---|---|
| Bóveda | En `src/lib/auth/vault.ts:2`, `43-66` y `69-94` se observa PBKDF2-SHA-256 (600 000 iteraciones), AES-GCM de 256 bits, `extractable: false` para la clave derivada y generación aleatoria de sal de 16 bytes e IV de 12 bytes. No se verificó la unicidad estadística de los valores ni todo el ciclo de secretos en almacenamiento, logs, cachés, bloqueo por inactividad, cierre de sesión, NIP-07 y NIP-46. Probar con dos cifrados independientes, inspeccionar los stores y almacenamiento del navegador, y probar cierre/bloqueo con claves locales y firmante remoto. |
| XSS e inyección | No verificados de extremo a extremo: sanitización de contenido, perfiles, URLs HTTPS, imeta, enlaces, menciones, hashtags y caracteres bidi. Repetir la revisión de sinks y entradas con pruebas de contenido hostil y verificar la salida en DOM. |
| Eventos Nostr | No se pudo confirmar `verifyEvent` para todos los eventos recibidos y anidados, incluidos reposts/citas y los kinds 0, 3, 5, 10000, 10002, 10015, 1984; tampoco la política para eventos reemplazables y timestamps futuros. Probar eventos inválidos, anidados, duplicados, futuros y reemplazables con relays de laboratorio. |
| Privacidad y medios | La política describe IP visible para relays/servidores de medios, solicitudes NIP-05, búsqueda y descarga del APK (`src/pages/Privacy.tsx:23-53`). `index.html:8` configura `referrer=no-referrer`. No se verificaron capturas de red para NIP-11/NIP-50, EXIF, GIF, todos los servidores de medios, telemetría ni dependencias externas en todos los flujos. Probar con DevTools/proxy de inspección y archivos con metadatos conocidos. |
| CSP, service worker y TWA | **Verificado en build local:** `dist/manifest.webmanifest` tiene scope/start URL `/` y tema oscuro; `dist/.well-known/assetlinks.json` coincide con el archivo fuente; el service worker no precachea `assetlinks.json` y contiene una denylist para `/.well-known/`. La mitigación local de framing se prueba en Vitest; `frame-ancestors` en meta no funciona y siguen pendientes cabeceras de respuesta. No se verificaron instalación real de TWA/APK, asociación Android publicada, headers del servidor ni comportamiento real offline en dispositivos. |
| Workflow, dominio y claves | El workflow declara `contents: read` y permisos de job `pages: write` e `id-token: write`; las cinco acciones se fijaron a SHA completos y se configuró Dependabot semanal (SEC-04). `.gitignore:9-11` excluye `*.keystore`, `*.jks` y `signing-key-info.txt`; `CNAME` contiene `cuak.lat`. No se verificaron permisos/secrets en la configuración privada de GitHub, DNS, certificados, ni otros formatos de llaves locales. |
| Red y robustez | No verificados: comportamiento frente a relays lentos/maliciosos, eventos enormes, SSRF por NIP-65 (IPv4/IPv6/redirecciones), límites/fugas de suscripciones, carreras, rate limits y rechazos no capturados. Probar con relays controlados, filtros malformados y cargas grandes con medición de memoria y tiempo. |
| Moderación | No verificados: bypass de filtros, exenciones, lista cifrada kind 10000 ni protecciones contra sobrescritura de kind 3/10000. Probar combinaciones de listas, cambios concurrentes y eventos firmados desde otra sesión. |
| Calidad, accesibilidad y memoria | `npm run typecheck` pasó; `npm test` pasó con **57 archivos y 164 tests**. No se generó informe de cobertura. `npm run build` reportó un chunk principal de **458.66 kB (141.06 kB gzip)** y un chunk Nostr de **106.61 kB (29.34 kB gzip)**. No se hizo auditoría WCAG ni perfil de fugas de memoria. |
| Bundle | Búsqueda en `dist`: sin `console.log`, `console.debug`, `127.0.0.1`, `TODO` o `FIXME`. Aparecen dos URLs `http://localhost` dentro del parser de URL de React Router como base de parsing; no son relays ni destinos de red configurados. No se verificó manualmente el APK instalado. |

Para validar en un despliegue: ejecutar `curl -I -L https://cuak.lat/` y comprobar CSP de respuesta, `X-Frame-Options` y HSTS; abrir `https://cuak.lat/.well-known/assetlinks.json` desde un navegador sin service worker previo; instalar el APK publicado y verificar el vínculo Android; repetir navegación, login, publicación, restauración de bóveda y modo offline en Android y, si aplica, iOS.

## 5. Riesgos aceptados y límites del diseño

- La dirección IP es visible para relays Nostr y servidores de medios/terceros contactados.
- Las publicaciones son públicas y pueden ser permanentes o casi imposibles de borrar.
- No hay notificaciones push garantizadas cuando la app está cerrada.
- Los relays públicos pueden ser inestables o desaparecer.
- La publicación depende de GitHub Pages y de la configuración externa del dominio.

## 6. Próximos pasos priorizados

1. Resolver las cabeceras HTTP de SEC-01 mediante hosting/CDN/proxy que permita fijarlas y volver a medir con `curl`; el aviso local no es una política anti-framing equivalente.
2. Mantener `npm audit` y `npm audit --omit=dev` en CI; SEC-02 y SEC-03 quedaron corregidos en la actualización revisada.
3. Ejecutar el workflow en GitHub tras revisar los permisos del repositorio y las actualizaciones propuestas por Dependabot.
4. Completar pruebas manuales en dispositivos Android/iOS, con relays reales y firmante NIP-46, y verificar la instalación del APK.
5. Solicitar revisión independiente de una persona con experiencia en seguridad de aplicaciones cliente, especialmente llaves, CSP, service worker y cadena de build.
