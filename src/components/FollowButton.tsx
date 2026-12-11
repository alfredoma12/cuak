import { useEffect, useState } from 'react'
import { useContacts, useFollowAccount } from '../hooks/useContacts'
import { useAuthStore, type AuthSession } from '../store/authStore'

export function FollowButton({
  pubkey,
  onRequireAuth,
  sessionOverride,
}: {
  pubkey: string
  onRequireAuth: () => void
  sessionOverride?: AuthSession
}) {
  const activeSession = useAuthStore((state) => state.session)
  const session = sessionOverride ?? activeSession
  const contacts = useContacts(session?.pubkey)
  const { setFollowing } = useFollowAccount(sessionOverride)
  const [override, setOverride] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retryFollowing, setRetryFollowing] = useState<boolean | null>(null)
  const confirmedFollowing = Boolean(contacts.data?.pubkeys.includes(pubkey.toLowerCase()))
  const following = override ?? confirmedFollowing

  useEffect(() => {
    if (override === confirmedFollowing) setOverride(null)
  }, [confirmedFollowing, override])

  if (session?.pubkey === pubkey) return null

  async function applyFollowing(next: boolean) {
    if (!session) {
      onRequireAuth()
      return
    }
    if (contacts.isPending || busy) return
    setOverride(next)
    setBusy(true)
    setError('')
    try {
      await setFollowing(pubkey, next)
      setOverride(null)
      setRetryFollowing(null)
    } catch (reason) {
      setOverride(null)
      setRetryFollowing(next)
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la lista de seguidos.')
    } finally {
      setBusy(false)
    }
  }

  async function toggle() {
    await applyFollowing(!following)
  }

  return (
    <span className="follow-control">
      <button
        aria-pressed={following}
        className={`follow-button${following ? ' is-following' : ''}`}
        disabled={busy || Boolean(session && contacts.isPending)}
        onClick={(event) => {
          event.stopPropagation()
          void toggle()
        }}
        type="button"
      >
        {busy ? 'Guardando…' : following ? 'Siguiendo' : 'Seguir'}
      </button>
      {error && (
        <span className="follow-error" role="alert">
          {error}
          <button
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation()
              if (retryFollowing !== null) void applyFollowing(retryFollowing)
            }}
            type="button"
          >
            Reintentar
          </button>
        </span>
      )}
    </span>
  )
}
