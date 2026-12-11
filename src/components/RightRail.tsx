import { Link, useNavigate } from 'react-router-dom'
import { SearchBox } from './SearchBox'
import { useTrends } from '../hooks/useTrends'

export function RightRail() {
  const trends = useTrends()
  const navigate = useNavigate()

  return (
    <aside aria-label="Búsqueda y tendencias" className="right-rail">
      <SearchBox />

      <section aria-labelledby="trends-title" className="trends-list">
        <h2 id="trends-title">Qué está pasando</h2>
        <span className="sample-label">ÚLTIMAS 24 HORAS · ESTIMACIÓN LOCAL</span>
        {trends.isPending && (
          <p aria-live="polite" className="trend-state">Calculando tendencias…</p>
        )}
        {trends.isError && (
          <p className="trend-state" role="status">Tendencias no disponibles ahora.</p>
        )}
        {trends.isSuccess && trends.data.length === 0 && (
          <p className="trend-state">Aún no hay hashtags usados por tres autores.</p>
        )}
        {trends.isSuccess && trends.data.length > 0 && (
          <ul>
            {trends.data.slice(0, 4).map((trend) => (
              <li key={trend.tag}>
                <button
                  className="trend-row"
                  onClick={() =>
                    navigate(`/explorar?tag=${encodeURIComponent(trend.tag)}`)
                  }
                  type="button"
                >
                  <span className="trend-category">
                    {trend.authorCount} autores distintos
                  </span>
                  <strong>#{trend.tag}</strong>
                  <span className="trend-count">
                    {trend.postCount} {trend.postCount === 1 ? 'publicación' : 'publicaciones'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Link className="show-more" to="/explorar">
          Mostrar más
        </Link>
      </section>

      <footer className="rail-footer">
        <span>Cuak · Red abierta</span>
        <span>Las tendencias se calculan aquí a partir de publicaciones verificadas.</span>
        <Link to="/reglas">Reglas y reportes</Link>
      </footer>
    </aside>
  )
}
