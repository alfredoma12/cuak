import { CONTACT_EMAIL } from '../config/contact'

export function PrivacyPage() {
  return (
    <article aria-labelledby="privacy-title" className="rules-page">
      <header className="rules-header">
        <h1 id="privacy-title">Privacidad</h1>
      </header>
      <section>
        <h2>Qué se guarda en este navegador</h2>
        <p>
          Cuak puede guardar tus preferencias, servidores elegidos, listas personales,
          datos temporales de la aplicación y una copia cifrada de tu clave secreta.
          La clave descifrada no se guarda en el navegador ni en la copia de conexión.
        </p>
        <p>
          El país elegido en Ajustes y los hashtags que sigues se guardan como
          preferencias locales. Latinoamérica y Mi país consultan notas que incluyen
          esos hashtags; elegir un país no publica esa preferencia automáticamente.
        </p>
      </section>
      <section>
        <h2>Publicaciones y conexión</h2>
        <p>
          Cuak funciona sobre Nostr, una red abierta: lo que publicas es público y
          casi imposible de borrar. Los servidores de conexión pueden ver la dirección
          IP de tu dispositivo, las publicaciones que consultas y lo que compartes.
          Cuak no mantiene servidores propios ni una base de datos central.
        </p>
      </section>
      <section>
        <h2>Imágenes</h2>
        <p>
          Las imágenes se envían a los servicios que hayas elegido. Esos servicios
          pueden ver tu dirección IP y conservar o distribuir las imágenes publicadas.
        </p>
      </section>
      <section>
        <h2>Descarga para Android</h2>
        <p>
          El APK puede descargarse desde un servicio externo. Si se aloja en
          GitHub Releases, GitHub recibirá la dirección IP de quien descarga el
          archivo, de acuerdo con sus propias políticas.
        </p>
      </section>
      <section>
        <h2>Comprobaciones y búsquedas</h2>
        <p>
          Al comprobar un nombre verificado, Cuak contacta el dominio asociado; al
          comprobar servidores disponibles, contacta esos servidores. La búsqueda de
          texto envía las palabras que escribes a los servidores seleccionados para
          encontrar coincidencias. Puedes desactivar la comprobación automática del
          nombre verificado en Ajustes.
        </p>
      </section>
      <section>
        <h2>Sin seguimiento publicitario</h2>
        <p>
          Cuak no incluye analítica ni rastreadores publicitarios. Los servicios
          externos pueden conservar sus propios registros según sus políticas.
        </p>
      </section>
      <section>
        <h2>Contacto</h2>
        <p>
          Para consultas sobre privacidad, escribe a{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </section>
    </article>
  )
}
