# Informe de seguridad de Cuak

**Fecha:** 2026-12-22  
**Evidencia usada:** revisión de seguridad de solo lectura, revisión de configuración, ejecución de pruebas y compilación local. No se usaron claves ni datos sensibles.

## 1. Resumen ejecutivo y veredicto

**Veredicto: no declarar todavía Cuak lista para producción desde el punto de vista de seguridad.** La aplicación se compila y las dependencias de producción no tienen avisos de `npm audit`, pero el sitio publicado no entrega protecciones contra framing ni HSTS, hay avisos de severidad alta en dependencias de desarrollo y quedan controles centrales sin evidencia suficiente para afirmar que están verificados.

La revisión de seguridad reportó un hallazgo de severidad media en las cabeceras HTTP del sitio. La auditoría completa de dependencias encontró **10 altas y 23 moderadas**, todas en el árbol de desarrollo según `npm audit --omit=dev` (cero vulnerabilidades en dependencias de producción). No se actualizó ese árbol porque las remediaciones sugeridas por npm requieren cambios forzados/de versión mayor y necesitan validación de compatibilidad.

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
| SEC-02 | Alta | `package.json:32`; `package-lock.json:5344`, `6302`, `10594` | `npm audit` reporta 10 vulnerabilidades altas en dependencias transitivas de desarrollo. Entre los avisos están denegación de servicio en `basic-ftp`, escritura arbitraria a través de symlinks en `extract-zip` y agotamiento de memoria en `zod`, dentro del árbol que incluye Lighthouse/Puppeteer. | Afectan herramientas de desarrollo/CI si procesan entradas hostiles; no están en el árbol de producción según `npm audit --omit=dev`. | Ejecutar `npm audit`; inspeccionar las rutas transitivas de Lighthouse/Puppeteer en el lockfile. | Actualizar Lighthouse y dependencias transitivas a versiones compatibles; volver a ejecutar tests, build y auditoría completa. No aplicar `npm audit fix --force` sin revisar el cambio mayor. | Abierto; no aplicado por requerir cambios mayores y compatibilidad. | Test de dependencias: `npm audit` y `npm audit --omit=dev`. |
| SEC-03 | Media | `package.json:37`; `package-lock.json:2857`, `6669` | `npm audit` reporta 23 vulnerabilidades moderadas en el árbol de desarrollo, entre ellas OpenTelemetry, `glob` y `minimatch`, transitivas de Lighthouse y `vite-plugin-pwa`. | Riesgo principalmente para las herramientas de build/CI y sus datos de entrada; el comando de producción no reportó vulnerabilidades. | Ejecutar `npm audit`; comparar con `npm audit --omit=dev`. | Revisar las versiones compatibles del plugin PWA y de Lighthouse; mantener ambas auditorías en CI. | Abierto; no aplicado. | Test de dependencias. |
| SEC-04 | Media | `.github/workflows/deploy.yml:27-50` | Las acciones de GitHub se fijan a etiquetas (`@v4`, `@v5`), no a SHA de commit inmutables. | Una etiqueta mutable o una cuenta/acción comprometida puede cambiar el código ejecutado en el workflow. | Inspeccionar las referencias `uses:` del workflow. | Fijar cada acción a su SHA completo verificado y automatizar actualizaciones revisadas (por ejemplo, Dependabot). | Abierto. | Código revisado. |
| SEC-05 | Informativa | `package.json:18-38` | `npm outdated` mostró actualizaciones dentro de rango para varias dependencias, entre ellas `@tanstack/react-query` (5.108.7 → 5.108.9), `react-router-dom` (7.18.7 → 7.18.8), `react-virtuoso` (4.18.25 → 4.18.27) y Zustand (5.1.0 → 5.1.1). También hay versiones nuevas mayores fuera de los rangos actuales. | Mantener versiones antiguas puede retrasar correcciones y compatibilidad; no implica por sí solo una vulnerabilidad. | Ejecutar `npm outdated`. El comando termina con código distinto de cero cuando encuentra paquetes desactualizados. | Actualizar en cambios separados con pruebas; evaluar por separado las versiones mayores. | Pendiente. | Test/comando de dependencias. |

## 3. Correcciones aplicadas

- La compilación de producción elimina llamadas a `console.*` de los chunks de la app. Se comprobó que los bundles no contienen `console.log` ni `console.debug`; los logs de desarrollo propios están dentro de `import.meta.env.DEV`. Queda un `console.warn` interno de Workbox para avisar de recursos precacheados sin revisión.
- SEC-01: se añadió el aviso accesible de framing antes del montaje de React; `src/lib/security/frameProtection.test.ts` verifica aviso, destino del enlace y que no se monta la app. Esto no sustituye las cabeceras HTTP.
- Se ejecutaron `npm run build` y `npx vite build` con `VITE_MODERATION_LEGAL_CONTACT=contacto@cuak.lat`; ambos finalizaron correctamente. Los builds fallan con un contacto compuesto solo por espacios o con el contacto antiguo.
- `npm audit --omit=dev` finalizó con cero vulnerabilidades. No se consideró seguro ejecutar la remediación forzada del árbol de desarrollo: npm propone cambios mayores y el proyecto requiere comprobar su compatibilidad.
- No se modificaron las cabeceras de seguridad ni se fijaron acciones a SHA: el primer cambio requiere una decisión de hosting, y el segundo requiere verificar cada SHA de forma independiente.

## 4. Lo que no se pudo verificar y cómo probarlo a mano

La revisión disponible no aporta evidencia suficiente para marcar como seguros los controles siguientes. No se afirma que estén ausentes; se requiere una revisión con evidencia específica.

| Área | Estado y evidencia disponible |
|---|---|
| Bóveda | En `src/lib/auth/vault.ts:2`, `43-66` y `69-94` se observa PBKDF2-SHA-256 (600 000 iteraciones), AES-GCM de 256 bits, `extractable: false` para la clave derivada y generación aleatoria de sal de 16 bytes e IV de 12 bytes. No se verificó la unicidad estadística de los valores ni todo el ciclo de secretos en almacenamiento, logs, cachés, bloqueo por inactividad, cierre de sesión, NIP-07 y NIP-46. Probar con dos cifrados independientes, inspeccionar los stores y almacenamiento del navegador, y probar cierre/bloqueo con claves locales y firmante remoto. |
| XSS e inyección | No verificados de extremo a extremo: sanitización de contenido, perfiles, URLs HTTPS, imeta, enlaces, menciones, hashtags y caracteres bidi. Repetir la revisión de sinks y entradas con pruebas de contenido hostil y verificar la salida en DOM. |
| Eventos Nostr | No se pudo confirmar `verifyEvent` para todos los eventos recibidos y anidados, incluidos reposts/citas y los kinds 0, 3, 5, 10000, 10002, 10015, 1984; tampoco la política para eventos reemplazables y timestamps futuros. Probar eventos inválidos, anidados, duplicados, futuros y reemplazables con relays de laboratorio. |
| Privacidad y medios | La política describe IP visible para relays/servidores de medios, solicitudes NIP-05, búsqueda y descarga del APK (`src/pages/Privacy.tsx:23-53`). `index.html:8` configura `referrer=no-referrer`. No se verificaron capturas de red para NIP-11/NIP-50, EXIF, GIF, todos los servidores de medios, telemetría ni dependencias externas en todos los flujos. Probar con DevTools/proxy de inspección y archivos con metadatos conocidos. |
| CSP, service worker y TWA | **Verificado en build local:** `dist/manifest.webmanifest` tiene scope/start URL `/` y tema oscuro; `dist/.well-known/assetlinks.json` coincide con el archivo fuente; el service worker no precachea `assetlinks.json` y contiene una denylist para `/.well-known/`. La mitigación local de framing se prueba en Vitest; `frame-ancestors` en meta no funciona y siguen pendientes cabeceras de respuesta. No se verificaron instalación real de TWA/APK, asociación Android publicada, headers del servidor ni comportamiento real offline en dispositivos. |
| Workflow, dominio y claves | El workflow declara `contents: read` y permisos de job `pages: write` e `id-token: write`; las acciones no están fijadas a SHA (SEC-04). `.gitignore:9-11` excluye `*.keystore`, `*.jks` y `signing-key-info.txt`; `CNAME` contiene `cuak.lat`. No se verificaron permisos/secrets en la configuración privada de GitHub, DNS, certificados, ni otros formatos de llaves locales. |
| Red y robustez | No verificados: comportamiento frente a relays lentos/maliciosos, eventos enormes, SSRF por NIP-65 (IPv4/IPv6/redirecciones), límites/fugas de suscripciones, carreras, rate limits y rechazos no capturados. Probar con relays controlados, filtros malformados y cargas grandes con medición de memoria y tiempo. |
| Moderación | No verificados: bypass de filtros, exenciones, lista cifrada kind 10000 ni protecciones contra sobrescritura de kind 3/10000. Probar combinaciones de listas, cambios concurrentes y eventos firmados desde otra sesión. |
| Calidad, accesibilidad y memoria | `npm run typecheck` pasó; `npm test` pasó con **56 archivos y 162 tests**. No se generó informe de cobertura. `npx vite build` reportó un chunk principal de **458.04 kB (140.82 kB gzip)** y un chunk Nostr de **106.61 kB (29.34 kB gzip)**. No se hizo auditoría WCAG ni perfil de fugas de memoria. |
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
2. Revisar una actualización compatible de Lighthouse/Puppeteer y `vite-plugin-pwa`; lograr que `npm audit` completo no reporte vulnerabilidades altas sin aplicar cambios forzados a ciegas.
3. Fijar las acciones de GitHub a SHA completos verificados y comprobar el workflow de despliegue.
4. Completar pruebas manuales en dispositivos Android/iOS, con relays reales y firmante NIP-46, y verificar la instalación del APK.
5. Solicitar revisión independiente de una persona con experiencia en seguridad de aplicaciones cliente, especialmente llaves, CSP, service worker y cadena de build.
