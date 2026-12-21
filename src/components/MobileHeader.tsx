import { useAuthStore } from '../store/authStore'
import { getProfileDisplayName, getProfilePicture } from '../lib/display/profileText'
import { useProfiles } from '../hooks/useProfiles'
import { MobileAccountMenu } from './MobileAccountMenu'

export function MobileHeader({
  onLogin,
  onLogout,
}: {
  onLogin: () => void
  onLogout: () => void
}) {
  const session = useAuthStore((state) => state.session)
  const profiles = useProfiles(session ? [session.pubkey] : [])
  const displayName = session
    ? getProfileDisplayName(profiles.data?.[session.pubkey], session.pubkey)
    : 'Cuak'

  return (
    <header className="mobile-header">
      <MobileAccountMenu
        displayName={displayName}
        onLogin={onLogin}
        onLogout={onLogout}
        picture={getProfilePicture(session ? profiles.data?.[session.pubkey] : undefined)}
        signedIn={Boolean(session)}
      />
      <a aria-label="Cuak, inicio" className="mobile-brand" href="#/">
        <img
          alt=""
          aria-hidden="true"
          className="brand-logo"
          src="/pato.png"
        />
        <strong>Cuak</strong>
      </a>
      <span className="mobile-header-spacer" aria-hidden="true" />
    </header>
  )
}
