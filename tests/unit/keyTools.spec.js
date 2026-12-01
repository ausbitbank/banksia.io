import { describe, expect, it, vi } from 'vitest'
import {
  createAccountKeySet,
  createRandomKeypair,
  createWitnessSigningKeypair,
  verifyKeypair,
  witnessSigningKeyWarnings
} from '../../src/services/keyTools'

const KEY = 'STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4'
const KEY_B = 'STM7uwP8TNxSvZZKkVmnAC26iKo9wthwfzS6vax2Uh2AkqQuCQfRh'

describe('createWitnessSigningKeypair', () => {
  it('returns a validated random keypair', async () => {
    const generate = vi.fn().mockResolvedValue({ privateKey: '5Jprivate', publicKey: KEY })
    const pair = await createWitnessSigningKeypair({ generate })

    expect(generate).toHaveBeenCalledTimes(1)
    expect(pair).toMatchObject({ privateKey: '5Jprivate', publicKey: KEY })
  })

  it('uses the same generator for a general owner keypair', async () => {
    const generate = vi.fn().mockResolvedValue({ privateKey: '5Jowner', publicKey: KEY_B })
    const pair = await createRandomKeypair({ generate })

    expect(pair).toMatchObject({ privateKey: '5Jowner', publicKey: KEY_B })
  })

  it('rejects a missing private key or invalid public key', async () => {
    await expect(createWitnessSigningKeypair({
      generate: async () => ({ privateKey: '', publicKey: KEY })
    })).rejects.toThrow(/private key/)

    await expect(createWitnessSigningKeypair({
      generate: async () => ({ privateKey: '5Jprivate', publicKey: 'STMbad' })
    })).rejects.toThrow(/invalid public key/)
  })
})

describe('verifyKeypair', () => {
  it('compares the derived public key', async () => {
    expect(await verifyKeypair('5Jprivate', KEY, {
      publicKeyFor: async () => KEY
    })).toEqual({ valid: true, derived: KEY })

    expect(await verifyKeypair('5Jprivate', KEY_B, {
      publicKeyFor: async () => KEY
    }).then(result => result.valid)).toBe(false)
  })
})

describe('witnessSigningKeyWarnings', () => {
  it('flags reuse as an account key and references to other accounts', () => {
    const warnings = witnessSigningKeyWarnings({
      publicKey: KEY,
      account: {
        name: 'alice',
        owner: { weight_threshold: 1, key_auths: [[KEY, 1]], account_auths: [] },
        active: { weight_threshold: 1, key_auths: [], account_auths: [] },
        posting: { weight_threshold: 1, key_auths: [], account_auths: [] }
      },
      keyReferences: [{ key: KEY, accounts: ['alice', 'bob'], reused: true }]
    })

    expect(warnings.map(item => item.id)).toEqual(['account-key-reuse', 'key-references'])
  })

  it('returns no warnings for an independent key', () => {
    expect(witnessSigningKeyWarnings({
      publicKey: KEY,
      account: null,
      keyReferences: [{ key: KEY, accounts: [], reused: false }]
    })).toEqual([])
  })
})

describe('createAccountKeySet', () => {
  it('generates a password-derived full key set', async () => {
    const keys = {
      privateKeys: { owner: '5Jowner', active: '5Jactive', posting: '5Jposting', memo: '5Jmemo' },
      publicKeys: { owner: KEY, active: KEY_B, posting: KEY, memo: KEY_B },
      owner: { weight_threshold: 1, key_auths: [[KEY, 1]], account_auths: [] },
      active: { weight_threshold: 1, key_auths: [[KEY_B, 1]], account_auths: [] },
      posting: { weight_threshold: 1, key_auths: [[KEY, 1]], account_auths: [] },
      memo_key: KEY_B
    }
    const result = await createAccountKeySet('alice', {
      password: 'Ptest',
      keyFactory: async (name, password) => {
        expect(name).toBe('alice')
        expect(password).toBe('Ptest')
        return keys
      }
    })

    expect(result.username).toBe('alice')
    expect(result.password).toBe('Ptest')
    expect(result.privateKeys.owner).toBe('5Jowner')
    expect(result.memoKey).toBe(KEY_B)
  })
})
