import type { ComposerIntent } from '../../store/composerStore'

export function shouldShowMobileComposeButton(
  pathname: string,
  composerOpen: boolean,
  keyboardVisible: boolean,
): boolean {
  return (
    !composerOpen &&
    !keyboardVisible &&
    !['/ajustes', '/reglas', '/privacidad'].includes(pathname)
  )
}

export function openMobileComposer(
  openComposer: (intent: ComposerIntent) => void,
): void {
  openComposer({ kind: 'note' })
}
