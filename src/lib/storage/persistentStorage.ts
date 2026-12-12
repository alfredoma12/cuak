export type PersistentStorageStatus =
  | 'granted'
  | 'not-granted'
  | 'unsupported'

function storageManager(): StorageManager | null {
  return typeof navigator !== 'undefined' && 'storage' in navigator
    ? navigator.storage
    : null
}

export async function getPersistentStorageStatus(): Promise<PersistentStorageStatus> {
  const storage = storageManager()
  if (!storage?.persisted) return 'unsupported'
  return (await storage.persisted()) ? 'granted' : 'not-granted'
}

export async function requestPersistentStorage(): Promise<PersistentStorageStatus> {
  const storage = storageManager()
  if (!storage?.persist || !storage.persisted) return 'unsupported'
  return (await storage.persist()) ? 'granted' : 'not-granted'
}
