export interface BackupDraft {
  privateKey: Uint8Array
  password: string
  displayName: string
}

export function disposeBackupDraft(
  draft: Pick<BackupDraft, 'privateKey'> | null | undefined,
): void {
  draft?.privateKey.fill(0)
}
