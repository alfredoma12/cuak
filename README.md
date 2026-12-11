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

Usa «Enviar comentarios» dentro de la aplicación para abrir un correo nuevo.
La aplicación no adjunta ni envía información personal automáticamente. Para
cambiar la dirección, configura `VITE_FEEDBACK_EMAIL`.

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
2. Configura la variable `MODERATION_LEGAL_CONTACT` con una dirección de correo
   legal real. La compilación se detiene si falta o conserva el valor de ejemplo.
3. En **Settings > Pages > Custom domain**, configura `cuak.lat` y guarda.
   El archivo `public/CNAME` se incluye en cada despliegue. Configura los
   registros DNS del dominio para GitHub Pages según las instrucciones de GitHub.
4. El flujo de publicación se ejecuta al actualizar la rama `main`; Vite compila
   la aplicación con ruta base `/`, adecuada para el dominio personalizado.

La aplicación puede instalarse en dispositivos compatibles. Sin conexión se
muestra una página de respaldo; las publicaciones y otros datos en vivo requieren
conexión.
