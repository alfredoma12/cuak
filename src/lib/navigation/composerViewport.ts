export interface VisualViewportDimensions {
  height: number
  offsetTop: number
}

export function isMobileComposerViewport(width: number, hasCoarsePointer: boolean) {
  return width <= 768 || hasCoarsePointer
}

export function updateComposerViewportVariables(
  rootStyle: Pick<CSSStyleDeclaration, 'setProperty'>,
  viewport: VisualViewportDimensions,
) {
  const height = Math.max(0, viewport.height)
  const offsetTop = Math.max(0, viewport.offsetTop)
  rootStyle.setProperty(
    '--visual-viewport-height',
    `${height}px`,
  )
  rootStyle.setProperty(
    '--visual-viewport-offset-top',
    `${offsetTop}px`,
  )
  rootStyle.setProperty('--composer-screen-height', `${height + offsetTop}px`)
}
