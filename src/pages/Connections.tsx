import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CircleAlert, LoaderCircle } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { shortPublicId } from '../lib/display/publicId'
import { FollowButton } from '../components/FollowButton'
import { useProfileIdentity } from '../hooks/useProfileIdentity'
import { useProfiles } from '../hooks/useProfiles'
import { useContacts } from '../hooks/useContacts'
import { fetchFollowers } from '../lib/nostr/contacts'
import { useRelayStore } from '../store/relayStore'
import { useAuthStore } from '../store/authStore'
import { useRegisterPageRefresh } from '../hooks/usePageRefresh'

const PAGE_SIZE = 30

function displayText(profile: Record<string, unknown> | undefined, field: string) {
  const value = profile?.[field]
  return typeof value === 'string' ? value.trim() : ''
}

export function ConnectionsPage({ kind }: { kind: 'followers' | 'following' }) {
  const { id } = useParams()
  const identity = useProfileIdentity(id)
  const pubkey = identity.data ?? ''
  const contacts = useContacts(kind === 'following' ? pubkey : undefined)
  const relays = useRelayStore((state) => state.readRelays)
  const session = useAuthStore((state) => state.session)
  const followers = useQuery({
    queryKey: ['nostr-followers', relays, pubkey],
    queryFn: ({ signal }) => fetchFollowers(relays, pubkey, signal),
    enabled: Boolean(kind === 'followers' && pubkey && relays.length > 0),
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    retry: 1,
  })
  const [page, setPage] = useState(0)
  useEffect(() => setPage(0), [pubkey, kind])

  const keys = kind === 'following'
    ? contacts.data?.pubkeys ?? []
    : followers.data ?? []
  const visibleKeys = useMemo(
    () => keys.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [keys, page],
  )
  const profilesQuery = useProfiles(visibleKeys)
  const refreshConnections = useCallback(async () => {
    const result = kind === 'following'
      ? await contacts.refetch()
      : await followers.refetch()
    if (result.isError) throw result.error ?? new Error('No se pudo actualizar la lista.')
  }, [contacts.refetch, followers.refetch, kind])
  useRegisterPageRefresh('profile', refreshConnections)
  const title = kind === 'followers' ? 'Seguidores' : 'Siguiendo'
  const loading = identity.isPending || (kind === 'following' ? contacts.isPending : followers.isPending)
  const hasError = identity.isError || (kind === 'following' ? contacts.isError : followers.isError)

  if (identity.isError || !id) {
    return <section className="feed-state" role="alert"><CircleAlert aria-hidden="true" size={22} /><h1>No se pudo abrir la lista</h1><p>{identity.error instanceof Error ? identity.error.message : 'Perfil no válido.'}</p></section>
  }
  if (loading) {
    return <div aria-label={`Cargando ${title.toLowerCase()}`} className="post-list">{Array.from({ length: 5 }, (_, index) => <div aria-hidden="true" className="post-skeleton" key={index}><span className="skeleton-avatar" /><span className="skeleton-lines"><span /><span /></span></div>)}</div>
  }
  if (hasError) {
    return <section className="feed-state" role="alert"><CircleAlert aria-hidden="true" size={22} /><h1>No se pudo cargar {title.toLowerCase()}</h1><p>Comprueba tu conexión y vuelve a intentarlo.</p><button className="feed-retry-button" onClick={() => void (kind === 'following' ? contacts.refetch() : followers.refetch())} type="button">Reintentar</button></section>
  }
  if (keys.length === 0) {
    return <section className="feed-state"><h1>{title}</h1><p>{kind === 'followers' ? 'Los servidores no devolvieron seguidores para este perfil.' : 'Este perfil todavía no sigue a nadie.'}</p></section>
  }

  return (
    <section className="connections-page">
      <header className="profile-page-title">
        <Link aria-label="Volver al perfil" className="profile-back-link" to={`/perfil/${encodeURIComponent(pubkey)}`}>‹</Link>
        <div><h1>{title}</h1><span>{kind === 'followers' ? 'Lista aproximada según los servidores consultados' : `${keys.length} cuentas`}</span></div>
      </header>
      {kind === 'followers' &&       <p className="connections-disclaimer">Esta lista es aproximada: muestra las cuentas que conocen los servidores consultados y pueden faltar algunas.</p>}
      <ul className="connection-list">
        {visibleKeys.map((key) => {
          const profile = profilesQuery.data?.[key]
          const name = displayText(profile, 'display_name') || displayText(profile, 'name') || shortPublicId(key)
          const handle = displayText(profile, 'name')
          return (
            <li className="connection-row" key={key}>
              <Link className="connection-avatar" to={`/perfil/${key}`} aria-hidden="true" tabIndex={-1}>{name.slice(0, 1).toUpperCase()}</Link>
              <div className="connection-details">
                <Link className="connection-name" to={`/perfil/${key}`}>{name}</Link>
                <span>{handle ? `@${handle.replace(/^@/, '')}` : shortPublicId(key)}</span>
              </div>
              {session?.pubkey !== key && (
                <FollowButton onRequireAuth={() => useAuthStore.setState({ readOnly: false })} pubkey={key} />
              )}
            </li>
          )
        })}
      </ul>
      <div aria-label="Paginación" className="connections-pagination">
        <button disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))} type="button">Anterior</button>
        <span>Página {page + 1} de {Math.ceil(keys.length / PAGE_SIZE)}</span>
        <button disabled={(page + 1) * PAGE_SIZE >= keys.length} onClick={() => setPage((current) => current + 1)} type="button">Siguiente</button>
      </div>
      {profilesQuery.isFetching && <span className="sr-only"><LoaderCircle aria-hidden="true" />Cargando perfiles</span>}
    </section>
  )
}
