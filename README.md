# Cuak

Interfaz web de una red social abierta, construida con React, TypeScript y Vite.
La conexión a Nostr y las funciones sociales se incorporan por fases.

## Requisitos

- Node.js 20.19+ o 22.12+
- npm

## Desarrollo

```bash
npm install
npm run dev
```

La aplicación se sirve en la URL que muestra Vite. Las rutas usan `HashRouter`
para ser compatibles con GitHub Pages.

## Validar y compilar

```bash
npm run typecheck
npm run build
npm run preview
```

## Funciones implementadas

- Interfaz responsive inspirada en X, modo claro/oscuro y navegación con `HashRouter`.
- Feed global de solo lectura con publicaciones recientes de los relays y metadatos de perfil.
- Crear una identidad Nostr en el navegador; la llave se cifra con PBKDF2 y AES-GCM
  mediante Web Crypto y solo se guarda el texto cifrado, su sal y su IV.
- Desbloqueo con contraseña, respaldo obligatorio y bloqueo de sesión tras 15 minutos
  de inactividad. La llave descifrada no se persiste.
- Acceso con extensión NIP-07 y firmantes NIP-46 (bunker y Nostr Connect).
- Importación de `nsec`, que también se cifra localmente antes de guardarse.
- Publicar notas, responder, repostear, citar, reaccionar y solicitar eliminaciones.
- Perfiles Nostr con pestañas de publicaciones, respuestas, media y me gusta.
- Seguir cuentas con listas de contactos NIP-02 y feed de cuentas seguidas.
- Lectura de relays NIP-65 y publicación confirmada de la lista propia.
- Adjuntar imágenes con validación por magic bytes, recodificación local, subida
  directa a servidores Blossom o nostr.build y metadatos NIP-92.
- Subir avatar y banner desde el editor del perfil; las imágenes conservan
  metadatos NIP-92 en el kind 0.

## Nostr

El feed global consulta eventos kind 1 a `wss://relay.damus.io`,
`wss://nos.lol` y `wss://relay.primal.net`.
Puedes editar la lista en Ajustes o cambiar los valores iniciales en
`src/config/relays.ts`.

La carga inicial solicita como máximo 30 notas. Cada página usa `limit: 30`,
verifica y deduplica los eventos recibidos, y excluye respuestas sin hacer
consultas adicionales para rellenar la página. El feed solicita otra página
cuando el usuario alcanza el final. Las notas nuevas llegan mediante una
suscripción, se limitan a un buffer de 100 y solo se incorporan al feed cuando
el usuario pulsa el aviso. La lista se virtualiza para reducir el trabajo de
renderizado.

En Ajustes puedes desactivar la carga automática de imágenes externas; en ese
modo las imágenes de publicaciones y perfiles requieren una acción del usuario.
Las acciones de publicación e interacción se firman con el método de sesión
activo y se envían a los relays de escritura configurados. Las operaciones que
referencian publicaciones ajenas pueden añadir hasta cinco relays públicos
anunciados por el autor con NIP-65.

La pestaña «Siguiendo» requiere sesión y usa la última lista NIP-02 disponible.
Antes de modificarla, Cuak consulta los relays de lectura y requiere EOSE de al menos
dos (umbral configurable). Si no alcanza el quórum, no publica y permite reintentar.
Una reducción superior al 30 % frente a la lista local guardada pide confirmación.
Las listas de seguidores son aproximadas porque dependen de los kind 3 que conozcan
los relays consultados.
Los perfiles se pueden abrir con hex, `npub`, `nprofile` o un NIP-05 verificado.

La verificación NIP-05 automática se puede desactivar en Ajustes; al hacerlo,
Cuak no consulta los dominios de esos perfiles.

Explorar calcula tendencias aproximadas en el cliente a partir de hasta 500
publicaciones de las últimas 24 horas; cada hashtag requiere tres autores
distintos y los resultados se cachean cinco minutos. Por defecto, el ajuste
«Idioma de las tendencias» usa una heurística local de palabras y caracteres
españoles, no un detector lingüístico preciso; también se puede elegir «Todos».
El contenido ilegible se excluye de las tendencias por defecto.
La búsqueda de texto usa relays NIP-50 detectados por NIP-11 y, si ninguno
anuncia soporte, la lista de respaldo editable en
`src/config/searchRelays.ts`. Los errores de NIP-11 se consideran desconocidos
y se cachean una hora; el término de búsqueda se envía a los relays indicados
en Explorar. Se aceptan identificadores NIP-19 públicos y NIP-05 para abrir
perfiles o notas.

Las notificaciones consultan menciones, respuestas, citas, likes, reposts y
eventos kind 3 que incluyan al usuario. Un kind 3 solo demuestra que el autor lo
incluyó en su lista de contactos en ese momento; no prueba que el seguimiento
sea nuevo. Likes y reposts se agrupan por publicación. Se puede filtrar la lista
entre todas las notificaciones y las de cuentas seguidas. La insignia de no leídas
es aproximada porque solo cuenta eventos dentro de las páginas cargadas y el
buffer en vivo.

El ajuste «Ocultar contenido ilegible» está activo por defecto. Detecta
heurísticamente ciertos payloads cifrados o texto base64, por lo que puede
ocultar contenido legítimo excepcional y puede no detectar todas las variantes.

## Moderación en el cliente

Cuak solo filtra lo que muestra esta interfaz; no borra eventos de Nostr. Las
reglas comunes y la lista pública de categorías están en
`src/config/moderation.ts`. El motor central se encuentra en
`src/lib/moderation/engine.ts`. No hay filtros por opiniones, ideología, humor
ni crítica política o al gobierno.

Las entradas confirmadas de la lista de Cuak se guardan en
`src/config/blocklist.json`. Para añadir una:

1. Confirma la entrada mediante el proceso legal o de revisión aplicable.
2. Añade solo `id` de evento o `pubkey`, `category`, `date` y una `reference`
   interna que no identifique públicamente a una persona.
3. No copies el contenido de la publicación ni datos personales a la lista.
4. Añade o actualiza una prueba para la regla y ejecuta `npm test` y
   `npm run typecheck`.

Los silencios, bloqueos y términos personales se guardan localmente. Se pueden
publicar como kind 10000 (NIP-51): por defecto el contenido privado se cifra con
NIP-44; la opción pública requiere confirmación y revela las entradas a los
relays. Antes de reemplazar una lista, Cuak requiere EOSE de al menos dos relays
y pide confirmación si se detecta una reducción superior al 30 %. Los firmantes
sin NIP-44 pueden usar el modo público o mantener la lista solo local.
Los reportes NIP-56 son públicos y no garantizan la eliminación del contenido.

Configura `VITE_MODERATION_LEGAL_CONTACT` y
`VITE_REPOSITORY_HISTORY_URL` antes de desplegar para establecer el contacto
legal y el enlace real al historial del repositorio. Los valores incluidos son
solo destinos configurables de ejemplo/búsqueda.

Las conexiones usan un único pool, con reintentos exponenciales con jitter
(desde 2 hasta 60 segundos). Tras cinco fallos consecutivos, el relay se marca
como no disponible y se pausa durante cinco minutos. Los fallos de un relay no
interrumpen el feed si hay otros relays respondiendo.

## Imágenes y privacidad

Las imágenes se procesan en un Web Worker con `OffscreenCanvas` cuando están
disponibles y, en caso contrario, en un canvas del hilo principal con pausas
para permitir que la interfaz pinte. Se leen las dimensiones antes de decodificar
y se rechazan imágenes de más de 40 megapíxeles. Las imágenes normales se
orientan según EXIF y se recodifican a WebP (con JPEG como alternativa verificada)
antes de calcular SHA-256 y subirlas; se comprueba que la salida no contenga EXIF.
Los GIF animados se conservan sin recodificar: Cuak elimina sus bloques de
comentario y extensiones de aplicación, excepto `NETSCAPE2.0`, para mantener el
bucle de animación. El máximo de entrada es 10 MB y el de salida 5 MB.

La lista de servidores se configura en Ajustes y se guarda en el navegador. El
servidor predeterminado es `https://cdn.nostrcheck.me`; también se puede agregar
un endpoint nostr.build (`https://nostr.build/api/v2/upload/files`) con NIP-98.
Antes de subir, Cuak comprueba que `OPTIONS /upload` anuncia `PUT` en los dos
encabezados requeridos por [BUD-01](https://github.com/hzrd149/blossom/blob/master/buds/01.md).
Las subidas Blossom usan `PUT /upload` y autorización kind 24242 con expiración
de cinco minutos según
[BUD-02](https://github.com/hzrd149/blossom/blob/master/buds/02.md) y
[BUD-11](https://github.com/hzrd149/blossom/blob/master/buds/11.md). Las
autorizaciones nostr.build usan kind 27235 con `u`, `method` y `payload` de
[NIP-98](https://github.com/nostr-protocol/nips/blob/master/98.md); la ruta
multipart y la respuesta siguen el
[API de nostr.build](https://github.com/nostrbuild/nostr.build/blob/main/api/v2/routes_upload.php).

Las notas incluyen `imeta` con URL, MIME, hash, dimensiones y texto alternativo,
según [NIP-92](https://github.com/nostr-protocol/nips/blob/master/92.md). La
marca de contenido sensible usa `content-warning` de
[NIP-36](https://github.com/nostr-protocol/nips/blob/master/36.md).
El servidor ve la IP y las imágenes subidas se vuelven públicas; pueden ser
difíciles o imposibles de borrar. La app muestra este aviso antes de la primera
subida.

## PWA y despliegue

Cuak genera un manifest y un service worker con `vite-plugin-pwa`. El worker
precarga solo el shell estático (HTML, JS, CSS e iconos). No precachea relays,
imágenes de terceros, búsquedas, verificaciones NIP-05/NIP-11 ni datos de usuario.
La página `offline.html` sirve como navegación de respaldo sin conexión.

Regenera los iconos reproducibles desde `public/pato.png`:

```bash
npm run icons:pwa
```

En GitHub Pages:

1. Abre **Settings > Pages** y selecciona **GitHub Actions**.
2. Configura la variable `MODERATION_LEGAL_CONTACT` con una dirección real.
3. Opcionalmente configura `CUAK_BASE_PATH` con el subdirectorio de Pages. Sin
   esta variable, el workflow usa `/<nombre-del-repositorio>/`.
4. Para dominio propio, configura `CUAK_CUSTOM_DOMAIN` y usa `CUAK_BASE_PATH=/`.
5. El workflow puede ejecutarse en cada push a `main` o manualmente.

El workflow ejecuta `npm ci`, typecheck, pruebas, auditoría de dependencias de
producción y build. El build falla si el contacto legal sigue siendo
`legal@cuak.app` o está vacío.

GitHub Pages no admite cabeceras HTTP personalizadas. Cuak añade la CSP al
`<meta>` de `index.html`. `frame-ancestors` no es compatible con CSP por meta;
si se usa otro hosting que sí permite cabeceras, conviene bloquear frames desde
la cabecera HTTP.

Las rutas usan `HashRouter`, así que enlaces como `/#/nota/<id>`,
`/#/perfil/<id>` y `/#/explorar?tag=nostr` funcionan al abrirlos de forma fría.
