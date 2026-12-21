# Diagnóstico
- Notificaciones: antes la suscripción en vivo no reconectaba tras fallos de relays y esperaba a la consulta inicial; ahora reconecta con backoff y puede suscribirse antes.
- Notificaciones: antes el cursor partía de `ahora - 1 s`, no de la última lectura persistida, y la deduplicación entre páginas/reconexiones era limitada.
- Perfiles: antes se pedían eventos kind 0 solo a relays configurados, sin descubrir los relays de escritura NIP-65 del autor; allí podían faltar nombres y fotos.
- Perfiles: antes `useProfiles` limitaba cada consulta a 100 claves, dejando sin hidratar perfiles posteriores al límite.
- La carga automática de imágenes externas está activada por defecto; no la identifico como causa general de ausencia de fotos.
