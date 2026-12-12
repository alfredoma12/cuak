export function shouldConfirmComposerClose(
  hasUnsavedContent: boolean,
  afterPublish = false,
): boolean {
  return hasUnsavedContent && !afterPublish
}
