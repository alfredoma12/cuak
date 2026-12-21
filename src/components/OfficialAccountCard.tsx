import { Link } from 'react-router-dom'
import { FollowButton } from './FollowButton'
import { useProfiles } from '../hooks/useProfiles'
import { getOfficialPubkey, OFFICIAL_ACCOUNT } from '../config/official'
import { useAuthStore, type AuthSession } from '../store/authStore'
import { Avatar } from './Avatar'
import { getProfileDisplayName, getProfilePicture } from '../lib/display/profileText'

export function OfficialAccountCard({
  sessionOverride,
}: {
  sessionOverride?: AuthSession
}) {
  const pubkey = getOfficialPubkey()
  const profilesQuery = useProfiles(pubkey ? [pubkey] : [])
  if (!pubkey) return null

  const profile = profilesQuery.data?.[pubkey]
  const name = getProfileDisplayName(
    profile ?? { display_name: OFFICIAL_ACCOUNT.name },
    pubkey,
  )
  const picture = getProfilePicture(profile)

  return (
    <aside aria-label="Cuenta oficial de Cuak" className="official-account-card">
      <Avatar className="official-account-avatar" name={name} picture={picture} />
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
