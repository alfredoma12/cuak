import type { ReactNode } from 'react'

export function AppBackground({
  active,
  children,
}: {
  active: boolean
  children: ReactNode
}) {
  return (
    <div
      aria-hidden={active ? true : undefined}
      className="app-background"
      inert={active ? true : undefined}
    >
      {children}
    </div>
  )
}
