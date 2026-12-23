import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  apiGetAccounts: vi.fn(),
  apiGetGlobalProps: vi.fn(),
  apiBroadcastTransaction: vi.fn(),
  apiGetTransaction: vi.fn()
}))

vi.mock('src/services/api', () => api)
import {
  DEFAULT_TREASURY_CHAIN_ID,
  MAX_TREASURY_OPERATIONS,
  MAX_TREASURY_PACKET_BYTES,
  TREASURY_PACKET_PREFIX,
  TREASURY_REQUEST_FORMAT,
  TREASURY_REQUEST_VERSION,
  authorityStillMatches,
  computeTreasuryDigest,
  createTreasuryRequest,
  createTreasuryTransactionRequest,
  decodeTreasuryRequest,
  encodeTreasuryRequest,
  prepareTreasuryBroadcast,
  signTreasuryRequest,
  snapshotAuthority,
  validateTreasuryRequestShape,
  verifyTreasuryRequest
} from '../../src/services/wallet/treasuryDesk'

const { default: TreasuryPage } = await import('../../src/pages/treasury.vue')

const NOW = 1700000000000
const EXPIRY = NOW + 60 * 60 * 1000
const TX_TTL_MS = 30 * 60 * 1000
const GLOBAL_PROPS = {
  head_block_number: 10,
  head_block_id: '0000000a5f5e4d3c2b1a09182736455463728190',
  time: '2023-11-14T22:13:20'
}

let wif1
let wif2
let wif3
let pub1
let pub2
let pub3

beforeAll(async () => {
  const { PrivateKey } = await import('hive-tx')
  const first = PrivateKey.randomKey()
  const second = PrivateKey.randomKey()
  const third = PrivateKey.randomKey()
  wif1 = first.toString()
  wif2 = second.toString()
  wif3 = third.toString()
  pub1 = first.createPublic().toString()
  pub2 = second.createPublic().toString()
  pub3 = third.createPublic().toString()
})

function makeAuthority (keys = [[pub1, 1], [pub2, 1]], threshold = 2, accounts = []) {
  return {
    weight_threshold: threshold,
    key_auths: keys.map(row => [...row]),
    account_auths: accounts.map(row => [...row])
  }
}

function transfer (amount = '1.000 HIVE', to = 'bob') {
  return ['transfer', { from: 'alice', to, amount, memo: 'Invoice 1042' }]
}

function makeRequest (overrides = {}) {
  const authority = overrides.authority || makeAuthority()
  return createTreasuryRequest({
    account: 'alice',
    title: 'Pay invoice',
    description: 'Invoice 1042 for design work',
    operations: [transfer()],
    keyType: 'active',
    authority,
    threshold: authority.weight_threshold,
    createdAt: NOW,
    expiresAt: EXPIRY,
    id: 'req-00000001',
    ...overrides
  })
}

async function makeTransactionRequest (overrides = {}) {
  const authority = overrides.authority || makeAuthority()
  return createTreasuryTransactionRequest({
    account: 'alice',
    title: 'Pay invoice',
    description: 'Invoice 1042 for design work',
    operations: [transfer()],
    keyType: 'active',
    authority,
    threshold: authority.weight_threshold,
    globalProps: GLOBAL_PROPS,
    expirationMs: TX_TTL_MS,
    createdAt: NOW,
    now: NOW,
    id: 'req-tx-0001',
    ...overrides
  })
}

function freshAccountFor (request, overrides = {}) {
  return {
    name: request.account,
    active: {
      weight_threshold: request.authoritySnapshot.weight_threshold,
      key_auths: request.authoritySnapshot.key_auths.map(row => [...row]),
      account_auths: request.authoritySnapshot.account_auths.map(row => [...row])
    },
    ...overrides
  }
}

describe('createTreasuryRequest', () => {
  it('creates a versioned request with a snapshotted authority and exact digest', () => {
    const rawAuthority = makeAuthority([[pub2, 3], [pub1, 1]], 2, [['carol', 2]])
    const request = makeRequest({ authority: rawAuthority, threshold: 2 })

    expect(request.format).toBe(TREASURY_REQUEST_FORMAT)
    expect(request.version).toBe(TREASURY_REQUEST_VERSION)
    expect(request.account).toBe('alice')
    expect(request.keyType).toBe('active')
    expect(request.chainId).toBe(DEFAULT_TREASURY_CHAIN_ID)
    expect(request.operations).toEqual([transfer()])
    expect(request.threshold).toBe(2)
    expect(request.createdAt).toBe(NOW)
    expect(request.expiresAt).toBe(EXPIRY)
    expect(request.signatures).toEqual([])
    expect(request.digest).toMatch(/^[0-9a-f]{64}$/)
    expect(request.digest).toBe(computeTreasuryDigest(request))

    expect(request.authoritySnapshot.weight_threshold).toBe(2)
    expect(request.authoritySnapshot.key_auths).toEqual(
      [[pub1, 1], [pub2, 3]].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    )
    expect(request.authoritySnapshot.account_auths).toEqual([['carol', 2]])
    expect(JSON.stringify(request)).not.toContain('private')
  })

  it('normalizes the account name and accepts @ prefixes', () => {
    const request = makeRequest({ account: '@Alice', operations: [['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }]] })
    expect(request.account).toBe('alice')
  })

  it('rejects an authority that cannot satisfy its own threshold', () => {
    expect(() => makeRequest({ authority: makeAuthority([[pub1, 1]], 2) })).toThrow(/cannot be met by a total weight/i)
  })

  it('rejects a threshold that does not match the authority snapshot', () => {
    expect(() => makeRequest({ threshold: 1 })).toThrow(/threshold must match/i)
  })

  it('rejects malformed, empty and over-cap operation batches', () => {
    expect(() => makeRequest({ operations: [] })).toThrow(/operation/i)
    expect(() => makeRequest({ operations: 'not-an-array' })).toThrow(/operation/i)
    expect(() => makeRequest({ operations: [['transfer']] })).toThrow(/operation/i)
    expect(() => makeRequest({ operations: [[123, {}]] })).toThrow(/operation/i)
    const tooMany = Array.from({ length: MAX_TREASURY_OPERATIONS + 1 }, () => transfer())
    expect(() => makeRequest({ operations: tooMany })).toThrow(/at most|too many/i)
  })

  it('rejects malformed authority snapshots', () => {
    expect(() => makeRequest({ authority: { weight_threshold: 0, key_auths: [], account_auths: [] } })).toThrow()
    expect(() => makeRequest({ authority: { weight_threshold: 1, key_auths: [['not-a-key', 1]], account_auths: [] } })).toThrow()
    expect(() => makeRequest({ authority: { weight_threshold: 1, key_auths: [[pub1, 0]], account_auths: [] } })).toThrow()
  })

  it('rejects expiry that is not after creation', () => {
    expect(() => makeRequest({ expiresAt: NOW })).toThrow(/after createdAt/i)
    expect(() => makeRequest({ expiresAt: NOW - 1 })).toThrow(/after createdAt/i)
  })

  it('rejects authority-changing operations by default', () => {
    const proposed = makeAuthority([[pub1, 1]], 1)
    const update = ['account_update', { account: 'alice', active: proposed }]
    expect(() => makeRequest({ operations: [update] })).toThrow(/allowAuthorityChange/i)
    expect(() => makeRequest({ operations: [['account_update2', { account: 'alice', memo_key: pub1 }]] })).toThrow(/allowAuthorityChange/i)
    const metadata = ['account_update2', { account: 'alice', json_metadata: '{"note":"benign"}' }]
    expect(makeRequest({ operations: [metadata] }).operations).toEqual([
      ['account_update2', { account: 'alice', json_metadata: '{"note":"benign"}', extensions: [] }]
    ])
  })

  it('allows reviewed authority changes with allowAuthorityChange and enforces permission rules', () => {
    const proposed = makeAuthority([[pub1, 1]], 1)
    const update = ['account_update', { account: 'alice', active: proposed }]
    const currentAccount = {
      name: 'alice',
      active: makeAuthority()
    }
    const request = makeRequest({
      operations: [update],
      allowAuthorityChange: true,
      currentAccount
    })
    expect(request.operations).toEqual([update])

    const ownerUpdate = ['account_update', { account: 'alice', owner: proposed }]
    expect(() => makeRequest({
      operations: [ownerUpdate],
      keyType: 'active',
      allowAuthorityChange: true
    })).toThrow(/owner authority/i)

    expect(() => makeRequest({
      operations: [['account_update', { account: 'bob', active: proposed }]],
      allowAuthorityChange: true
    })).toThrow(/must target the treasury account/i)
  })

  it('rejects requests that do not fit the portable packet cap', () => {
    expect(() => makeRequest({
      description: 'x'.repeat(MAX_TREASURY_PACKET_BYTES)
    })).toThrow()
  })

  it('includes expiry, chain id and operation changes in the digest', () => {
    const base = makeRequest()
    const otherExpiry = makeRequest({ expiresAt: EXPIRY + 1000 })
    const otherChain = makeRequest({ chainId: 'f'.repeat(64) })
    const otherOperations = makeRequest({ operations: [transfer('2.000 HIVE')] })
    const otherId = makeRequest({ id: 'req-00000002' })
    expect(otherExpiry.digest).not.toBe(base.digest)
    expect(otherChain.digest).not.toBe(base.digest)
    expect(otherOperations.digest).not.toBe(base.digest)
    expect(otherId.digest).not.toBe(base.digest)
    expect(base.digest).toBe(makeRequest().digest)
  })
})

describe('portable treasury packets', () => {
  it('round-trips a request through the strict base64url prefix', () => {
    const request = makeRequest()
    const code = encodeTreasuryRequest(request)
    expect(code.startsWith(TREASURY_PACKET_PREFIX)).toBe(true)
    const payload = code.slice(TREASURY_PACKET_PREFIX.length)
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(payload).not.toMatch(/[+/=]/)

    const decoded = decodeTreasuryRequest(code, { now: NOW })
    expect(decoded).toEqual(request)
    expect(code).toBe(encodeTreasuryRequest(decoded))
  })

  it('rejects a missing prefix, wrong version, non-base64url payload and invalid JSON', () => {
    const code = encodeTreasuryRequest(makeRequest())
    const payload = code.slice(TREASURY_PACKET_PREFIX.length)
    expect(() => decodeTreasuryRequest(payload, { now: NOW })).toThrow(/must start with/i)
    expect(() => decodeTreasuryRequest('HIVE-TREASURY-2.' + payload, { now: NOW })).toThrow(/HIVE-TREASURY-1/)
    expect(() => decodeTreasuryRequest('HIVE-TREASURY-1.abc+def', { now: NOW })).toThrow(/base64url/i)
    expect(() => decodeTreasuryRequest('HIVE-TREASURY-1.' + Buffer.from('not json').toString('base64url'), { now: NOW })).toThrow(/not valid JSON/i)
  })

  it('enforces the packet size cap on encode and decode', () => {
    const request = makeRequest()
    const big = {
      ...request,
      operations: [['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: 'x'.repeat(MAX_TREASURY_PACKET_BYTES + 100) }]]
    }
    big.digest = computeTreasuryDigest(big)
    expect(() => encodeTreasuryRequest(big)).toThrow(/too large/i)

    const oversized = TREASURY_PACKET_PREFIX + 'A'.repeat(Math.ceil((MAX_TREASURY_PACKET_BYTES * 4) / 3) + 100)
    expect(() => decodeTreasuryRequest(oversized, { now: NOW })).toThrow(/too large/i)
  })

  it('checks expiry by default and allows an explicit override', () => {
    const request = makeRequest({ expiresAt: NOW + 1000 })
    const code = encodeTreasuryRequest(request)
    expect(() => decodeTreasuryRequest(code, { now: NOW + 1000 })).toThrow(/expired/i)
    expect(decodeTreasuryRequest(code, { now: NOW + 999 }).id).toBe(request.id)
    expect(decodeTreasuryRequest(code, { now: EXPIRY + 999999, allowExpired: true }).id).toBe(request.id)
    expect(decodeTreasuryRequest(code, { now: EXPIRY + 999999, checkExpiry: false }).id).toBe(request.id)
  })

  it('validates signature fields and rejects unknown fields', () => {
    const request = makeRequest()
    const withPrivateKey = { ...request, privateKey: 'should-never-be-serialized' }
    expect(() => encodeTreasuryRequest(withPrivateKey)).toThrow(/Unsupported treasury request field/i)

    const badSignature = {
      ...request,
      signatures: [{
        signer: 'alice',
        publicKey: pub1,
        signature: 'not-a-signature',
        signedAt: NOW
      }]
    }
    expect(() => encodeTreasuryRequest(badSignature)).toThrow(/130 hexadecimal/i)

    const extraSignatureField = {
      ...request,
      signatures: [{
        signer: 'alice',
        publicKey: pub1,
        signature: 'a'.repeat(130),
        signedAt: NOW,
        privateKey: 'leak'
      }]
    }
    expect(() => encodeTreasuryRequest(extraSignatureField)).toThrow(/unsupported fields/i)
  })

  it('exposes a strict shape validator that checks the digest', () => {
    const request = makeRequest()
    expect(validateTreasuryRequestShape(request).digest).toBe(request.digest)
    expect(() => validateTreasuryRequestShape({ ...request, digest: '0'.repeat(64) })).toThrow(/changed after its digest/i)
    expect(() => validateTreasuryRequestShape({ ...request, format: 'other' })).toThrow(/not a Banksia treasury request/i)
  })
})

describe('partial signatures and verification', () => {
  it('refuses to meet a threshold with fewer signatures and reports missing weight', async () => {
    const request = makeRequest()
    const result = await verifyTreasuryRequest(request, { now: NOW })
    expect(result.valid).toBe(false)
    expect(result.met).toBe(false)
    expect(result.weight).toBe(0)
    expect(result.threshold).toBe(2)
    expect(result.missingWeight).toBe(2)
    expect(result.signers).toEqual([])
    expect(result.errors.join(' ')).toMatch(/0 of 2/)
  })

  it('signs the exact digest, recovers the public key and verifies', async () => {
    const request = makeRequest()
    const signed = await signTreasuryRequest({
      request,
      account: 'alice',
      keyType: 'active',
      privateKey: wif1,
      publicKey: pub1,
      signedAt: NOW + 50
    })

    expect(signed.signatures).toHaveLength(1)
    const [signature] = signed.signatures
    expect(Object.keys(signature).sort()).toEqual(['publicKey', 'signature', 'signedAt', 'signer'])
    expect(signature.signer).toBe('alice')
    expect(signature.publicKey).toBe(pub1)
    expect(signature.signature).toMatch(/^[0-9a-f]{130}$/)
    expect(signature.signedAt).toBe(NOW + 50)
    expect(JSON.stringify(signed)).not.toContain(wif1)
    expect(JSON.stringify(signed)).not.toContain('privateKey')
    expect(signed.digest).toBe(request.digest)

    const first = await verifyTreasuryRequest(signed, { now: NOW })
    expect(first.valid).toBe(false)
    expect(first.met).toBe(false)
    expect(first.weight).toBe(1)
    expect(first.missingWeight).toBe(1)
    expect(first.signers).toEqual([{
      signer: 'alice',
      publicKey: pub1,
      weight: 1,
      matched: true,
      verified: true
    }])
    expect(first.signers[0].verified).toBe(true)

    const second = await signTreasuryRequest({ request: signed, account: 'alice', privateKey: wif2 })
    const verified = await verifyTreasuryRequest(second, { now: NOW })
    expect(verified.valid).toBe(true)
    expect(verified.met).toBe(true)
    expect(verified.weight).toBe(2)
    expect(verified.missingWeight).toBe(0)
    expect(verified.errors).toEqual([])
    expect(verified.signers.map(row => row.publicKey)).toEqual([pub1, pub2])
    expect(verified.signers.every(row => row.verified && row.matched)).toBe(true)
  })

  it('rejects duplicate signer public keys, even when submitted under another account', async () => {
    const request = makeRequest()
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    await expect(signTreasuryRequest({ request: signed, privateKey: wif1 })).rejects.toThrow(/already signed/i)
    await expect(signTreasuryRequest({ request: signed, account: 'bob', privateKey: wif1 })).rejects.toThrow(/already signed/i)
  })

  it('rejects mismatched public keys, wrong key types and invalid WIFs', async () => {
    const request = makeRequest()
    await expect(signTreasuryRequest({ request, privateKey: wif1, publicKey: pub2 })).rejects.toThrow(/does not match/i)
    await expect(signTreasuryRequest({ request, privateKey: wif1, keyType: 'posting' })).rejects.toThrow(/must match the request keyType/i)
    await expect(signTreasuryRequest({ request, privateKey: 'not-a-wif' })).rejects.toThrow(/valid Hive WIF/i)
    await expect(signTreasuryRequest({ request, privateKey: '' })).rejects.toThrow(/private key is required/i)
  })

  it('does not accept signatures made for a different digest', async () => {
    const first = makeRequest()
    const second = makeRequest({ expiresAt: EXPIRY + 5000 })
    const signed = await signTreasuryRequest({ request: first, privateKey: wif1 })
    const stolen = { ...second, signatures: signed.signatures }
    const result = await verifyTreasuryRequest(stolen, { now: NOW })
    expect(result.valid).toBe(false)
    expect(result.weight).toBe(0)
    expect(result.met).toBe(false)
    expect(result.signers[0].verified).toBe(false)
  })

  it('fails verification when digest, operations or authority snapshot are tampered with', async () => {
    const request = makeRequest()
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })

    const tamperedDigest = { ...signed, digest: 'f'.repeat(64) }
    const digestResult = await verifyTreasuryRequest(tamperedDigest, { now: NOW })
    expect(digestResult.valid).toBe(false)
    expect(digestResult.errors.join(' ')).toMatch(/digest/i)

    const tamperedOperations = { ...signed, operations: [transfer('99.000 HIVE')] }
    const operationsResult = await verifyTreasuryRequest(tamperedOperations, { now: NOW })
    expect(operationsResult.valid).toBe(false)
    expect(operationsResult.errors.join(' ')).toMatch(/digest/i)

    const tamperedAuthority = {
      ...signed,
      authoritySnapshot: {
        ...signed.authoritySnapshot,
        key_auths: signed.authoritySnapshot.key_auths.map(([key, weight]) => [key, weight + 10])
      }
    }
    const authorityResult = await verifyTreasuryRequest(tamperedAuthority, { now: NOW })
    expect(authorityResult.valid).toBe(false)
    expect(authorityResult.errors.join(' ')).toMatch(/digest/i)
  })

  it('rejects a corrupted signature during cryptographic verification', async () => {
    const request = makeRequest()
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const signature = signed.signatures[0].signature
    const flipped = (signature[0] === '0' ? '1' : '0') + signature.slice(1)
    const corrupted = {
      ...signed,
      signatures: [{ ...signed.signatures[0], signature: flipped }]
    }
    const result = await verifyTreasuryRequest(corrupted, { now: NOW })
    expect(result.valid).toBe(false)
    expect(result.met).toBe(false)
    expect(result.weight).toBe(0)
    expect(result.signers[0].verified).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('treats an expired request as invalid even with enough signatures', async () => {
    const request = makeRequest({ expiresAt: NOW + 100 })
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, privateKey: wif2 })
    const atBoundary = await verifyTreasuryRequest(complete, { now: NOW + 100 })
    expect(atBoundary.expired).toBe(true)
    expect(atBoundary.valid).toBe(false)
    expect(atBoundary.met).toBe(true)
    expect(atBoundary.errors.join(' ')).toMatch(/expired/i)
  })

  it('uses key_auths weights and reports when their sum does not reach the threshold', async () => {
    const authority = makeAuthority([[pub1, 2], [pub2, 1]], 3)
    const request = makeRequest({ authority, threshold: 3 })

    const first = await signTreasuryRequest({ request, privateKey: wif1 })
    const partial = await verifyTreasuryRequest(first, { now: NOW })
    expect(partial.weight).toBe(2)
    expect(partial.threshold).toBe(3)
    expect(partial.missingWeight).toBe(1)
    expect(partial.met).toBe(false)
    expect(partial.valid).toBe(false)
    expect(partial.signers[0]).toMatchObject({ publicKey: pub1, weight: 2, matched: true, verified: true })

    const complete = await signTreasuryRequest({ request: first, privateKey: wif2 })
    const verified = await verifyTreasuryRequest(complete, { now: NOW })
    expect(verified.weight).toBe(3)
    expect(verified.met).toBe(true)
    expect(verified.valid).toBe(true)
    expect(verified.missingWeight).toBe(0)
  })

  it('counts account_auths weight only when delegated authority is proven by supplied signers', async () => {
    const authority = makeAuthority([[pub1, 1]], 3, [['bob', 2]])
    const request = makeRequest({ authority, threshold: 3 })
    const signedByAlice = await signTreasuryRequest({ request, privateKey: wif1 })

    const unresolved = await verifyTreasuryRequest(signedByAlice, { now: NOW })
    expect(unresolved.weight).toBe(1)
    expect(unresolved.met).toBe(false)
    expect(unresolved.valid).toBe(false)
    expect(unresolved.missingWeight).toBe(2)
    expect(unresolved.unresolvedAccounts).toEqual(['bob'])
    expect(unresolved.errors.join(' ')).toMatch(/Account authority for @bob/)

    const bobAuthority = {
      bob: {
        weight_threshold: 1,
        key_auths: [[pub3, 1]],
        account_auths: []
      }
    }
    const alicePlusBob = await signTreasuryRequest({ request: signedByAlice, account: 'bob', privateKey: wif3 })
    const proven = await verifyTreasuryRequest(alicePlusBob, {
      now: NOW,
      accountAuthorities: bobAuthority
    })
    expect(proven.weight).toBe(3)
    expect(proven.met).toBe(true)
    expect(proven.valid).toBe(true)
    expect(proven.missingWeight).toBe(0)
    expect(proven.unresolvedAccounts).toEqual([])
    expect(proven.accountAuths).toEqual([{ account: 'bob', weight: 2, satisfied: true }])

    const aliceWithBobAuthorityButNoBobSignature = await verifyTreasuryRequest(signedByAlice, {
      now: NOW,
      accountAuthorities: bobAuthority
    })
    expect(aliceWithBobAuthorityButNoBobSignature.weight).toBe(1)
    expect(aliceWithBobAuthorityButNoBobSignature.met).toBe(false)
    expect(aliceWithBobAuthorityButNoBobSignature.unresolvedAccounts).toEqual(['bob'])
  })

  it('does not count account_auths weight when no delegated authority is supplied', async () => {
    const authority = makeAuthority([[pub1, 2]], 2, [['carol', 1]])
    const request = makeRequest({ authority, threshold: 2 })
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const result = await verifyTreasuryRequest(signed, { now: NOW })
    expect(result.weight).toBe(2)
    expect(result.met).toBe(true)
    expect(result.valid).toBe(true)
    expect(result.unresolvedAccounts).toEqual(['carol'])
    expect(result.warnings.join(' ')).toMatch(/@carol/)
  })
})

describe('TAPOS transaction requests', () => {
  it('builds a real TAPOS transaction whose digest and txId match hive-tx', async () => {
    const request = await makeTransactionRequest()
    expect(request.transaction).toEqual({
      expiration: '2023-11-14T22:43:20',
      extensions: [],
      operations: [transfer()],
      ref_block_num: 10,
      ref_block_prefix: expect.any(Number),
      signatures: []
    })
    expect(request.expiresAt).toBe(NOW + TX_TTL_MS)
    const { Transaction } = await import('hive-tx')
    const computed = new Transaction({ transaction: request.transaction }).digest()
    const digestHex = Array.from(computed.digest, byte => byte.toString(16).padStart(2, '0')).join('')
    expect(request.digest).toBe(digestHex)
    expect(request.txId).toBe(computed.txId.toLowerCase())
    expect(computeTreasuryDigest(request)).toBe(digestHex)

    let decoded
    expect(() => { decoded = decodeTreasuryRequest(encodeTreasuryRequest(request), { now: NOW }) }).not.toThrow()
    expect(decoded.transaction).toEqual(request.transaction)
    expect(decoded.txId).toBe(request.txId)
  })

  it('rejects tampered transaction operations, expiration, ref block, digest and txId', async () => {
    const request = await makeTransactionRequest()
    expect(() => validateTreasuryRequestShape({
      ...request,
      transaction: { ...request.transaction, operations: [transfer('2.000 HIVE')] }
    }, { now: NOW })).toThrow(/operations do not match/i)
    expect(() => validateTreasuryRequestShape({
      ...request,
      transaction: { ...request.transaction, expiration: '2023-11-14T23:43:20' }
    }, { now: NOW })).toThrow(/digest does not match|transaction id/i)
    expect(() => validateTreasuryRequestShape({
      ...request,
      transaction: { ...request.transaction, ref_block_prefix: request.transaction.ref_block_prefix + 1 }
    }, { now: NOW })).toThrow(/digest does not match|transaction id/i)
    expect(() => validateTreasuryRequestShape({
      ...request,
      operations: [transfer('3.000 HIVE')]
    }, { now: NOW })).toThrow(/operations do not match/i)
    expect(() => validateTreasuryRequestShape({
      ...request,
      digest: '0'.repeat(64)
    }, { now: NOW })).toThrow(/digest does not match/i)
    expect(() => validateTreasuryRequestShape({
      ...request,
      txId: 'f'.repeat(40)
    }, { now: NOW })).toThrow(/transaction id does not match/i)
    expect(() => validateTreasuryRequestShape({
      ...request,
      transaction: { ...request.transaction, signatures: ['ab'.repeat(65)] }
    }, { now: NOW })).toThrow(/unsigned/i)
    expect(() => encodeTreasuryRequest({
      ...request,
      transaction: { ...request.transaction, operations: [transfer('4.000 HIVE')] }
    })).toThrow(/operations do not match/i)
  })

  it('signs and recovers signatures against the exact transaction digest', async () => {
    const request = await makeTransactionRequest()
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, privateKey: wif2 })
    const verification = await verifyTreasuryRequest(complete, { now: NOW })
    expect(verification.valid).toBe(true)
    expect(verification.met).toBe(true)
    expect(verification.signers.map(signer => signer.publicKey).sort()).toEqual([pub1, pub2].sort())

    const { Signature } = await import('hive-tx')
    const digestBytes = Uint8Array.from(complete.digest.match(/../g).map(byte => parseInt(byte, 16)))
    const recovered = complete.signatures.map(entry => Signature.from(entry.signature).getPublicKey(digestBytes).toString())
    expect(recovered.sort()).toEqual([pub1, pub2].sort())
  })

  it('prepares a signed transaction with all collected signatures and rejects legacy requests', async () => {
    const request = await makeTransactionRequest()
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, privateKey: wif2 })
    const fresh = freshAccountFor(request)
    const ready = await prepareTreasuryBroadcast({ request: complete, freshAccount: fresh, now: NOW })
    expect(ready.ok).toBe(true)
    expect(ready.errors).toEqual([])
    expect(ready.txId).toBe(request.txId)
    expect(ready.transaction).toEqual({
      ...request.transaction,
      signatures: complete.signatures.map(entry => entry.signature)
    })

    const legacy = makeRequest()
    const legacySigned = await signTreasuryRequest({ request: legacy, privateKey: wif1 })
    const legacyComplete = await signTreasuryRequest({ request: legacySigned, privateKey: wif2 })
    const blocked = await prepareTreasuryBroadcast({
      request: legacyComplete,
      freshAccount: freshAccountFor(legacy),
      now: NOW
    })
    expect(blocked.ok).toBe(false)
    expect(blocked.txId).toBeNull()
    expect(blocked.transaction).toBeNull()
    expect(blocked.errors.join(' ')).toMatch(/legacy.*no TAPOS transaction|cannot be broadcast/i)
  })

  it('blocks a transaction request whose TAPOS expiration has passed even if request expiry has not', async () => {
    const request = await makeTransactionRequest({ expiresAt: NOW + 2 * 60 * 60 * 1000 })
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, privateKey: wif2 })
    const prep = await prepareTreasuryBroadcast({
      request: complete,
      freshAccount: freshAccountFor(request),
      now: NOW + TX_TTL_MS + 1
    })
    expect(prep.ok).toBe(false)
    expect(prep.errors.join(' ')).toMatch(/transaction has expired/i)
  })
})

describe('fresh authority checks and broadcast preparation', () => {
  it('compares the signed snapshot with the fresh permission', () => {
    const request = makeRequest()
    const fresh = freshAccountFor(request)
    expect(authorityStillMatches(request, fresh)).toBe(true)
    expect(authorityStillMatches(request, freshAccountFor(request, { name: 'bob' }))).toBe(false)
    expect(authorityStillMatches(request, { name: 'alice', posting: fresh.active })).toBe(false)
    expect(authorityStillMatches(request, {
      name: 'alice',
      active: { ...fresh.active, weight_threshold: 1 }
    })).toBe(false)
    expect(authorityStillMatches(request, {
      name: 'alice',
      active: { ...fresh.active, key_auths: [[pub1, 2], [pub2, 1]] }
    })).toBe(false)
    expect(authorityStillMatches(request, {
      name: 'alice',
      active: { ...fresh.active, account_auths: [['carol', 1]] }
    })).toBe(false)
    expect(authorityStillMatches(request, { name: 'alice' })).toBe(false)
    expect(authorityStillMatches(request, null)).toBe(false)
  })

  it('prepares broadcast only when signatures are met, unexpired and authority still matches', async () => {
    const request = await makeTransactionRequest()
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, privateKey: wif2 })
    const fresh = freshAccountFor(request)

    const insufficient = await prepareTreasuryBroadcast({ request: signed, freshAccount: fresh, now: NOW })
    expect(insufficient.ok).toBe(false)
    expect(insufficient.operations).toEqual([])
    expect(insufficient.weight).toBe(1)
    expect(insufficient.errors.join(' ')).toMatch(/threshold|Signatures/i)

    const ready = await prepareTreasuryBroadcast({ request: complete, freshAccount: fresh, now: NOW })
    expect(ready.ok).toBe(true)
    expect(ready.errors).toEqual([])
    expect(ready.weight).toBe(2)
    expect(ready.threshold).toBe(2)
    expect(ready.operations).toEqual(request.operations)
    expect(ready.txId).toBe(request.txId)
    expect(ready.transaction.signatures).toHaveLength(2)

    const changed = await prepareTreasuryBroadcast({
      request: complete,
      freshAccount: {
        name: 'alice',
        active: { ...fresh.active, key_auths: [[pub1, 1], [pub3, 1]] }
      },
      now: NOW
    })
    expect(changed.ok).toBe(false)
    expect(changed.operations).toEqual([])
    expect(changed.errors.join(' ')).toMatch(/authority changed/i)

    const missingFresh = await prepareTreasuryBroadcast({ request: complete, freshAccount: null, now: NOW })
    expect(missingFresh.ok).toBe(false)
    expect(missingFresh.errors.join(' ')).toMatch(/fresh on-chain account/i)

    const expired = await prepareTreasuryBroadcast({ request: complete, freshAccount: fresh, now: EXPIRY + 1 })
    expect(expired.ok).toBe(false)
    expect(expired.operations).toEqual([])
    expect(expired.errors.join(' ')).toMatch(/expired/i)
  })

  it('accounts for account_auths when preparing broadcast', async () => {
    const authority = makeAuthority([[pub1, 1]], 3, [['bob', 2]])
    const request = await makeTransactionRequest({ authority, threshold: 3 })
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, account: 'bob', privateKey: wif3 })
    const fresh = freshAccountFor(request)

    const withoutProof = await prepareTreasuryBroadcast({ request: complete, freshAccount: fresh, now: NOW })
    expect(withoutProof.ok).toBe(false)
    expect(withoutProof.weight).toBe(1)

    const withProof = await prepareTreasuryBroadcast({
      request: complete,
      freshAccount: fresh,
      now: NOW,
      accountAuthorities: {
        bob: { weight_threshold: 1, key_auths: [[pub3, 1]], account_auths: [] }
      }
    })
    expect(withProof.ok).toBe(true)
    expect(withProof.weight).toBe(3)
  })
})

function treasuryPageContext (overrides = {}) {
  const ctx = {
    ...TreasuryPage.data(),
    $q: { notify: vi.fn() },
    $nextTick: fn => { if (typeof fn === 'function') fn() },
    ...overrides
  }
  for (const [name, method] of Object.entries(TreasuryPage.methods)) {
    if (ctx[name] === undefined) ctx[name] = method.bind(ctx)
  }
  for (const name of ['portableCode', 'operationsPreview', 'verificationRatio', 'canBroadcast']) {
    Object.defineProperty(ctx, name, {
      configurable: true,
      get: () => TreasuryPage.computed[name].call(ctx)
    })
  }
  return ctx
}

function chainAccount (authority = makeAuthority()) {
  return {
    name: 'alice',
    active: {
      ...authority,
      key_auths: authority.key_auths.map(row => [...row]),
      account_auths: authority.account_auths.map(row => [...row])
    }
  }
}

describe('treasury desk page', () => {
  beforeEach(() => {
    api.apiGetAccounts.mockReset()
    api.apiGetGlobalProps.mockReset()
    api.apiBroadcastTransaction.mockReset()
    api.apiGetTransaction.mockReset()
    api.apiGetTransaction.mockResolvedValue(null)
    localStorage.clear()
  })

  it('creates, signs, verifies and gates broadcast through fresh authority review', async () => {
    api.apiGetAccounts.mockResolvedValue([chainAccount()])
    api.apiGetGlobalProps.mockResolvedValue({
      ...GLOBAL_PROPS,
      time: new Date().toISOString().slice(0, 19)
    })
    const ctx = treasuryPageContext()
    ctx.form.account = 'alice'
    ctx.form.title = 'Pay invoice'
    ctx.form.description = 'Invoice 1042'
    ctx.form.operationMode = 'json'
    ctx.form.operationsJson = JSON.stringify([transfer()])
    ctx.form.expiryMs = 60 * 60 * 1000

    await ctx.createRequest()
    expect(ctx.createError).toBe('')
    expect(ctx.authorityPreview.satisfied).toBe(true)
    expect(ctx.activeRequest.format).toBe(TREASURY_REQUEST_FORMAT)
    expect(ctx.portableCode.startsWith(TREASURY_PACKET_PREFIX)).toBe(true)
    expect(ctx.verification.met).toBe(false)
    expect(localStorage.getItem('banksia.treasury.requests.v1')).toContain('Pay invoice')

    ctx.sign.account = 'alice'
    ctx.sign.privateKey = wif1
    await ctx.signRequest()
    expect(ctx.signError).toBe('')
    expect(ctx.sign.privateKey).toBe('')
    expect(ctx.activeRequest.signatures).toHaveLength(1)
    expect(ctx.verification.weight).toBe(1)
    expect(ctx.verification.met).toBe(false)

    ctx.sign.account = 'alice'
    ctx.sign.privateKey = wif2
    await ctx.signRequest()
    expect(ctx.signError).toBe('')
    expect(ctx.verification.met).toBe(true)
    expect(ctx.verification.weight).toBe(2)
    expect(localStorage.getItem('banksia.treasury.requests.v1')).not.toContain(wif1)
    expect(localStorage.getItem('banksia.treasury.requests.v1')).not.toContain(wif2)

    await ctx.checkFreshAuthority()
    expect(ctx.freshError).toBe('')
    expect(ctx.broadcastPrep.ok).toBe(true)
    expect(ctx.broadcastPrep.txId).toBe(ctx.activeRequest.txId)
    expect(ctx.canBroadcast).toBe(false)
    ctx.broadcastConfirmed = true
    expect(ctx.canBroadcast).toBe(true)

    api.apiBroadcastTransaction.mockResolvedValue({ id: ctx.activeRequest.txId })
    await ctx.broadcastTreasuryRequest()
    expect(ctx.broadcastError).toBe('')
    expect(ctx.broadcastResult).toContain(ctx.activeRequest.txId)
    expect(api.apiBroadcastTransaction).toHaveBeenCalledTimes(1)
    const sent = api.apiBroadcastTransaction.mock.calls[0][0]
    expect(sent.operations).toEqual([transfer()])
    expect(sent.signatures).toEqual(ctx.activeRequest.signatures.map(entry => entry.signature))
    expect(sent.ref_block_num).toBe(10)
    expect(ctx.activeRequest.signatures).toHaveLength(2)
    expect(api.apiGetTransaction).toHaveBeenCalledWith(ctx.activeRequest.txId)
    expect(api.apiGetAccounts).toHaveBeenCalledWith(['alice'])
    expect(localStorage.getItem('banksia.treasury.requests.v1')).not.toContain(wif1)
    expect(localStorage.getItem('banksia.treasury.requests.v1')).not.toContain(wif2)
  })

  it('fetches delegated account authorities and counts their weight only when satisfied', async () => {
    const aliceAuthority = makeAuthority([[pub1, 1]], 3, [['bob', 2]])
    const bobAuthority = makeAuthority([[pub2, 1]], 1, [])
    const alice = {
      name: 'alice',
      active: {
        weight_threshold: aliceAuthority.weight_threshold,
        key_auths: aliceAuthority.key_auths.map(row => [...row]),
        account_auths: aliceAuthority.account_auths.map(row => [...row])
      }
    }
    const bob = {
      name: 'bob',
      active: {
        weight_threshold: bobAuthority.weight_threshold,
        key_auths: bobAuthority.key_auths.map(row => [...row]),
        account_auths: []
      }
    }
    api.apiGetAccounts.mockImplementation(async names => names.map(name => {
      if (name === 'alice') return alice
      if (name === 'bob') return bob
      return null
    }))
    api.apiGetGlobalProps.mockResolvedValue({
      ...GLOBAL_PROPS,
      time: new Date().toISOString().slice(0, 19)
    })
    const ctx = treasuryPageContext()
    ctx.form.account = 'alice'
    ctx.form.title = 'Delegated active'
    ctx.form.operationMode = 'json'
    ctx.form.operationsJson = JSON.stringify([transfer()])
    ctx.form.expiryMs = 60 * 60 * 1000

    await ctx.createRequest()
    expect(ctx.createError).toBe('')
    expect(ctx.authorityPreview.satisfied).toBe(true)
    expect(ctx.authorityPreview.totalWeight).toBe(3)
    expect(ctx.authorityPreview.accountCount).toBe(1)
    expect(api.apiGetAccounts).toHaveBeenCalledWith(['bob'])

    ctx.sign.account = 'alice'
    ctx.sign.privateKey = wif1
    await ctx.signRequest()
    expect(ctx.verification.weight).toBe(1)
    expect(ctx.verification.met).toBe(false)

    ctx.sign.account = 'bob'
    ctx.sign.privateKey = wif2
    await ctx.signRequest()
    expect(ctx.verification.weight).toBe(3)
    expect(ctx.verification.met).toBe(true)
    expect(ctx.verification.accountAuths).toEqual([
      { account: 'bob', weight: 2, satisfied: true }
    ])

    await ctx.checkFreshAuthority()
    expect(ctx.freshError).toBe('')
    expect(ctx.broadcastPrep.ok).toBe(true)
    expect(ctx.broadcastPrep.weight).toBe(3)
  })

  it('blocks preview, verification and broadcast when a delegated authority cannot be fetched', async () => {
    const aliceAuthority = makeAuthority([[pub1, 1]], 2, [['bob', 1]])
    const alice = {
      name: 'alice',
      active: {
        weight_threshold: aliceAuthority.weight_threshold,
        key_auths: aliceAuthority.key_auths.map(row => [...row]),
        account_auths: aliceAuthority.account_auths.map(row => [...row])
      }
    }
    api.apiGetAccounts.mockImplementation(async names => {
      const name = names[0]
      if (name === 'alice') return [alice]
      throw new Error(name + ' rpc unavailable')
    })
    api.apiGetGlobalProps.mockResolvedValue({
      ...GLOBAL_PROPS,
      time: new Date().toISOString().slice(0, 19)
    })
    const ctx = treasuryPageContext()
    ctx.form.account = 'alice'
    ctx.form.title = 'Delegated fetch failure'
    ctx.form.operationMode = 'json'
    ctx.form.operationsJson = JSON.stringify([transfer()])
    ctx.form.expiryMs = 60 * 60 * 1000

    await ctx.createRequest()
    expect(ctx.authorityPreview.satisfied).toBe(false)
    expect(ctx.authorityPreview.fetchErrors.join(' ')).toMatch(/Could not fetch delegated account authority for @bob/)
    expect(ctx.createError).toMatch(/Could not fetch delegated account authority for @bob/)
    expect(ctx.activeRequest).toBeNull()

    const current = Date.now()
    const authority = makeAuthority([[pub1, 1], [pub2, 1]], 2, [['bob', 1]])
    const request = await makeTransactionRequest({
      authority,
      createdAt: current,
      now: current,
      globalProps: { ...GLOBAL_PROPS, time: new Date(current).toISOString().slice(0, 19) },
      id: 'page-request-delegated-failure'
    })
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, privateKey: wif2 })
    api.apiGetAccounts.mockImplementation(async names => {
      const name = names[0]
      if (name === 'alice') return [chainAccount(authority)]
      throw new Error(name + ' rpc unavailable')
    })
    const verificationCtx = treasuryPageContext({ activeRequest: complete })
    await verificationCtx.refreshVerification()
    expect(verificationCtx.verification.met).toBe(false)
    expect(verificationCtx.verification.valid).toBe(false)
    expect(verificationCtx.verification.unresolvedAccounts).toContain('bob')
    expect(verificationCtx.verification.errors.join(' ')).toMatch(/Could not fetch delegated account authority for @bob/)

    api.apiGetAccounts.mockImplementation(async names => {
      const name = names[0]
      if (name === 'alice') return [chainAccount(authority)]
      return [chainAccount(makeAuthority([[pub3, 1]], 1))]
    })
    await verificationCtx.refreshVerification()
    expect(verificationCtx.verification.met).toBe(true)
    expect(verificationCtx.verification.valid).toBe(true)

    api.apiGetAccounts.mockImplementation(async names => {
      const name = names[0]
      if (name === 'alice') return [chainAccount(authority)]
      throw new Error(name + ' rpc unavailable')
    })
    await verificationCtx.checkFreshAuthority()
    expect(verificationCtx.broadcastPrep.ok).toBe(false)
    expect(verificationCtx.broadcastPrep.errors.join(' ')).toMatch(/Could not fetch delegated account authority for @bob/)
    verificationCtx.broadcastConfirmed = true
    expect(verificationCtx.canBroadcast).toBe(false)
  })

  it('blocks broadcast when the fresh on-chain authority changed', async () => {
    const authority = makeAuthority()
    api.apiGetAccounts.mockResolvedValue([chainAccount(authority)])
    const current = Date.now()
    const globalProps = {
      ...GLOBAL_PROPS,
      time: new Date(current).toISOString().slice(0, 19)
    }
    const request = await makeTransactionRequest({
      authority,
      threshold: 2,
      createdAt: current,
      now: current,
      globalProps,
      id: 'page-request-1'
    })
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, privateKey: wif2 })
    const ctx = treasuryPageContext({ activeRequest: complete })
    await ctx.refreshVerification()
    expect(ctx.verification.met).toBe(true)

    api.apiGetAccounts.mockResolvedValue([{
      name: 'alice',
      active: {
        weight_threshold: 2,
        key_auths: [[pub1, 1], [pub3, 1]],
        account_auths: []
      }
    }])
    await ctx.checkFreshAuthority()
    expect(ctx.broadcastPrep.ok).toBe(false)
    expect(ctx.broadcastPrep.errors.join(' ')).toMatch(/authority changed/i)
    ctx.broadcastConfirmed = true
    expect(ctx.canBroadcast).toBe(false)
  })

  it('reconciles an already-landed transaction and rejects unconfirmed empty broadcasts', async () => {
    const current = Date.now()
    const globalProps = {
      ...GLOBAL_PROPS,
      time: new Date(current).toISOString().slice(0, 19)
    }
    const request = await makeTransactionRequest({
      createdAt: current,
      now: current,
      globalProps,
      id: 'page-request-3'
    })
    const signed = await signTreasuryRequest({ request, privateKey: wif1 })
    const complete = await signTreasuryRequest({ request: signed, privateKey: wif2 })
    api.apiGetAccounts.mockResolvedValue([chainAccount()])

    const ctx = treasuryPageContext({ activeRequest: complete })
    await ctx.refreshVerification()
    await ctx.checkFreshAuthority()
    expect(ctx.broadcastPrep.ok).toBe(true)
    ctx.broadcastConfirmed = true
    api.apiBroadcastTransaction.mockRejectedValueOnce(new Error('duplicate transaction'))
    api.apiGetTransaction.mockResolvedValueOnce({ id: complete.txId })
    await ctx.broadcastTreasuryRequest()
    expect(ctx.broadcastError).toBe('')
    expect(ctx.broadcastResult).toContain(complete.txId)
    expect(api.apiGetTransaction).toHaveBeenCalledWith(complete.txId)

    const unconfirmed = treasuryPageContext({ activeRequest: complete })
    await unconfirmed.refreshVerification()
    await unconfirmed.checkFreshAuthority()
    unconfirmed.broadcastConfirmed = true
    api.apiBroadcastTransaction.mockReset()
    api.apiBroadcastTransaction.mockResolvedValue({})
    api.apiGetTransaction.mockReset()
    api.apiGetTransaction.mockResolvedValue(null)
    await unconfirmed.broadcastTreasuryRequest()
    expect(unconfirmed.broadcastError).toMatch(/no transaction confirmation/i)
    expect(unconfirmed.broadcastResult).toBe('')
  })

  it('imports portable packets, reports invalid ones and opens saved requests', async () => {
    api.apiGetAccounts.mockResolvedValue([chainAccount()])
    const current = Date.now()
    const request = makeRequest({
      createdAt: current,
      expiresAt: current + 60 * 60 * 1000,
      id: 'page-request-2'
    })
    const code = encodeTreasuryRequest(request)
    const ctx = treasuryPageContext({ packetCode: code })
    await ctx.importPacket()
    expect(ctx.importError).toBe('')
    expect(ctx.activeRequest.id).toBe(request.id)
    expect(ctx.verification.threshold).toBe(2)
    expect(ctx.activeRequest.transaction).toBeUndefined()
    expect(ctx.activeRequest.txId).toBeUndefined()

    ctx.packetCode = 'HIVE-TREASURY-1.not-base64!'
    await ctx.importPacket()
    expect(ctx.importError).toMatch(/base64url/i)

    const saved = ctx.savedRequests[0]
    expect(saved.id).toBe(request.id)
    const reopened = treasuryPageContext()
    reopened.openSaved(saved)
    expect(reopened.activeRequest.id).toBe(request.id)
    reopened.removeSaved(0)
    expect(reopened.savedRequests).toEqual([])
  })
})

describe('snapshotAuthority', () => {
  it('flattens and sorts key and account authorities', () => {
    const snapshot = snapshotAuthority(makeAuthority([[pub2, 2], [pub1, 1]], 2, [['carol', 1], ['bob', 3]]), 'alice')
    expect(snapshot).toEqual({
      weight_threshold: 2,
      key_auths: [[pub1, 1], [pub2, 2]].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
      account_auths: [['bob', 3], ['carol', 1]]
    })
  })
})
