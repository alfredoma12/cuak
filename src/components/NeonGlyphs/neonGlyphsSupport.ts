export function shouldEnableNeonGlyphs({
  reducedMotion,
  hardwareConcurrency,
  webgl2Available,
}: {
  reducedMotion: boolean
  hardwareConcurrency?: number
  webgl2Available: boolean
}): boolean {
  return !reducedMotion && !(hardwareConcurrency !== undefined && hardwareConcurrency <= 2) && webgl2Available
}
