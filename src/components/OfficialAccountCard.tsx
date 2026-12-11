import { Link } from 'react-router-dom'
import { FollowButton } from './FollowButton'
import { useProfiles } from '../hooks/useProfiles'
import { getOfficialPubkey, OFFICIAL_ACCOUNT } from '../config/official'
import { useAuthStore, type AuthSession } from '../store/authStore'

export function OfficialAccountCard({
  sessionOverride,
}: {
  sessionOverride?: AuthSession
}) {
  const pubkey = getOfficialPubkey()
  const profilesQuery = useProfiles(pubkey ? [pubkey] : [])
  if (!pubkey) return null

  const profile = profilesQuery.data?.[pubkey]
  const name =
    (typeof profile?.display_name === 'string' && profile.display_name.trim()) ||
    (typeof profile?.name === 'string' && profile.name.trim()) ||
    OFFICIAL_ACCOUNT.name
  const picture =
    typeof profile?.picture === 'string' && /^https:\/\//i.test(profile.picture)
      ? profile.picture
      : ''

  return (
    <aside aria-label="Cuenta oficial de Cuak" className="official-account-card">
      <div aria-hidden="true" className="official-account-avatar">
        {picture ? (
          <img alt="" loading="lazy" referrerPolicy="no-referrer" src={picture} />
        ) : (
          name.slice(0, 1).toUpperCase()
        )}
      </div>
      <div className="official-account-content">
        <Link className="official-account-name" to={`/perfil/${pubkey}`}>
          {name}
        </Link>
        <p>{OFFICIAL_ACCOUNT.description} Puedes dejar de seguirla cuando quieras.</p>
        {profilesQuery.isError && (
          <p className="official-account-error" role="alert">
            No se pudo cargar el perfil.
            <button onClick={() => void profilesQuery.refetch()} type="button">
              Reintentar
            </button>
          </p>
        )}
      </div>
      <FollowButton
        onRequireAuth={() => useAuthStore.setState({ readOnly: false })}
        pubkey={pubkey}
        sessionOverride={sessionOverride}
      />
    </aside>
  )
}
