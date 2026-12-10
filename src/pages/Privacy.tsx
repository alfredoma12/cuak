export function PrivacyPage() {
  return (
    <article aria-labelledby="privacy-title" className="rules-page">
      <header className="rules-header">
        <h1 id="privacy-title">Privacidad</h1>
      </header>
      <section>
        <h2>Qué se guarda en este navegador</h2>
        <p>
          Cuak puede guardar preferencias, relays, servidores de medios, listas personales,
          cachés de interfaces y una llave local cifrada con contraseña. La llave privada
          descifrada no se guarda en el navegador y el service worker no recibe llaves ni firmas.
        </p>
      </section>
      <section>
        <h2>Relays y Nostr</h2>
        <p>
          Los relays reciben la dirección IP del dispositivo y los eventos públicos que
          solicitas o publicas. Publicar en Nostr es público y casi imposible de borrar.
          La aplicación no usa servidores propios ni una base de datos propia.
        </p>
      </section>
      <section>
        <h2>Servidores de medios</h2>
        <p>
          Las imágenes van a servidores de terceros configurados por el usuario. Esos
          servidores pueden ver tu IP y conservar o distribuir las imágenes. Las imágenes
          subidas son públicas y pueden ser casi imposibles de eliminar.
        </p>
      </section>
      <section>
        <h2>Verificaciones y búsqueda</h2>
        <p>
          La verificación NIP-05 y la comprobación NIP-11 pueden contactar dominios de
          terceros. Puedes desactivar la verificación NIP-05 automática en Ajustes.
          Las búsquedas de texto de NIP-50 se envían a los relays compatibles o de respaldo
          que estén configurados.
        </p>
      </section>
      <section>
        <h2>Sin analítica propia</h2>
        <p>
          Cuak no incluye analítica ni trackers de terceros. Los operadores de relays,
          servidores de medios y dominios verificados pueden registrar sus propias
          solicitudes según sus políticas.
        </p>
      </section>
    </article>
  )
}
