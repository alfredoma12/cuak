import { Link } from 'react-router-dom'
import {
  REPOSITORY_HISTORY_URL,
  CUAK_DEFAULT_RULE_CATEGORIES,
  CUAK_NEVER_FILTER_CATEGORIES,
  RULES_LAST_UPDATED_ES,
} from '../config/moderation'
import { CONTACT_EMAIL } from '../config/contact'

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
          Cuak puede ocultar publicaciones claramente relacionadas con estas categorías:
        </p>
        <ul>
          {CUAK_DEFAULT_RULE_CATEGORIES.map((category) => <li key={category}>{category}</li>)}
        </ul>
        <p>
          Cuak funciona sobre Nostr, una red abierta: lo que se publica es público y
          casi imposible de borrar. Cuando una publicación se oculta aquí, no se carga
          ni se muestra; la decisión solo afecta a esta aplicación.
        </p>
      </section>
      <section>
        <h2>Qué no ocultamos</h2>
        <p>
          No ocultamos {CUAK_NEVER_FILTER_CATEGORIES.join(', ')}. Puedes silenciar
          cuentas y palabras, bloquear cuentas y cambiar tus filtros personales en
          cualquier momento desde <Link to="/ajustes">Ajustes</Link>.
        </p>
      </section>
      <section>
        <h2>Feeds y hashtags</h2>
        <p>
          Latinoamérica reúne notas que usan hashtags de país; Mundo muestra notas
          de todo el mundo sin ese filtro. La disponibilidad depende de los hashtags
          que añadan las personas al publicar.
        </p>
      </section>
      <section>
        <h2>Cómo reportar</h2>
        <p>
          Abre el menú de una publicación o perfil y elige «Reportar». El reporte es
          público y otras personas y servicios pueden verlo. También puedes silenciar
          o bloquear una cuenta para cambiar lo que aparece en tu Cuak.
        </p>
        <p>
          Para asuntos legales, escribe a{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </section>
      <section>
        <h2>Tu experiencia, tus decisiones</h2>
        <p>
          Tus listas personales se guardan en este navegador. Si eliges compartirlas
          entre dispositivos, puedes mantenerlas privadas o hacerlas públicas.
          Cuak no puede borrar publicaciones de la red ni decidir lo que muestran
          otras aplicaciones.
        </p>
      </section>
      <section>
        <h2>Alcance y avisos</h2>
        <p>Estas reglas no sustituyen asesoría legal.</p>
        <p>
          Consulta el{' '}
          <a href={REPOSITORY_HISTORY_URL} rel="noopener noreferrer" target="_blank">
            historial de cambios
          </a>.
        </p>
      </section>
    </article>
  )
}
