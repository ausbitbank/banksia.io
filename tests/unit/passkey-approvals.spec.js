import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import {
  AUTHORITY_OPERATIONS,
  ApprovalError,
  GRANTS_STORAGE_KEY,
  buildApprovalDigest,
  canonicalJSON,
  createApprovalRequest,
  createGrant,
  digestChallengeBytes,
  evaluateGrant,
  listGrants,
  loadGrants,
  normalizeApprovalOperation,
  normalizeGrant,
  openApprovalWithPrf,
  requestApprovalAssertion,
  revokeGrant,
  saveGrants,
  sealApprovalWithPrf,
  verifyApprovalEnvelope
} from '../../src/services/security/passkeyApprovals'
import { fromBase64Url, registerPrfCredential } from '../../src/services/passkeyPrf'
import PasskeyApprovalsPage from '../../src/pages/passkeyApprovals.vue'
import { installFakePasskeys } from './fakePasskey'

const ACCOUNT = 'alice'
const OTHER = 'bob'
const ORIGIN = 'https://banksia.io'
const CREDENTIAL = 'passkey-credential-1'
const PRF = new Uint8Array(32).fill(7)
const NOW = 1700000000000
const TTL = 60000

function transferOps (overrides = {}) {
  return [['transfer', {
    from: ACCOUNT,
    to: OTHER,
    amount: '1.000 HBD',
    memo: 'unit test',
    ...overrides
  }]]
}

function clone (value) {
  return JSON.parse(JSON.stringify(value))
}

function flipBase64Url (value) {
  return (value[0] === 'A' ? 'B' : 'A') + value.slice(1)
}

function grantInput (overrides = {}) {
  return {
    account: ACCOUNT,
    origin: ORIGIN,
    keyType: 'posting',
    ops: ['transfer'],
    maxAmount: { asset: 'HBD', amount: 10 },
    counterpartyAllowlist: [],
    createdAt: NOW,
    expiresAt: NOW + 86400000,
    note: 'Test grant',
    ...overrides
  }
}

async function sealedApproval (overrides = {}) {
  const approval = await createApprovalRequest({
    account: ACCOUNT,
    keyType: 'active',
    operations: transferOps(),
    origin: ORIGIN,
    now: NOW,
    ttlMs: TTL,
    ...overrides
  })
  const token = await sealApprovalWithPrf({
    approval,
    prfOutput: PRF,
    credentialId: CREDENTIAL
  })
  return { approval, token }
}

describe('canonical approval digest', () => {
  it('produces stable canonical JSON with sorted keys and no undefined values', () => {
    const left = canonicalJSON({ b: 1, a: { z: undefined, y: [2, undefined, 3] }, c: null })
    const right = canonicalJSON({ a: { y: [2, null, 3] }, b: 1, c: null })
    expect(left).toBe(right)
    expect(left).toBe('{"a":{"y":[2,null,3]},"b":1,"c":null}')
    expect(left).not.toContain('undefined')
  })

  it('normalises operation pairs and object forms to the same canonical pair', () => {
    const pair = normalizeApprovalOperation(['transfer', { to: OTHER, from: ACCOUNT, amount: '1.000 HBD' }])
    const object = normalizeApprovalOperation({ name: 'transfer', params: { amount: '1.000 HBD', from: ACCOUNT, to: OTHER } })
    const singleKey = normalizeApprovalOperation({ transfer: { from: ACCOUNT, amount: '1.000 HBD', to: OTHER } })
    expect(pair).toEqual(object)
    expect(pair).toEqual(singleKey)
    expect(Object.keys(pair[1])).toEqual(['amount', 'from', 'to'])
    expect(() => normalizeApprovalOperation(['transfer'])).toThrow(/pair/i)
    expect(() => normalizeApprovalOperation(['Transfer', {}])).toThrow(/operation name/i)
  })

  it('changes when any bound field or operation changes', async () => {
    const baseArgs = {
      account: ACCOUNT,
      keyType: 'active',
      operations: transferOps(),
      origin: ORIGIN,
      issuedAt: NOW,
      nonce: 'nonce-1'
    }
    const base = await buildApprovalDigest(baseArgs)
    expect(base).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(digestChallengeBytes(base)).toEqual(fromBase64Url(base))
    expect(digestChallengeBytes(base)).toHaveLength(32)

    const variants = [
      { ...baseArgs, account: OTHER },
      { ...baseArgs, keyType: 'posting' },
      { ...baseArgs, operations: [['vote', { voter: ACCOUNT, author: OTHER, permlink: 'post', weight: 10000 }]] },
      { ...baseArgs, operations: transferOps({ amount: '2.000 HBD' }) },
      { ...baseArgs, operations: transferOps({ memo: 'changed' }) },
      { ...baseArgs, operations: [...transferOps(), ['vote', { voter: ACCOUNT, author: OTHER, permlink: 'post', weight: 10000 }]] },
      { ...baseArgs, origin: 'https://evil.example' },
      { ...baseArgs, issuedAt: NOW + 1 },
      { ...baseArgs, nonce: 'nonce-2' }
    ]
    for (const variant of variants) {
      const digest = await buildApprovalDigest(variant)
      expect(digest).not.toBe(base)
    }
  })

  it('ignores object key order and undefined values but not operation order', async () => {
    const base = await buildApprovalDigest({
      account: ACCOUNT,
      keyType: 'posting',
      operations: [['transfer', { from: ACCOUNT, to: OTHER, amount: '1.000 HBD', memo: undefined }]],
      origin: ORIGIN,
      issuedAt: NOW,
      nonce: 'nonce-1'
    })
    const reordered = await buildApprovalDigest({
      account: ACCOUNT,
      keyType: 'posting',
      operations: [['transfer', { memo: undefined, amount: '1.000 HBD', to: OTHER, from: ACCOUNT }]],
      origin: ORIGIN,
      issuedAt: NOW,
      nonce: 'nonce-1'
    })
    expect(reordered).toBe(base)

    const vote = ['vote', { voter: ACCOUNT, author: OTHER, permlink: 'post', weight: 10000 }]
    const firstOrder = await buildApprovalDigest({
      account: ACCOUNT,
      keyType: 'posting',
      operations: [transferOps()[0], vote],
      origin: ORIGIN,
      issuedAt: NOW,
      nonce: 'nonce-1'
    })
    const secondOrder = await buildApprovalDigest({
      account: ACCOUNT,
      keyType: 'posting',
      operations: [vote, transferOps()[0]],
      origin: ORIGIN,
      issuedAt: NOW,
      nonce: 'nonce-1'
    })
    expect(secondOrder).not.toBe(firstOrder)
  })

  it('rejects empty operations and oversized approvals', async () => {
    await expect(buildApprovalDigest({
      account: ACCOUNT,
      keyType: 'active',
      operations: [],
      origin: ORIGIN,
      issuedAt: NOW,
      nonce: 'nonce-1'
    })).rejects.toThrow(/at least one operation/i)

    const many = Array.from({ length: 65 }, () => ['vote', { voter: ACCOUNT, author: OTHER, permlink: 'p', weight: 1 }])
    await expect(createApprovalRequest({
      account: ACCOUNT,
      keyType: 'posting',
      operations: many,
      origin: ORIGIN,
      now: NOW
    })).rejects.toThrow(/at most 64/i)
  })
})

describe('passkey approval envelope', () => {
  it('seals and opens a digest-bound approval roundtrip', async () => {
    const { approval, token } = await sealedApproval()
    expect(token).toMatchObject({
      v: 1,
      requestId: approval.requestId,
      account: ACCOUNT,
      keyType: 'active',
      digest: approval.digest,
      origin: ORIGIN,
      operationsHash: approval.operationsHash,
      credentialId: CREDENTIAL
    })
    expect(token.sealed.iv).toBeTruthy()
    expect(token.sealed.ct).toBeTruthy()

    const verified = await verifyApprovalEnvelope(token, {
      account: ACCOUNT,
      keyType: 'active',
      operations: transferOps(),
      origin: ORIGIN,
      now: NOW + 1000
    })
    expect(verified).toMatchObject({
      valid: false,
      structural: true,
      structuralOnly: true,
      cryptographic: false,
      opened: false,
      sealPresent: true,
      sealed: false,
      digest: approval.digest,
      matches: { account: true, keyType: true, operations: true, origin: true }
    })

    const opened = await openApprovalWithPrf({
      token,
      prfOutput: PRF,
      account: ACCOUNT,
      keyType: 'active',
      operations: transferOps(),
      origin: ORIGIN,
      now: NOW + 1000
    })
    expect(opened).toMatchObject({
      requestId: approval.requestId,
      account: ACCOUNT,
      keyType: 'active',
      digest: approval.digest,
      issuedAt: approval.issuedAt,
      expiresAt: approval.expiresAt,
      origin: ORIGIN,
      operationsHash: approval.operationsHash,
      nonce: approval.nonce,
      credentialId: CREDENTIAL
    })
    expect(opened.sealed).toBeUndefined()
  })

  it('fails closed for wrong account, role, operations, origin, passkey and expiry', async () => {
    const { approval, token } = await sealedApproval()
    const base = {
      token,
      prfOutput: PRF,
      account: ACCOUNT,
      keyType: 'active',
      operations: transferOps(),
      origin: ORIGIN,
      now: NOW + 1000
    }

    await expect(openApprovalWithPrf({ ...base, account: OTHER })).rejects.toThrow(/issued for @alice/i)
    await expect(openApprovalWithPrf({ ...base, keyType: 'posting' })).rejects.toThrow(/active role/i)
    await expect(openApprovalWithPrf({ ...base, operations: transferOps({ amount: '2.000 HBD' }) })).rejects.toThrow(/does not match these operations/i)
    await expect(openApprovalWithPrf({ ...base, origin: 'https://evil.example' })).rejects.toThrow(/issued for https:\/\/banksia\.io/i)
    await expect(openApprovalWithPrf({ ...base, prfOutput: new Uint8Array(32).fill(9) })).rejects.toThrow(/could not be opened/i)
    await expect(openApprovalWithPrf({ ...base, now: approval.expiresAt })).rejects.toBeInstanceOf(ApprovalError)
    await expect(openApprovalWithPrf({ ...base, now: approval.expiresAt })).rejects.toMatchObject({
      code: 'expired',
      message: expect.stringMatching(/expired/i)
    })
    await expect(openApprovalWithPrf({ ...base, prfOutput: new Uint8Array(8) })).rejects.toThrow(/PRF/i)
  })

  it('rejects tampered token fields and sealed payloads', async () => {
    const { token } = await sealedApproval()
    const base = {
      account: ACCOUNT,
      keyType: 'active',
      operations: transferOps(),
      origin: ORIGIN,
      now: NOW + 1000
    }

    const tamperedDigest = clone(token)
    tamperedDigest.digest = flipBase64Url(token.digest)
    await expect(verifyApprovalEnvelope(tamperedDigest, base)).rejects.toThrow(/digest/i)
    await expect(openApprovalWithPrf({ token: tamperedDigest, prfOutput: PRF, ...base })).rejects.toThrow()

    const tamperedOrigin = clone(token)
    tamperedOrigin.origin = 'https://evil.example'
    await expect(verifyApprovalEnvelope(tamperedOrigin, base)).rejects.toThrow(/issued for/i)

    const tamperedExpiry = clone(token)
    tamperedExpiry.expiresAt = token.expiresAt + 60000
    await expect(verifyApprovalEnvelope(tamperedExpiry, base)).rejects.toThrow(/lifetime/i)

    const extendedExpiry = clone(token)
    extendedExpiry.expiresAt = token.expiresAt + 60000
    extendedExpiry.ttlMs = token.ttlMs + 60000
    await expect(openApprovalWithPrf({ token: extendedExpiry, prfOutput: PRF, ...base })).rejects.toThrow(/could not be opened/i)

    const tamperedSealed = clone(token)
    tamperedSealed.sealed.ct = (tamperedSealed.sealed.ct[0] === 'A' ? 'B' : 'A') + tamperedSealed.sealed.ct.slice(1)
    await expect(openApprovalWithPrf({ token: tamperedSealed, prfOutput: PRF, ...base })).rejects.toThrow(/could not be opened/i)

    const tamperedCredential = clone(token)
    tamperedCredential.credentialId = 'other-credential'
    await expect(openApprovalWithPrf({ token: tamperedCredential, prfOutput: PRF, ...base })).rejects.toThrow(/could not be opened/i)

    const tamperedNonce = clone(token)
    tamperedNonce.nonce = 'different-nonce'
    await expect(verifyApprovalEnvelope(tamperedNonce, base)).rejects.toThrow(/digest/i)

    const tamperedOperations = clone(token)
    tamperedOperations.operationsHash = flipBase64Url(token.operationsHash)
    await expect(verifyApprovalEnvelope(tamperedOperations, base)).rejects.toThrow(/digest|operations/i)
  })

  it('requires an expected origin and reports structural-only verification', async () => {
    const { token } = await sealedApproval()
    const base = {
      account: ACCOUNT,
      keyType: 'active',
      operations: transferOps(),
      now: NOW + 1000
    }

    await expect(verifyApprovalEnvelope(token, base)).rejects.toThrow(/origin/i)
    await expect(verifyApprovalEnvelope(token, { ...base, origin: '' })).rejects.toThrow(/origin/i)

    const withOrigin = await verifyApprovalEnvelope(token, { ...base, origin: ORIGIN })
    expect(withOrigin).toMatchObject({
      valid: false,
      structuralOnly: true,
      cryptographic: false,
      sealed: false,
      matches: { origin: true }
    })
    await expect(verifyApprovalEnvelope(token, { ...base, origin: 'https://other.example' })).rejects.toThrow(/issued for/i)

    await expect(verifyApprovalEnvelope({ ...token, v: 2 }, base)).rejects.toThrow(/version/i)
    const noSeal = clone(token)
    delete noSeal.sealed
    await expect(verifyApprovalEnvelope(noSeal, base)).rejects.toThrow(/not sealed/i)
    const badSeal = clone(token)
    badSeal.sealed.iv = 'not-base64url!!'
    await expect(verifyApprovalEnvelope(badSeal, base)).rejects.toThrow(/base64url|malformed/i)

    const noRequestId = clone(token)
    delete noRequestId.requestId
    await expect(verifyApprovalEnvelope(noRequestId, base)).rejects.toThrow(/request id/i)

    await expect(verifyApprovalEnvelope(token, { ...base, now: token.expiresAt })).rejects.toMatchObject({
      code: 'expired'
    })
  })

  it('requests a digest-bound passkey assertion through the existing PRF helper', async () => {
    const fake = installFakePasskeys()
    try {
      const { approval } = await sealedApproval()
      const prfSalt = digestChallengeBytes(approval.digest)
      const enrolled = await registerPrfCredential({ username: 'alice-passkey', prfSalt })
      const assertion = await requestApprovalAssertion({
        digest: approval.digest,
        credentialId: enrolled.credentialId
      })
      expect(assertion.credentialId).toBe(enrolled.credentialId)
      expect(assertion.digest).toBe(approval.digest)
      expect(assertion.prfOutput).toEqual(enrolled.prfOutput)
    } finally {
      fake.restore()
    }
  })
})

describe('scoped signing grants', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('persists per-account grants under banksia.signingGrants.v1 and lists them', () => {
    const grant = createGrant(grantInput(), { now: NOW })
    expect(grant).toMatchObject({
      account: ACCOUNT,
      origin: ORIGIN,
      keyType: 'posting',
      ops: ['transfer'],
      maxAmount: { asset: 'HBD', amount: 10 },
      counterpartyAllowlist: [],
      revokedAt: null
    })
    expect(grant.id).toMatch(/^grt_/)

    const raw = JSON.parse(localStorage.getItem(GRANTS_STORAGE_KEY))
    expect(raw.accounts[ACCOUNT]).toHaveLength(1)
    expect(raw.accounts[ACCOUNT][0].id).toBe(grant.id)

    const state = loadGrants()
    expect(state.accounts[ACCOUNT][0].id).toBe(grant.id)
    expect(listGrants(ACCOUNT)).toEqual([grant])
    expect(listGrants(OTHER)).toEqual([])
    expect(listGrants(`@${ACCOUNT.toUpperCase()}`)).toEqual([grant])
  })

  it('normalises grants and rejects malformed input', () => {
    const grant = createGrant(grantInput({
      account: '@Alice',
      ops: 'transfer, vote, transfer',
      counterpartyAllowlist: '@Bob, carol',
      expiresAt: NOW + 3600000
    }), { now: NOW })
    expect(grant.account).toBe('alice')
    expect(grant.ops).toEqual(['transfer', 'vote'])
    expect(grant.counterpartyAllowlist).toEqual(['bob', 'carol'])

    expect(normalizeGrant(null)).toBeNull()
    expect(normalizeGrant({ ...grant, keyType: 'owner' })).toBeNull()
    expect(normalizeGrant({ ...grant, origin: 'not a url' })).toBeNull()
    expect(normalizeGrant({ ...grant, expiresAt: grant.createdAt })).toBeNull()
    expect(() => createGrant(grantInput({ keyType: 'owner' }), { now: NOW })).toThrow(/posting or active/i)
    expect(() => createGrant(grantInput({ ops: [] }), { now: NOW })).toThrow(/at least one operation/i)
    expect(() => createGrant(grantInput({ maxAmount: { asset: 'HBD', amount: -1 } }), { now: NOW })).toThrow(/positive/i)
    expect(() => createGrant(grantInput({ origin: 'javascript:alert(1)' }), { now: NOW })).toThrow(/http/i)
    expect(() => createGrant(grantInput({ expiresAt: NOW }), { now: NOW })).toThrow(/expiry/i)
  })

  it('matches account, role, origin, allowlisted ops and aggregate transfer limits', () => {
    const grant = createGrant(grantInput(), { now: NOW })
    const matched = evaluateGrant({
      grants: [grant],
      account: ACCOUNT,
      keyType: 'posting',
      operations: transferOps({ amount: '4.500 HBD' }),
      origin: ORIGIN,
      now: NOW + 1000
    })
    expect(matched).toMatchObject({ id: grant.id, account: ACCOUNT, keyType: 'posting' })
    expect(matched.reasons.join(' ')).toMatch(/aggregate transfers.*4\.5 HBD.*10 HBD/i)

    const base = {
      grants: [grant],
      account: ACCOUNT,
      keyType: 'posting',
      origin: ORIGIN,
      now: NOW + 1000
    }
    const operations = transferOps({ amount: '4.000 HBD' })
    expect(evaluateGrant({ ...base, account: OTHER, operations })).toBeNull()
    expect(evaluateGrant({ ...base, keyType: 'active', operations })).toBeNull()
    expect(evaluateGrant({ ...base, origin: 'https://evil.example', operations })).toBeNull()
    expect(evaluateGrant({ ...base, keyType: 'owner', operations })).toBeNull()
    expect(evaluateGrant({
      ...base,
      operations: [['vote', { voter: ACCOUNT, author: OTHER, permlink: 'post', weight: 10000 }]]
    })).toBeNull()

    // Aggregate transfers across multiple operations.
    const twoWithin = evaluateGrant({
      ...base,
      operations: [
        ['transfer', { from: ACCOUNT, to: OTHER, amount: '6.000 HBD', memo: '' }],
        ['transfer', { from: ACCOUNT, to: OTHER, amount: '4.000 HBD', memo: '' }]
      ]
    })
    expect(twoWithin).not.toBeNull()

    const twoOver = evaluateGrant({
      ...base,
      operations: [
        ['transfer', { from: ACCOUNT, to: OTHER, amount: '6.000 HBD', memo: '' }],
        ['transfer', { from: ACCOUNT, to: OTHER, amount: '4.001 HBD', memo: '' }]
      ]
    })
    expect(twoOver).toBeNull()

    const wrongAsset = evaluateGrant({
      ...base,
      operations: transferOps({ amount: '1.000 HIVE' })
    })
    expect(wrongAsset).toBeNull()

    const malformedAmount = evaluateGrant({
      ...base,
      operations: transferOps({ amount: 'not-an-amount' })
    })
    expect(malformedAmount).toBeNull()
  })

  it('requires a value limit for transfer operations and enforces counterparties', () => {
    const noLimit = createGrant(grantInput({ maxAmount: null }), { now: NOW })
    expect(evaluateGrant({
      grants: [noLimit],
      account: ACCOUNT,
      keyType: 'posting',
      operations: transferOps({ amount: '1.000 HBD' }),
      origin: ORIGIN,
      now: NOW + 1000
    })).toBeNull()

    const scoped = createGrant(grantInput({ counterpartyAllowlist: ['bob'] }), { now: NOW })
    expect(evaluateGrant({
      grants: [scoped],
      account: ACCOUNT,
      keyType: 'posting',
      operations: transferOps({ to: 'carol' }),
      origin: ORIGIN,
      now: NOW + 1000
    })).toBeNull()
    expect(evaluateGrant({
      grants: [scoped],
      account: ACCOUNT,
      keyType: 'posting',
      operations: transferOps({ from: 'mallory', to: 'bob' }),
      origin: ORIGIN,
      now: NOW + 1000
    })).toBeNull()
    expect(evaluateGrant({
      grants: [scoped],
      account: ACCOUNT,
      keyType: 'posting',
      operations: transferOps({ to: 'bob' }),
      origin: ORIGIN,
      now: NOW + 1000
    })).not.toBeNull()

    const openCounterparties = createGrant(grantInput({ counterpartyAllowlist: [] }), { now: NOW })
    expect(evaluateGrant({
      grants: [openCounterparties],
      account: ACCOUNT,
      keyType: 'posting',
      operations: transferOps({ to: 'carol' }),
      origin: ORIGIN,
      now: NOW + 1000
    })).not.toBeNull()
  })

  it('extracts vote and comment counterparties from the author fields', () => {
    const voteGrant = createGrant(grantInput({
      ops: ['vote'],
      maxAmount: null,
      counterpartyAllowlist: ['bob']
    }), { now: NOW })
    const commentGrant = createGrant(grantInput({
      ops: ['comment'],
      maxAmount: null,
      counterpartyAllowlist: ['bob']
    }), { now: NOW })
    const base = { account: ACCOUNT, keyType: 'posting', origin: ORIGIN, now: NOW + 1000 }

    expect(evaluateGrant({
      ...base,
      grants: [voteGrant],
      operations: [['vote', { voter: ACCOUNT, author: OTHER, permlink: 'post', weight: 10000 }]]
    })).not.toBeNull()
    expect(evaluateGrant({
      ...base,
      grants: [voteGrant],
      operations: [['vote', { voter: ACCOUNT, author: 'carol', permlink: 'post', weight: 10000 }]]
    })).toBeNull()

    expect(evaluateGrant({
      ...base,
      grants: [commentGrant],
      operations: [['comment', {
        parent_author: OTHER,
        parent_permlink: 'post',
        author: ACCOUNT,
        permlink: 'reply',
        title: '',
        body: 'hello',
        json_metadata: '{}'
      }]]
    })).not.toBeNull()
    expect(evaluateGrant({
      ...base,
      grants: [commentGrant],
      operations: [['comment', {
        parent_author: 'carol',
        parent_permlink: 'post',
        author: ACCOUNT,
        permlink: 'reply',
        title: '',
        body: 'hello',
        json_metadata: '{}'
      }]]
    })).toBeNull()
  })

  it('never covers authority-changing or owner operations', () => {
    const broad = createGrant(grantInput({
      ops: [...AUTHORITY_OPERATIONS, 'transfer'],
      maxAmount: { asset: 'HBD', amount: 100 }
    }), { now: NOW })
    for (const name of AUTHORITY_OPERATIONS) {
      expect(evaluateGrant({
        grants: [broad],
        account: ACCOUNT,
        keyType: 'active',
        operations: [[name, { account: ACCOUNT, owner: { weight_threshold: 1, key_auths: [], account_auths: [] } }]],
        origin: ORIGIN,
        now: NOW + 1000
      })).toBeNull()
    }

    const posting = createGrant(grantInput({ keyType: 'posting', ops: ['custom_json'] }), { now: NOW })
    expect(evaluateGrant({
      grants: [posting],
      account: ACCOUNT,
      keyType: 'posting',
      operations: [['custom_json', { required_auths: [ACCOUNT], required_posting_auths: [], id: 'x', json: '{}', active: {} }]],
      origin: ORIGIN,
      now: NOW + 1000
    })).toBeNull()
    expect(evaluateGrant({
      grants: [posting],
      account: ACCOUNT,
      keyType: 'owner',
      operations: [['vote', { voter: ACCOUNT, author: OTHER, permlink: 'post', weight: 10000 }]],
      origin: ORIGIN,
      now: NOW + 1000
    })).toBeNull()
  })

  it('enforces expiry and revocation', () => {
    const grant = createGrant(grantInput(), { now: NOW })
    const base = {
      grants: [grant],
      account: ACCOUNT,
      keyType: 'posting',
      operations: transferOps({ amount: '1.000 HBD' }),
      origin: ORIGIN
    }
    expect(evaluateGrant({ ...base, now: grant.expiresAt - 1 })).not.toBeNull()
    expect(evaluateGrant({ ...base, now: grant.expiresAt })).toBeNull()
    expect(evaluateGrant({ ...base, now: NOW - 1 })).toBeNull()

    const revoked = revokeGrant(ACCOUNT, grant.id, { now: NOW + 1000 })
    expect(revoked.revokedAt).toBe(NOW + 1000)
    expect(listGrants(ACCOUNT)[0].revokedAt).toBe(NOW + 1000)
    expect(revokeGrant({ account: ACCOUNT, id: grant.id }, { now: NOW + 5000 }).revokedAt).toBe(NOW + 1000)
    expect(evaluateGrant({ ...base, grants: listGrants(ACCOUNT), now: NOW + 2000 })).toBeNull()
    expect(() => revokeGrant(ACCOUNT, 'missing-id', { now: NOW })).toThrow(/not found/i)
  })

  it('saves normalised state directly and ignores corrupt storage', () => {
    const saved = saveGrants({
      accounts: {
        [ACCOUNT]: [grantInput({ id: 'grant-1' }), { id: 'broken' }]
      }
    })
    expect(saved.accounts[ACCOUNT]).toHaveLength(1)
    expect(saved.accounts[ACCOUNT][0].id).toBe('grant-1')
    expect(loadGrants().accounts[ACCOUNT]).toHaveLength(1)

    localStorage.setItem(GRANTS_STORAGE_KEY, '{not json')
    expect(loadGrants()).toEqual({ version: 1, accounts: {} })
  })
})

describe('passkey approvals page', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  const stubs = {
    'q-page': { template: '<main><slot /></main>' },
    'q-card': { template: '<section><slot /></section>' },
    'q-card-section': { template: '<div><slot /></div>' },
    'q-input': {
      props: ['modelValue', 'label'],
      template: '<label>{{ label }}<slot /></label>'
    },
    'q-select': {
      props: ['modelValue', 'label'],
      template: '<label>{{ label }}</label>'
    },
    'q-btn': {
      props: ['label'],
      template: '<button type="button" @click="$emit(\'click\')">{{ label }}<slot /></button>'
    },
    'q-badge': {
      props: ['label'],
      template: '<span>{{ label }}</span>'
    }
  }

  it('renders one h1 and explains digest binding and that grants never broadcast', () => {
    const wrapper = mount(PasskeyApprovalsPage, { global: { stubs } })
    const headings = wrapper.findAll('h1')
    expect(headings).toHaveLength(1)
    expect(headings[0].text()).toBe('Passkey approvals & grants')
    expect(wrapper.text()).toContain('SHA-256 over canonical JSON')
    expect(wrapper.text()).toContain('Grants never auto-sign, auto-queue or auto-broadcast')
    expect(wrapper.text()).toContain('does not independently verify the WebAuthn assertion')
    expect(wrapper.text()).toContain('structural only')
    expect(wrapper.text()).toContain(GRANTS_STORAGE_KEY)
    wrapper.unmount()
  })

  it('creates, lists and revokes a scoped grant through the page', async () => {
    const wrapper = mount(PasskeyApprovalsPage, { global: { stubs } })
    wrapper.vm.grantForm.account = ACCOUNT
    wrapper.vm.grantForm.origin = ORIGIN
    wrapper.vm.grantForm.keyType = 'active'
    wrapper.vm.grantForm.opsText = 'transfer, vote'
    wrapper.vm.grantForm.asset = 'HBD'
    wrapper.vm.grantForm.amount = '5'
    wrapper.vm.grantForm.counterpartiesText = 'bob'
    wrapper.vm.grantForm.expiresAt = new Date(Date.now() + 86400000).toISOString().slice(0, 16)
    wrapper.vm.grantForm.note = 'Page grant'

    const grant = wrapper.vm.submitGrant()
    expect(grant).toMatchObject({
      account: ACCOUNT,
      keyType: 'active',
      ops: ['transfer', 'vote'],
      maxAmount: { asset: 'HBD', amount: 5 },
      counterpartyAllowlist: ['bob'],
      note: 'Page grant'
    })
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.grants).toHaveLength(1)
    expect(wrapper.text()).toContain('Allowed ops: transfer, vote')
    expect(wrapper.text()).toContain('5 HBD')
    expect(wrapper.text()).toContain('Active')
    expect(wrapper.text()).toContain('never auto-signs or broadcasts')

    const revoked = wrapper.vm.revokeGrant(grant)
    expect(revoked.revokedAt).not.toBeNull()
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.grants[0].revokedAt).not.toBeNull()
    expect(wrapper.text()).toContain('Revoked')
    wrapper.unmount()
  })

  it('verifies an approval token and shows digest, expiry and grant match without signing', async () => {
    const now = Date.now()
    const operations = transferOps({ from: ACCOUNT, to: OTHER, amount: '2.000 HBD' })
    const approval = await createApprovalRequest({
      account: ACCOUNT,
      keyType: 'posting',
      operations,
      origin: ORIGIN,
      now,
      ttlMs: 300000
    })
    const token = await sealApprovalWithPrf({
      approval,
      prfOutput: PRF,
      credentialId: CREDENTIAL
    })
    createGrant(grantInput({
      keyType: 'posting',
      ops: ['transfer'],
      maxAmount: { asset: 'HBD', amount: 10 },
      counterpartyAllowlist: [OTHER],
      expiresAt: now + 3600000
    }), { now })

    const wrapper = mount(PasskeyApprovalsPage, { global: { stubs } })
    wrapper.vm.verifyForm.token = JSON.stringify(token)
    wrapper.vm.verifyForm.account = ACCOUNT
    wrapper.vm.verifyForm.keyType = 'posting'
    wrapper.vm.verifyForm.origin = ORIGIN
    wrapper.vm.verifyForm.operationsText = JSON.stringify(operations)

    const result = await wrapper.vm.verifyToken()
    expect(result).toMatchObject({
      valid: false,
      structuralOnly: true,
      cryptographic: false,
      digest: approval.digest,
      account: ACCOUNT,
      keyType: 'posting',
      sealPresent: true,
      sealed: false
    })
    expect(result.grantMatch.matched).toBe(true)
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain(approval.digest)
    expect(wrapper.text()).toContain('Envelope structure and metadata bindings match')
    expect(wrapper.text()).toContain('structural-only')
    expect(wrapper.text()).toContain('does not sign or broadcast anything')
    expect(wrapper.text()).toContain('Local grant')
    expect(wrapper.text()).toContain('explicit review and signing are still required')

    wrapper.vm.verifyForm.account = OTHER
    expect(await wrapper.vm.verifyToken()).toBeNull()
    expect(wrapper.vm.verifyError).toMatch(/issued for @alice/i)
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('issued for @alice')
    wrapper.unmount()
  })

  it('creates a token with the passkey and opens it to prove the seal matches metadata', async () => {
    const fake = installFakePasskeys()
    try {
      const fixedPrf = new Uint8Array(32).fill(7)
      const fixedRawId = new Uint8Array(16).fill(5)
      fake.credentials.get = async () => ({
        rawId: fixedRawId,
        getClientExtensionResults: () => ({ prf: { enabled: true, results: { first: fixedPrf } } })
      })
      const wrapper = mount(PasskeyApprovalsPage, { global: { stubs } })
      const operations = transferOps()
      wrapper.vm.createForm.account = ACCOUNT
      wrapper.vm.createForm.keyType = 'active'
      wrapper.vm.createForm.origin = ORIGIN
      wrapper.vm.createForm.operationsText = JSON.stringify(operations)
      wrapper.vm.createForm.ttlMinutes = 5

      const token = await wrapper.vm.createApprovalToken()
      expect(token).toMatchObject({ account: ACCOUNT, keyType: 'active', origin: ORIGIN })
      expect(wrapper.vm.createError).toBe('')
      expect(wrapper.vm.createdTokenText).toContain(token.digest)
      await wrapper.vm.$nextTick()
      expect(wrapper.text()).toContain('sealed and opened with your passkey')

      wrapper.vm.verifyForm.token = wrapper.vm.createdTokenText
      wrapper.vm.verifyForm.account = ACCOUNT
      wrapper.vm.verifyForm.keyType = 'active'
      wrapper.vm.verifyForm.origin = ORIGIN
      wrapper.vm.verifyForm.operationsText = JSON.stringify(operations)
      const opened = await wrapper.vm.openTokenWithPasskey()
      expect(opened).toMatchObject({
        account: ACCOUNT,
        keyType: 'active',
        digest: token.digest,
        origin: ORIGIN
      })
      expect(wrapper.vm.verifyResult).toMatchObject({
        valid: false,
        structuralOnly: true,
        cryptographic: false
      })
      await wrapper.vm.$nextTick()
      expect(wrapper.text()).toContain('Passkey opened the seal')

      wrapper.vm.verifyForm.origin = 'https://evil.example'
      expect(await wrapper.vm.openTokenWithPasskey()).toBeNull()
      expect(wrapper.vm.verifyError).toMatch(/issued for/i)
      wrapper.unmount()
    } finally {
      fake.restore()
    }
  })

  it('shows clear errors for malformed token JSON and expired approvals', async () => {
    const wrapper = mount(PasskeyApprovalsPage, { global: { stubs } })
    wrapper.vm.verifyForm.account = ACCOUNT
    wrapper.vm.verifyForm.origin = ORIGIN
    wrapper.vm.verifyForm.operationsText = JSON.stringify(transferOps())

    wrapper.vm.verifyForm.token = '{broken'
    expect(await wrapper.vm.verifyToken()).toBeNull()
    expect(wrapper.vm.verifyError).toMatch(/valid JSON/i)

    const approval = await createApprovalRequest({
      account: ACCOUNT,
      keyType: 'active',
      operations: transferOps(),
      origin: ORIGIN,
      now: NOW,
      ttlMs: 1000
    })
    const token = await sealApprovalWithPrf({ approval, prfOutput: PRF, credentialId: CREDENTIAL })
    wrapper.vm.verifyForm.keyType = 'active'
    wrapper.vm.verifyForm.token = JSON.stringify(token)
    expect(await wrapper.vm.verifyToken()).toBeNull()
    expect(wrapper.vm.verifyError).toMatch(/expired/i)
    wrapper.unmount()
  })
})
