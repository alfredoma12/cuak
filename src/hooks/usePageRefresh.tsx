import { useEffect } from 'react'
import { usePageRefreshStore, type PageRefreshStatus } from '../store/pageRefreshStore'

const idleStatus: PageRefreshStatus = { state: 'idle' }

export function useRegisterPageRefresh(
  key: string | null,
  refresh: () => Promise<void>,
) {
  const register = usePageRefreshStore((state) => state.register)

  useEffect(() => key ? register(key, refresh) : undefined, [key, refresh, register])
}

export function PageRefreshStatus({ pageKey }: { pageKey: string }) {
  const status = usePageRefreshStore((state) =>
    state.statuses[pageKey] ?? idleStatus,
  )
  const refresh = usePageRefreshStore((state) => state.refresh)

  if (status.state === 'idle') return null

  return (
    <div
      aria-live="polite"
      className={`page-refresh-status is-${status.state}`}
      role="status"
    >
      {status.state === 'loading' ? (
        <span className="page-refresh-line" />
      ) : status.state === 'error' ? (
        <>
          <span>{status.message || 'No se pudo actualizar.'}</span>
          <button onClick={() => void refresh(pageKey)} type="button">Reintentar</button>
        </>
      ) : (
        <span>{status.message}</span>
      )}
    </div>
  )
}
