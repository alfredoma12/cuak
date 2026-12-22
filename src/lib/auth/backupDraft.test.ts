import { describe, expect, it } from 'vitest'
import { disposeBackupDraft, type BackupDraft } from './backupDraft'

describe('borrador de respaldo', () => {
  it('pone a cero la clave cuando se descarta', () => {
    const draft: BackupDraft = {
      privateKey: new Uint8Array(32).fill(7),
      password: 'contraseña de respaldo',
      displayName: 'Cuenta',
    }

    disposeBackupDraft(draft)

    expect(draft.privateKey).toEqual(new Uint8Array(32))
  })

  it('permite descartar un borrador ausente', () => {
    expect(() => disposeBackupDraft(null)).not.toThrow()
  })
})
