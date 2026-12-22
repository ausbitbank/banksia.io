import { describe, expect, it } from 'vitest'
import { encryptKey } from '../../src/components/smartlock/utils'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  createEncryptedBackup,
  readEncryptedBackup
} from '../../src/components/smartlock/backup'

const ACCOUNT_PASSWORD = 'local account password'
const BACKUP_PASSPHRASE = 'correct horse battery staple'
const SECRET = '5Kdummykeydummykeydummykeydummykeydummy'

describe('SmartLock encrypted backup files', { tags: ['slow'] }, () => {
  it('round-trips encrypted locker records without exposing key plaintext', async () => {
    const posting = await encryptKey(SECRET, ACCOUNT_PASSWORD, { role: 'posting' })
    const records = {
      alice: {
        posting,
        passkey: null
      }
    }

    const backup = await createEncryptedBackup(records, BACKUP_PASSPHRASE)
    expect(backup.format).toBe(BACKUP_FORMAT)
    expect(backup.version).toBe(BACKUP_VERSION)
    expect(backup.alg).toBe('PBKDF2-SHA256-A256GCM')
    expect(backup.payload).not.toContain(SECRET)
    expect(backup.payload).not.toContain('alice')

    const opened = await readEncryptedBackup(JSON.stringify(backup), BACKUP_PASSPHRASE)
    expect(opened.accounts).toEqual({ alice: { posting } })
    expect(JSON.stringify(opened)).not.toContain(SECRET)
    expect(JSON.stringify(opened)).not.toContain(ACCOUNT_PASSWORD)
  })

  it('rejects a wrong passphrase and tampered payloads', async () => {
    const posting = await encryptKey(SECRET, ACCOUNT_PASSWORD, { role: 'posting' })
    const backup = await createEncryptedBackup({ alice: { posting } }, BACKUP_PASSPHRASE)

    await expect(readEncryptedBackup(JSON.stringify(backup), 'wrong passphrase entirely'))
      .rejects.toThrow(/incorrect|damaged/)
    const tampered = { ...backup, payload: backup.payload.slice(0, -4) + 'AAAA' }
    await expect(readEncryptedBackup(JSON.stringify(tampered), BACKUP_PASSPHRASE))
      .rejects.toThrow(/incorrect|damaged/)
  })

  it('rejects malformed, wrong-version, plaintext and incomplete backups', async () => {
    await expect(createEncryptedBackup({}, BACKUP_PASSPHRASE)).rejects.toThrow(/no accounts/i)
    const posting = await encryptKey(SECRET, ACCOUNT_PASSWORD, { role: 'posting' })
    await expect(createEncryptedBackup({ alice: { posting } }, 'short'))
      .rejects.toThrow(/at least 12/)
    await expect(createEncryptedBackup({ alice: { posting: SECRET } }, BACKUP_PASSPHRASE))
      .rejects.toThrow(/not encrypted/)
    await expect(createEncryptedBackup({ alice: { active: posting } }, BACKUP_PASSPHRASE))
      .rejects.toThrow(/missing a posting/)
    await expect(readEncryptedBackup('not json', BACKUP_PASSPHRASE))
      .rejects.toThrow(/not valid/)
    await expect(readEncryptedBackup({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION + 1,
      alg: 'PBKDF2-SHA256-A256GCM',
      payload: 'x'
    }, BACKUP_PASSPHRASE)).rejects.toThrow(/not a supported/)
    await expect(readEncryptedBackup({ format: BACKUP_FORMAT, version: BACKUP_VERSION, payload: 'x' }, BACKUP_PASSPHRASE))
      .rejects.toThrow(/not valid/)
  })
})
