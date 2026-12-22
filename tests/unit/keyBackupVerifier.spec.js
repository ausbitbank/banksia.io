import { describe, expect, it } from 'vitest'
import { verifyBackupText } from '../../src/services/security/keyBackupVerifier'

const PUBLIC = {
  owner: 'STM' + '2'.repeat(49),
  active: 'STM' + '3'.repeat(49),
  posting: 'STM' + '4'.repeat(49),
  memo: 'STM' + '5'.repeat(49)
}
const WIF = '5H' + '1'.repeat(49)
const validators = { validateWif: async () => true }

function keyToolBackup () {
  return JSON.stringify({
    account: 'alice',
    mode: 'full',
    public: [
      { label: 'Owner public key', value: PUBLIC.owner },
      { label: 'Active public key', value: PUBLIC.active },
      { label: 'Posting public key', value: PUBLIC.posting },
      { label: 'Memo public key', value: PUBLIC.memo }
    ],
    private: [
      { label: 'Owner private key', value: WIF },
      { label: 'Active private key', value: WIF },
      { label: 'Posting private key', value: WIF },
      { label: 'Memo private key', value: WIF }
    ]
  })
}

function onChain () {
  return {
    name: 'alice',
    owner: { key_auths: [[PUBLIC.owner, 1]], account_auths: [] },
    active: { key_auths: [[PUBLIC.active, 1]], account_auths: [] },
    posting: { key_auths: [[PUBLIC.posting, 1]], account_auths: [] },
    memo_key: PUBLIC.memo
  }
}

describe('offline key backup verifier', () => {
  it('checks public and derived private keys against on-chain authorities without returning private keys', async () => {
    let index = 0
    const keys = [PUBLIC.owner, PUBLIC.active, PUBLIC.posting, PUBLIC.memo]
    const result = await verifyBackupText(keyToolBackup(), {
      account: onChain(),
      derive: async () => keys[index++],
      ...validators
    })

    expect(result.valid).toBe(true)
    expect(result.match).toBe(true)
    expect(result.roles.every(row => row.status === 'match')).toBe(true)
    expect(JSON.stringify(result)).not.toContain(WIF)
    expect(result.roles.map(row => row.backupPublicKey)).toEqual(keys)
  })

  it('reports a mismatch when the backup private key does not match on-chain authorities', async () => {
    const result = await verifyBackupText(JSON.stringify({
      username: 'alice',
      owner: WIF,
      active: WIF,
      posting: WIF,
      memo: WIF
    }), {
      account: onChain(),
      derive: async () => PUBLIC.active,
      ...validators
    })

    expect(result.valid).toBe(true)
    expect(result.match).toBe(false)
    expect(result.roles.find(row => row.role === 'owner').status).toBe('mismatch')
    expect(result.roles.find(row => row.role === 'posting').status).toBe('mismatch')
    expect(JSON.stringify(result)).not.toContain(WIF)
  })

  it('flags inconsistent public and derived keys inside the backup', async () => {
    const result = await verifyBackupText(keyToolBackup(), {
      derive: async () => PUBLIC.posting,
      ...validators
    })

    expect(result.roles.find(row => row.role === 'active').status).toBe('mismatch')
    expect(result.warnings).toContain('No on-chain account was loaded, so keys could only be checked for internal consistency.')
    expect(result.match).toBe(false)
  })

  it('handles corrupt, wrong-format and invalid key material safely', async () => {
    const corrupt = await verifyBackupText('not json', { ...validators })
    expect(corrupt).toMatchObject({ valid: false, match: false })
    expect(corrupt.error).toMatch(/not a recognized Banksia key backup/i)

    const unknown = await verifyBackupText(JSON.stringify({ hello: 'world' }), { ...validators })
    expect(unknown.valid).toBe(false)

    const invalidWif = await verifyBackupText(JSON.stringify({ username: 'alice', posting: 'not-a-wif' }), {
      validateWif: async () => false,
      derive: async () => { throw new Error('must not derive an invalid WIF') }
    })
    expect(invalidWif.valid).toBe(true)
    expect(invalidWif.roles.find(row => row.role === 'posting').status).toBe('unknown')
    expect(JSON.stringify(invalidWif)).not.toContain('not-a-wif')
  })
})
