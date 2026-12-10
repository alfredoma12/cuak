import { Link } from 'react-router-dom'
import {
  MODERATION_LEGAL_CONTACT,
  REPOSITORY_HISTORY_URL,
  CUAK_DEFAULT_RULE_CATEGORIES,
  CUAK_NEVER_FILTER_CATEGORIES,
  RULES_LAST_UPDATED_ES,
} from '../config/moderation'

export function RulesPage() {
  return (
    <article aria-labelledby="rules-title" className="rules-page">
      <header className="rules-header">
        <h1 id="rules-title">Reglas de Cuak</h1>
        <p>Última actualización: {RULES_LAST_UPDATED_ES}</p>
      </header>
      <section>
        <h2>Qué puede ocultar Cuak</h2>
        <p>
          Cuak puede ocultar, en esta aplicación, publicaciones que aparezcan en una lista pública
          de bloqueo por una razón confirmada o que coincidan claramente con estas categorías:
        </p>
        <ul>
          {CUAK_DEFAULT_RULE_CATEGORIES.map((category) => <li key={category}>{category}</li>)}
        </ul>
        <p>
          El contenido oculto por estas reglas no se carga ni se muestra. La decisión solo afecta
          a esta interfaz: no elimina eventos de Nostr.
        </p>
      </section>
      <section>
        <h2>Qué no ocultamos por opiniones</h2>
        <p>
          No aplicamos filtros por {CUAK_NEVER_FILTER_CATEGORIES.join(', ')}. Las opciones de
          silenciar palabras, hashtags, cuentas y filtros de spam son preferencias personales y
          se pueden cambiar en cualquier momento en <Link to="/ajustes">Ajustes</Link>.
        </p>
      </section>
      <section>
        <h2>Cómo reportar</h2>
        <p>
          Usa el menú «Más opciones» de una publicación o perfil para enviar un reporte NIP-56.
          Los reportes son eventos públicos y pueden ser vistos por relays y otras personas.
          Si decides no reportar, puedes silenciar o bloquear la cuenta solo para tu experiencia.
        </p>
        <p>
          Los reportes legales se pueden dirigir a{' '}
          <a href={`mailto:${MODERATION_LEGAL_CONTACT}`}>{MODERATION_LEGAL_CONTACT}</a>.
          Esta dirección debe configurarse para el despliegue oficial.
        </p>
      </section>
      <section>
        <h2>Control de cada persona</h2>
        <p>
          La moderación personal de Cuak se guarda en tu navegador y, si eliges sincronizarla,
          puede publicarse como lista NIP-51 cifrada o pública. Tú eliges el nivel de privacidad
          y puedes borrar entradas desde Ajustes.
        </p>
      </section>
      <section>
        <h2>Alcance y avisos</h2>
        <p>
          Cuak no puede borrar contenido de la red Nostr ni garantizar que otros clientes oculten
          lo mismo. Estas reglas no sustituyen asesoría legal.
        </p>
        <p>
          Consulta el{' '}
          <a href={REPOSITORY_HISTORY_URL} rel="noopener noreferrer" target="_blank">
            repositorio y su historial de cambios
          </a>.
        </p>
      </section>
    </article>
  )
}
