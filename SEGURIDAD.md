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
| SEC-01 | Media | `index.html:10-11`; `public/_headers:1-13`; `src/lib/security/frameProtection.ts:4-36` | La CSP meta no declara `frame-ancestors`, y este directive no se aplica desde una meta. GitHub Pages ignora `public/_headers`, así que la respuesta del hosting actual sigue sin `X-Frame-Options`, CSP de respuesta con `frame-ancestors` ni HSTS. | Un sitio externo podría enmarcar Cuak y superponer controles; sin HSTS, el navegador no recibe una política de transporte estricta desde el servidor. | La revisión de seguridad reportó `curl -I -L https://cuak.lat/` sin esas cabeceras. El test `frameProtection.test.ts` comprueba el guard local; `securityHeaders.test.ts` compara la CSP preparada con la meta. | Se conserva el guard local y se preparó `public/_headers` para Cloudflare Pages u otro hosting compatible. La migración y el cambio DNS quedan pendientes de decisión. | Mitigado, pendiente de decisión de hosting; `_headers` aún no está activo en GitHub Pages. | Código revisado, tests automatizados; cabeceras del sitio actual verificadas manualmente en la revisión anterior. |
| SEC-02 | Alta | `package.json:32`; `package-lock.json` (rutas Lighthouse/Puppeteer) | Antes de la mitigación, `npm audit` reportaba 10 vulnerabilidades altas en dependencias transitivas de desarrollo, incluidas `basic-ftp`, `extract-zip` y `zod`, dentro del árbol Lighthouse/Puppeteer. | Afectaban herramientas de desarrollo/CI si procesaban entradas hostiles; no estaban en el árbol de producción. | Ejecutar `npm audit`; verificar las versiones con `npm ls lighthouse puppeteer-core @puppeteer/browsers chromium-bidi basic-ftp extract-zip zod`. | Se actualizó Lighthouse a 13.9.1; el árbol resultante usa Puppeteer Core 26.3.0, browsers 3.3.3 y zod 4.6.7. | Corregido; `npm audit` actual reporta cero vulnerabilidades. | Tests y build pasaron; `npm audit` y `npm audit --omit=dev` reportaron cero. |
| SEC-03 | Media | `package.json:37`; `package-lock.json` (rutas `vite-plugin-pwa`/Workbox) | Antes de la mitigación, `npm audit` reportaba 23 vulnerabilidades moderadas en el árbol de desarrollo, incluidas `glob` y `minimatch` transitivas de Workbox. | Riesgo principalmente para herramientas de build/CI y sus datos de entrada; no estaban en el árbol de producción. | Ejecutar `npm audit`; verificar las versiones con `npm ls glob minimatch`. | Se fijó un override de `glob` a la versión 15.0.9, que usa `minimatch` 11.0.21; se validó el build PWA. | Corregido; `npm audit` actual reporta cero vulnerabilidades. | Tests, build y auditorías automatizadas. |
| SEC-04 | Media | `.github/workflows/deploy.yml:27-50`; `.github/dependabot.yml:1-9` | Se eliminaron referencias de acciones a etiquetas mutables; checkout, setup-node, configure-pages, upload-pages-artifact y deploy-pages usan SHAs completos. Dependabot está configurado para revisar GitHub Actions y npm semanalmente. | Una etiqueta mutable o una cuenta/acción comprometida podría cambiar el código ejecutado en el workflow; fijar SHA mitiga cambios inadvertidos de tag, pero no garantiza que el código sea benigno. | Inspeccionar cada referencia `uses:` y compararla con el commit oficial consultado; revisar `.github/dependabot.yml`. | Mantener revisiones humanas de las actualizaciones y verificar el diff de cada bump. | Corregido; SHAs resueltos mediante GitHub para los tags v4/v5/v3/v4. El workflow todavía requiere una ejecución en GitHub para validar el despliegue. | Código revisado y consulta de commits oficiales. |
| SEC-05 | Informativa | `package.json:18-38` | `npm outdated` mostró actualizaciones dentro de rango para varias dependencias, entre ellas `@tanstack/react-query` (5.108.7 → 5.108.9), `react-router-dom` (7.18.7 → 7.18.8), `react-virtuoso` (4.18.25 → 4.18.27) y Zustand (5.1.0 → 5.1.1). También hay versiones nuevas mayores fuera de los rangos actuales. | Mantener versiones antiguas puede retrasar correcciones y compatibilidad; no implica por sí solo una vulnerabilidad. | Ejecutar `npm outdated`. El comando termina con código distinto de cero cuando encuentra paquetes desactualizados. | Actualizar en cambios separados con pruebas; evaluar por separado las versiones mayores. | Pendiente. | Test/comando de dependencias. |

## 3. Correcciones aplicadas

- La configuración de compilación elimina llamadas a `console.*` de los chunks de producción. En el código fuente hay dos `console.warn` en `src/hooks/useProfiles.ts` que no están dentro de `import.meta.env.DEV`; no se clasifican aquí como registros exclusivos de desarrollo. En el último build no se encontraron llamadas `console.*` en `dist/assets`; Workbox conserva su propio `console.warn` en `dist/workbox-9c191d2f.js`. Evidencia limitada a ese build.
- SEC-01: se añadió el aviso accesible de framing antes del montaje de React; `src/lib/security/frameProtection.test.ts` verifica aviso, destino del enlace y que no se monta la app. Esto no sustituye las cabeceras HTTP.
- Se preparó `public/_headers` con la CSP de respuesta y las cabeceras requeridas para Cloudflare Pages. `src/config/securityHeaders.test.ts` compara las directivas con la CSP meta y verifica las capacidades de WebSocket, imágenes HTTPS, workers, service worker y TWA. GitHub Pages ignora `_headers`; no se cambió DNS ni se desplegó en otro proveedor.
- Se ejecutaron `npm run build` y `npx vite build` con `VITE_MODERATION_LEGAL_CONTACT=contacto@cuak.lat`; ambos finalizaron correctamente. Los builds fallan con un contacto compuesto solo por espacios o con el contacto antiguo.
- Se actualizaron Lighthouse a `13.9.1` y el árbol de Puppeteer; `package.json` fija `glob` en `^15.0.9` para resolver los avisos transitivos de Workbox. La actualización mayor de Lighthouse se aplicó tras autorización del usuario.
- Tras los cambios, `npm audit` y `npm audit --omit=dev` finalizaron con cero vulnerabilidades. `npm run typecheck`, `npm test` (58 archivos, 168 tests), `npx lighthouse --version` y `npm run build` pasaron con `VITE_MODERATION_LEGAL_CONTACT=contacto@cuak.lat`. El build requiere Node `>=22.19` para Lighthouse; el workflow fija Node `22.19.0`.
- Se fijaron las cinco acciones usadas en `.github/workflows/deploy.yml` a SHA completos consultados para sus tags oficiales, y se añadió Dependabot semanal para npm y GitHub Actions. No se modificó la respuesta del hosting actual: GitHub Pages ignora `public/_headers`, por lo que las cabeceras preparadas no estarán activas hasta una migración.

## 4. Lo que no se pudo verificar y cómo probarlo a mano

La revisión disponible no aporta evidencia suficiente para marcar como seguros los controles siguientes. No se afirma que estén ausentes; se requiere una revisión con evidencia específica.

| Área | Estado y evidencia disponible |
|---|---|
| Bóveda | En `src/lib/auth/vault.ts:2`, `43-66` y `69-94` se observa PBKDF2-SHA-256 (600 000 iteraciones), AES-GCM de 256 bits, `extractable: false` para la clave derivada y generación aleatoria de sal de 16 bytes e IV de 12 bytes. No se verificó la unicidad estadística de los valores ni todo el ciclo de secretos en almacenamiento, logs, cachés, bloqueo por inactividad, cierre de sesión, NIP-07 y NIP-46. Probar con dos cifrados independientes, inspeccionar los stores y almacenamiento del navegador, y probar cierre/bloqueo con claves locales y firmante remoto. |
| XSS e inyección | No verificados de extremo a extremo: sanitización de contenido, perfiles, URLs HTTPS, imeta, enlaces, menciones, hashtags y caracteres bidi. Repetir la revisión de sinks y entradas con pruebas de contenido hostil y verificar la salida en DOM. |
| Eventos Nostr | No se pudo confirmar `verifyEvent` para todos los eventos recibidos y anidados, incluidos reposts/citas y los kinds 0, 3, 5, 10000, 10002, 10015, 1984; tampoco la política para eventos reemplazables y timestamps futuros. Probar eventos inválidos, anidados, duplicados, futuros y reemplazables con relays de laboratorio. |
| Privacidad y medios | La política describe IP visible para relays/servidores de medios, solicitudes NIP-05, búsqueda y descarga del APK (`src/pages/Privacy.tsx:23-53`). `index.html:8` configura `referrer=no-referrer`. No se verificaron capturas de red para NIP-11/NIP-50, EXIF, GIF, todos los servidores de medios, telemetría ni dependencias externas en todos los flujos. Probar con DevTools/proxy de inspección y archivos con metadatos conocidos. |
| CSP, service worker y TWA | **Verificado en build local:** `dist/manifest.webmanifest` mantiene `scope` y `start_url` en `/` y tema oscuro; `dist/.well-known/assetlinks.json` coincide con el archivo fuente; el service worker no precachea `assetlinks.json` y su denylist excluye `/.well-known/`. `securityHeaders.test.ts` comprueba la CSP preparada y cabeceras de `assetlinks.json` y `sw.js`. GitHub Pages ignora `_headers`, por lo que las cabeceras nuevas no se han probado en una respuesta servida y siguen pendientes de migración. No se verificaron instalación real de TWA/APK, asociación Android publicada ni comportamiento offline en dispositivos. |
| Workflow, dominio y claves | El workflow declara `contents: read` y permisos de job `pages: write` e `id-token: write`; las cinco acciones se fijaron a SHA completos y se configuró Dependabot semanal (SEC-04). `.gitignore:9-11` excluye `*.keystore`, `*.jks` y `signing-key-info.txt`; `CNAME` contiene `cuak.lat`. No se verificaron permisos/secrets en la configuración privada de GitHub, DNS, certificados, ni otros formatos de llaves locales. |
| Red y robustez | No verificados: comportamiento frente a relays lentos/maliciosos, eventos enormes, SSRF por NIP-65 (IPv4/IPv6/redirecciones), límites/fugas de suscripciones, carreras, rate limits y rechazos no capturados. Probar con relays controlados, filtros malformados y cargas grandes con medición de memoria y tiempo. |
| Moderación | No verificados: bypass de filtros, exenciones, lista cifrada kind 10000 ni protecciones contra sobrescritura de kind 3/10000. Probar combinaciones de listas, cambios concurrentes y eventos firmados desde otra sesión. |
| Calidad, accesibilidad y memoria | `npm run typecheck` pasó; `npm test` pasó con **58 archivos y 168 tests**. No se generó informe de cobertura. `npm run build` reportó un chunk principal de **458.66 kB (141.06 kB gzip)** y un chunk Nostr de **106.61 kB (29.34 kB gzip)**. No se hizo auditoría WCAG ni perfil de fugas de memoria. |
| Bundle | Búsqueda en `dist`: sin `console.log`, `console.debug`, `127.0.0.1`, `TODO` o `FIXME`. Aparecen dos URLs `http://localhost` dentro del parser de URL de React Router como base de parsing; no son relays ni destinos de red configurados. No se verificó manualmente el APK instalado. |

### Preparación de migración a Cloudflare Pages

1. En Cloudflare Pages, crea un proyecto conectado a `alfredoma12/cuak`, con la rama `main`, comando `npm run build`, salida `dist` y variable de entorno `NODE_VERSION=22.19.0`.
2. Configura las variables `VITE_MODERATION_LEGAL_CONTACT`, `VITE_FEEDBACK_EMAIL` y `VITE_REPOSITORY_HISTORY_URL` según el entorno. Son datos incluidos en el cliente, no secretos.
3. Valida primero el despliegue preliminar `*.pages.dev`, incluyendo la TWA, `/.well-known/assetlinks.json` y `/sw.js`. Añade `cuak.lat` como dominio personalizado, pero cambia el DNS solo al aprobar la migración. No cambies el dominio, `start_url` ni `scope`.
4. Después del cambio, ejecuta `curl -I https://cuak.lat/`, `curl -I https://cuak.lat/.well-known/assetlinks.json` y `curl -I https://cuak.lat/sw.js`; confirma las cabeceras CSP, HSTS, tipo de contenido, referrer y permisos. Revisa también `https://cuak.lat/` con [securityheaders.com](https://securityheaders.com/).

**Vuelta atrás:** conserva activo el despliegue y workflow de GitHub Pages y anota los registros DNS actuales antes del corte. Si la validación falla, restaura esos registros para volver a GitHub Pages y confirma con `curl -I` que el dominio sirve el sitio anterior. No se cambió DNS ni se desplegó en otro proveedor durante esta preparación. La instalación real de TWA/APK y el vínculo Android aún requieren validación manual.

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
