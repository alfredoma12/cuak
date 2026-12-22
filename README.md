# Cuak

Cuak es una aplicación social en español para compartir publicaciones, seguir
personas y conversar. Puedes explorar sin cuenta o crear una Cuenta de Cuak.

## Antes de usarla

- Lo que publicas puede ser visto por otras personas.
- Guarda tu clave secreta en un lugar seguro: si la pierdes, no hay forma de
  recuperar tu cuenta.
- Las imágenes que compartes pueden quedar disponibles públicamente.
- Puedes personalizar lo que ves desde Ajustes y consultar las páginas de
  [Reglas](./src/pages/Rules.tsx) y [Privacidad](./src/pages/Privacy.tsx).

## Comentarios

Usa «Contacto y comentarios» dentro de la aplicación para abrir un correo nuevo.
La aplicación no adjunta ni envía información personal automáticamente. Para
cambiar la dirección, configura `VITE_FEEDBACK_EMAIL` o
`VITE_MODERATION_LEGAL_CONTACT`. El contacto predeterminado está definido en
[`src/config/contact.ts`](./src/config/contact.ts).

**Latinoamérica** es el feed inicial y reúne notas que incluyen hashtags de
país. **Mundo** muestra notas de todo el mundo, en cualquier idioma y sin
filtro de país; **Siguiendo** reúne publicaciones de las cuentas que sigues.
Si eliges un país en Ajustes, también aparece la pestaña **Mi país**.

## Ejecutar en tu equipo

Necesitas Node.js 20.19 o posterior y npm:

```bash
npm ci
npm run dev
```

Para comprobar y generar una versión de producción:

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

## Publicar en GitHub Pages

1. En la configuración del repositorio, abre **Pages** y selecciona
   **GitHub Actions**.
2. Opcionalmente configura `VITE_MODERATION_LEGAL_CONTACT` o
   `VITE_FEEDBACK_EMAIL` para cambiar el correo de contacto. La compilación se
   detiene si el contacto configurado está vacío o no es válido.
3. En **Settings > Pages > Custom domain**, configura `cuak.lat` y guarda.
   El archivo `public/CNAME` se incluye en cada despliegue. Configura los
   registros DNS del dominio para GitHub Pages según las instrucciones de GitHub.
4. El flujo de publicación se ejecuta al actualizar la rama `main`; Vite compila
   la aplicación con ruta base `/`, adecuada para el dominio personalizado.

La aplicación puede instalarse en dispositivos compatibles. Sin conexión se
muestra una página de respaldo; las publicaciones y otros datos en vivo requieren
conexión.

## Preparar migración de cabeceras a Cloudflare Pages

`public/_headers` contiene cabeceras para un hosting compatible, como Cloudflare
Pages. GitHub Pages ignora este archivo: el despliegue actual sigue en GitHub
Pages y no recibe estas cabeceras. No se cambia DNS ni se publica en otro
proveedor como parte de esta preparación.

1. En Cloudflare, crea un proyecto **Workers & Pages > Pages** conectado al
   repositorio `alfredoma12/cuak` y selecciona la rama `main`.
2. Configura el comando de build como `npm run build`, el directorio de salida
   como `dist` y `NODE_VERSION` como `22.19.0`.
3. En las variables de entorno de producción añade, si corresponden,
   `VITE_MODERATION_LEGAL_CONTACT`, `VITE_FEEDBACK_EMAIL` y
   `VITE_REPOSITORY_HISTORY_URL`. Los valores `VITE_*` se incorporan al cliente:
   no pongas secretos en ellos. Revisa el despliegue preliminar en el dominio
   `*.pages.dev` antes de cambiar el tráfico.
4. En **Custom domains**, añade `cuak.lat` y sigue las instrucciones de Cloudflare
   para preparar el dominio. Cambia los registros DNS solo durante una ventana
   de migración aprobada. No cambies el dominio, `start_url` ni `scope` del
   manifest de la TWA.
5. Después del cambio, valida las respuestas con
   `curl -I https://cuak.lat/`,
   `curl -I https://cuak.lat/.well-known/assetlinks.json` y
   `curl -I https://cuak.lat/sw.js`. Comprueba en la primera respuesta CSP,
   HSTS, `X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy`;
   confirma el tipo JSON de `assetlinks.json` y `Cache-Control: no-cache` del
   service worker. Ejecuta también un análisis de `https://cuak.lat/` en
   [securityheaders.com](https://securityheaders.com/).

**Vuelta atrás:** antes del corte, guarda los valores actuales de los registros
DNS y mantén GitHub Pages y su flujo de despliegue activos. Si la validación falla,
restaura los registros DNS previos para volver a GitHub Pages. No elimines el
proyecto nuevo hasta confirmar que el dominio vuelve a responder correctamente.

## Publicar una nueva versión del APK

1. Genera el paquete Android de Cuak como TWA con PWABuilder.
2. Firma cada versión con la misma clave de firma. Sin esa clave no podrás
   actualizar una instalación existente.
3. Calcula el SHA-256 del APK con `certutil -hashfile archivo.apk SHA256` en
   Windows o `shasum -a 256 archivo.apk` en Mac/Linux.
4. Crea una publicación en GitHub Releases y sube únicamente el archivo `.apk`.
5. Actualiza `APK_URL`, `APK_SHA256` y `APK_VERSION` en
   [`src/config/android.ts`](./src/config/android.ts).

**La clave de firma nunca debe añadirse al repositorio ni a una publicación.**
Los archivos de claves y `signing-key-info.txt` están excluidos por `.gitignore`.
