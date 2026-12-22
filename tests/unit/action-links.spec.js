import { describe, expect, it } from 'vitest'
import {
  ACTION_PACKET_PREFIX,
  ActionPacketError,
  MAX_ACTIONS,
  MAX_EXPIRY_DAYS,
  MAX_SEEN_ENTRIES,
  SEEN_STORAGE_KEY,
  checkPacketForAccount,
  computePacketDigest,
  createActionLink,
  decodeActionLink,
  encodeActionPacket,
  isPacketUsed,
  markPacketUsed,
  packetToQueueActions,
  summarizePacket,
  validateActionPacket
} from '../../src/services/actions/actionLinks'

const CREATED = 1700000000000
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const NOW = CREATED + 10 * 60 * 1000
const EMPTY_MEMO = ''

function basePacket (actions, extra = {}) {
  return {
    v: 1,
    id: 'ACT-test-1',
    createdAt: CREATED,
    expiresAt: CREATED + HOUR,
    actions,
    ...extra
  }
}

function transfer (overrides = {}) {
  return { type: 'transfer', to: 'bob', amount: '1.25', asset: 'HIVE', ...overrides }
}

function encodeRaw (value) {
  const json = typeof value === 'string' ? value : JSON.stringify(value)
  const bytes = new TextEncoder().encode(json)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return ACTION_PACKET_PREFIX + encoded
}

function expectActionError (fn, code) {
  let thrown = null
  try {
    fn()
  } catch (error) {
    thrown = error
  }
  expect(thrown).toBeInstanceOf(ActionPacketError)
  expect(thrown.code).toBe(code)
  return thrown
}

function expectError (errors, code, path) {
  const expected = path === undefined ? { code } : { code, path }
  expect(errors).toEqual(expect.arrayContaining([expect.objectContaining(expected)]))
}

function memoryStorage (seed = {}) {
  const data = new Map(Object.entries(seed))
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)) },
    removeItem: key => { data.delete(key) },
    raw: () => data
  }
}

describe('action link encoding', () => {
  it('round-trips a normalized packet through the fragment format', () => {
    const encoded = encodeActionPacket(basePacket([
      transfer({ from: 'alice', amount: '1.25', memo: 'Invoice 42' })
    ], {
      id: 'ACT-roundtrip',
      title: 'Pay the invoice',
      note: 'Thanks for the work',
      origin: 'https://banksia.io'
    }))

    expect(encoded.startsWith('HIVE-ACTION-1.')).toBe(true)
    expect(encoded.slice(ACTION_PACKET_PREFIX.length)).toMatch(/^[A-Za-z0-9_-]+$/)

    const decoded = decodeActionLink(encoded, { now: NOW })
    expect(decoded).toEqual({
      v: 1,
      id: 'ACT-roundtrip',
      createdAt: CREATED,
      expiresAt: CREATED + HOUR,
      origin: 'https://banksia.io',
      title: 'Pay the invoice',
      note: 'Thanks for the work',
      actions: [{
        type: 'transfer',
        from: 'alice',
        to: 'bob',
        amount: '1.250',
        asset: 'HIVE',
        memo: 'Invoice 42'
      }]
    })
  })

  it('omits optional fields when they were not supplied', () => {
    const decoded = decodeActionLink(encodeActionPacket(basePacket([transfer()])), { now: NOW })
    expect(decoded.from).toBeUndefined()
    expect(decoded.origin).toBeUndefined()
    expect(decoded.title).toBeUndefined()
    expect(decoded.note).toBeUndefined()
    expect(decoded.actions[0].from).toBeUndefined()
    expect(decoded.actions[0].memo).toBeUndefined()
  })

  it('creates review links with the packet only in the URL fragment', () => {
    const packet = basePacket([transfer()])
    const encoded = encodeActionPacket(packet)
    expect(createActionLink(packet)).toBe('/actions/review#' + encoded)
    expect(createActionLink(packet, '/actions/review')).toBe('/actions/review#' + encoded)
    expect(createActionLink(packet, 'https://banksia.io/actions/review')).toBe('https://banksia.io/actions/review#' + encoded)
    expectActionError(() => createActionLink(packet, '   '), 'invalid-base-url')
  })

  it('accepts full URLs, hash fragments and raw payloads, ignoring query parameters', () => {
    const packet = basePacket([transfer()])
    const encoded = encodeActionPacket(packet)
    const fullUrl = 'https://banksia.io/actions/review?packet=' + encodeURIComponent(encoded) + '#' + encoded

    expect(decodeActionLink(fullUrl, { now: NOW })).toEqual(packetToNormalized(packet))
    expect(decodeActionLink('/actions/review#' + encoded, { now: NOW })).toEqual(packetToNormalized(packet))
    expect(decodeActionLink('#' + encoded, { now: NOW })).toEqual(packetToNormalized(packet))
    expect(decodeActionLink(encoded, { now: NOW })).toEqual(packetToNormalized(packet))
  })

  it('refuses packets placed in the query string instead of the fragment', () => {
    const encoded = encodeActionPacket(basePacket([transfer()]))
    expectActionError(
      () => decodeActionLink('https://banksia.io/actions/review?packet=' + encoded, { now: NOW }),
      'missing-fragment'
    )
  })

  it('rejects malformed input, bad prefixes, bad encoding and invalid JSON', () => {
    expectActionError(() => decodeActionLink(''), 'empty')
    expectActionError(() => decodeActionLink('   '), 'empty')
    expectActionError(() => decodeActionLink(null), 'empty')
    expectActionError(() => decodeActionLink('https://banksia.io/actions/review', { now: NOW }), 'missing-fragment')
    expectActionError(() => decodeActionLink('https://banksia.io/actions/review#hello', { now: NOW }), 'invalid-prefix')
    expectActionError(() => decodeActionLink('HIVE-ACTION-2.abc', { now: NOW }), 'unsupported-version')
    expectActionError(() => decodeActionLink('https://banksia.io/actions/review#HIVE-ACTION-2.abc', { now: NOW }), 'unsupported-version')
    expectActionError(() => decodeActionLink('HIVE-ACTION-1.', { now: NOW }), 'invalid-encoding')
    expectActionError(() => decodeActionLink('HIVE-ACTION-1.not*valid', { now: NOW }), 'invalid-encoding')
    expectActionError(() => decodeActionLink(encodeRaw('not json'), { now: NOW }), 'invalid-json')
    expectActionError(() => decodeActionLink(encodeRaw({ ...basePacket([transfer()]), v: 2 }), { now: NOW }), 'unsupported-version')
  })

  it('enforces packet size and action count caps', () => {
    const bigJson = basePacket([transfer()], { padding: 'x'.repeat(3100) })
    expectActionError(() => decodeActionLink(encodeRaw(bigJson), { now: NOW }), 'packet-too-large')
    expectActionError(() => decodeActionLink('HIVE-ACTION-1.' + 'A'.repeat(4100), { now: NOW }), 'packet-too-large')

    const five = Array.from({ length: MAX_ACTIONS }, () => transfer())
    expect(encodeActionPacket(basePacket(five))).toContain(ACTION_PACKET_PREFIX)
    expect(decodeActionLink(encodeActionPacket(basePacket(five)), { now: NOW }).actions).toHaveLength(MAX_ACTIONS)

    const six = Array.from({ length: MAX_ACTIONS + 1 }, () => transfer())
    const result = validateActionPacket(basePacket(six), { now: NOW })
    expect(result.valid).toBe(false)
    expectError(result.errors, 'too-many-actions', 'actions')
    expectActionError(() => encodeActionPacket(basePacket(six)), 'too-many-actions')

    const empty = validateActionPacket(basePacket([]), { now: NOW })
    expect(empty.valid).toBe(false)
    expectError(empty.errors, 'missing-field', 'actions')
  })

  it('enforces version, id, unknown-field and field-type validation', () => {
    expectError(validateActionPacket('nope', { now: NOW }).errors, 'invalid-packet')
    expectError(validateActionPacket(basePacket([transfer()], { v: 2 }), { now: NOW }).errors, 'unsupported-version', 'v')
    expectError(validateActionPacket(basePacket([transfer()], { id: 'bad id' }), { now: NOW }).errors, 'invalid-id', 'id')
    expectError(validateActionPacket(basePacket([transfer()], { privateKey: 'secret' }), { now: NOW }).errors, 'unknown-field', 'privateKey')
    expectError(validateActionPacket(basePacket([transfer()], { title: 'x'.repeat(121) }), { now: NOW }).errors, 'too-long', 'title')
    expectError(validateActionPacket(basePacket([transfer()], { note: 'x'.repeat(281) }), { now: NOW }).errors, 'too-long', 'note')
    expectError(validateActionPacket(basePacket([transfer()], { origin: 'x'.repeat(201) }), { now: NOW }).errors, 'too-long', 'origin')
    expectError(validateActionPacket(basePacket([transfer()], { createdAt: 'now' }), { now: NOW }).errors, 'invalid-timestamp', 'createdAt')
  })

  it('rejects arbitrary actions and unknown action fields', () => {
    const unknown = validateActionPacket(basePacket([{ type: 'transfer_from_savings', to: 'bob' }]), { now: NOW })
    expect(unknown.valid).toBe(false)
    expectError(unknown.errors, 'invalid-action', 'actions[0].type')

    const extra = validateActionPacket(basePacket([transfer({ extra: true })]), { now: NOW })
    expect(extra.valid).toBe(false)
    expectError(extra.errors, 'unknown-field', 'actions[0].extra')

    const notObject = validateActionPacket(basePacket(['transfer']), { now: NOW })
    expectError(notObject.errors, 'invalid-action', 'actions[0]')

    const missingType = validateActionPacket(basePacket([{ to: 'bob' }]), { now: NOW })
    expectError(missingType.errors, 'missing-field', 'actions[0].type')
  })

  it('enforces expiry bounds, clock skew and expiry checks at decode and review', () => {
    expectError(
      validateActionPacket(basePacket([transfer()], { expiresAt: CREATED }), { now: NOW }).errors,
      'invalid-expiry',
      'expiresAt'
    )
    expectError(
      validateActionPacket(basePacket([transfer()], { expiresAt: CREATED + 7 * DAY + 1 }), { now: NOW }).errors,
      'expiry-too-long',
      'expiresAt'
    )
    const maxDuration = validateActionPacket(basePacket([transfer()], { expiresAt: CREATED + MAX_EXPIRY_DAYS * DAY }), { now: NOW })
    expect(maxDuration.valid).toBe(true)

    expectActionError(() => decodeActionLink(encodeActionPacket(basePacket([transfer()])), { now: CREATED + HOUR }), 'expired')

    const future = basePacket([transfer()], {
      createdAt: NOW + 6 * 60 * 1000,
      expiresAt: NOW + 6 * 60 * 1000 + HOUR
    })
    expectError(validateActionPacket(future, { now: NOW }).errors, 'created-in-future', 'createdAt')
    expectActionError(() => decodeActionLink(encodeRaw(future), { now: NOW }), 'created-in-future')
    expectActionError(() => encodeActionPacket(future, { now: NOW }), 'created-in-future')

    const skewed = basePacket([transfer()], {
      createdAt: NOW + 60 * 1000,
      expiresAt: NOW + 60 * 1000 + HOUR
    })
    expect(decodeActionLink(encodeRaw(skewed), { now: NOW }).id).toBe('ACT-test-1')
  })
})

describe('action validation', () => {
  it('validates Hive accounts and normalizes amounts and assets', () => {
    const valid = validateActionPacket(basePacket([
      transfer({ from: 'alice', to: 'bob-2', amount: '001.2', asset: 'hive' })
    ]), { now: NOW })
    expect(valid.valid).toBe(true)
    expect(valid.packet.actions[0]).toEqual({
      type: 'transfer',
      from: 'alice',
      to: 'bob-2',
      amount: '1.200',
      asset: 'HIVE'
    })
    expect(valid.packet.actions[0].memo).toBeUndefined()

    for (const bad of ['Alice', '@alice', 'ab', 'a'.repeat(17), 'bad_account', 'alice.']) {
      const result = validateActionPacket(basePacket([transfer({ to: bad })]), { now: NOW })
      expect(result.valid).toBe(false)
      expectError(result.errors, 'invalid-account', 'actions[0].to')
    }

    for (const [bad, code] of [
      ['1.2345', 'invalid-precision'],
      ['0', 'invalid-amount'],
      ['0.000', 'invalid-amount'],
      ['-1', 'invalid-amount'],
      ['NaN', 'invalid-amount'],
      ['1e3', 'invalid-amount'],
      ['', 'missing-field']
    ]) {
      const result = validateActionPacket(basePacket([transfer({ amount: bad })]), { now: NOW })
      expect(result.valid).toBe(false)
      expectError(result.errors, code, 'actions[0].amount')
    }

    for (const badNumber of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = validateActionPacket(basePacket([transfer({ amount: badNumber })]), { now: NOW })
      expect(result.valid).toBe(false)
      expectError(result.errors, 'invalid-amount', 'actions[0].amount')
    }
    const preciseNumber = validateActionPacket(basePacket([transfer({ amount: 1.2345 })]), { now: NOW })
    expectError(preciseNumber.errors, 'invalid-precision', 'actions[0].amount')

    const badAsset = validateActionPacket(basePacket([transfer({ asset: 'BTC' })]), { now: NOW })
    expectError(badAsset.errors, 'invalid-asset', 'actions[0].asset')
  })

  it('rejects encrypted and overly long memos', () => {
    const encrypted = validateActionPacket(basePacket([transfer({ memo: '#secret' })]), { now: NOW })
    expect(encrypted.valid).toBe(false)
    expectError(encrypted.errors, 'encrypted-memo', 'actions[0].memo')
    expectActionError(() => encodeActionPacket(basePacket([transfer({ memo: ' #secret' })])), 'encrypted-memo')

    const tooLong = validateActionPacket(basePacket([transfer({ memo: 'x'.repeat(121) })]), { now: NOW })
    expectError(tooLong.errors, 'too-long', 'actions[0].memo')

    const publicMemo = validateActionPacket(basePacket([transfer({ memo: 'x'.repeat(120) })]), { now: NOW })
    expect(publicMemo.valid).toBe(true)
  })

  it('validates all allowlisted action shapes', () => {
    const expiration = new Date(NOW + 2 * HOUR).toISOString().slice(0, 19)
    const packet = basePacket([
      { type: 'limit_order_create', owner: 'alice', amountToSell: '10', minToReceive: '9', assetToSell: 'HBD', assetToReceive: 'HIVE', expiration },
      { type: 'limit_order_cancel', owner: 'alice', orderId: 42 },
      { type: 'vote', voter: 'alice', author: 'bob', permlink: 'post-1', weight: 10000 },
      { type: 'update_proposal_votes', voter: 'alice', proposal_ids: [12, 34], approve: true },
      { type: 'account_witness_vote', account: 'alice', witness: 'good-witness', approve: false }
    ])
    const result = validateActionPacket(packet, { now: NOW })
    expect(result.valid).toBe(true)
    expect(result.packet.actions[0]).toMatchObject({
      type: 'limit_order_create',
      amountToSell: '10.000',
      minToReceive: '9.000',
      assetToSell: 'HBD',
      assetToReceive: 'HIVE',
      expiration: expiration
    })

    expectError(
      validateActionPacket(basePacket([{ type: 'limit_order_create', amountToSell: '1', minToReceive: '1', assetToSell: 'HIVE', assetToReceive: 'HIVE' }]), { now: NOW }).errors,
      'invalid-asset-pair',
      'actions[0].assetToReceive'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'limit_order_create', amountToSell: '1', minToReceive: '1', assetToSell: 'HBD', assetToReceive: 'HIVE', expiration: '2024-02-30T00:00:00Z' }]), { now: NOW }).errors,
      'invalid-expiration',
      'actions[0].expiration'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'limit_order_cancel', orderId: 0 }]), { now: NOW }).errors,
      'out-of-range',
      'actions[0].orderId'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'vote', author: 'bob', permlink: 'post-1', weight: 10001 }]), { now: NOW }).errors,
      'out-of-range',
      'actions[0].weight'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'vote', author: 'bob', permlink: 'Bad Slug', weight: 1 }]), { now: NOW }).errors,
      'invalid-permlink',
      'actions[0].permlink'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'update_proposal_votes', proposal_ids: [1, 1], approve: true }]), { now: NOW }).errors,
      'duplicate-proposal',
      'actions[0].proposal_ids[1]'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'update_proposal_votes', proposal_ids: Array.from({ length: 21 }, (_, index) => index + 1), approve: true }]), { now: NOW }).errors,
      'too-many-items',
      'actions[0].proposal_ids'
    )
  })

  it('only allows safe custom_json follow and community operations', () => {
    const follow = validateActionPacket(basePacket([
      { type: 'custom_json', id: 'follow', account: 'alice', target: 'bob', unfollow: true }
    ]), { now: NOW })
    expect(follow.valid).toBe(true)
    expect(follow.packet.actions[0]).toEqual({
      type: 'custom_json',
      id: 'follow',
      account: 'alice',
      target: 'bob',
      unfollow: true
    })

    const community = validateActionPacket(basePacket([
      { type: 'custom_json', id: 'community', account: 'alice', community: 'hive-123456', action: 'subscribe' }
    ]), { now: NOW })
    expect(community.valid).toBe(true)

    expectError(
      validateActionPacket(basePacket([{ type: 'custom_json', id: 'pow', foo: 'bar' }]), { now: NOW }).errors,
      'custom-json-not-allowed',
      'actions[0].id'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'custom_json', id: 'follow', target: 'bob', what: ['blog'] }]), { now: NOW }).errors,
      'unknown-field',
      'actions[0].what'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'custom_json', id: 'community', community: 'not-a-community', action: 'subscribe' }]), { now: NOW }).errors,
      'invalid-community',
      'actions[0].community'
    )
    expectError(
      validateActionPacket(basePacket([{ type: 'custom_json', id: 'community', community: 'hive-123456', action: 'delete' }]), { now: NOW }).errors,
      'invalid-action',
      'actions[0].action'
    )
  })
})

describe('account checks and summaries', () => {
  it('matches optional account bindings against the signed-in account or omission', () => {
    const boundCases = [
      { action: transfer({ from: 'alice' }), field: 'from' },
      { action: { type: 'limit_order_create', owner: 'alice', amountToSell: '1', minToReceive: '1', assetToSell: 'HBD', assetToReceive: 'HIVE' }, field: 'owner' },
      { action: { type: 'limit_order_cancel', owner: 'alice', orderId: 1 }, field: 'owner' },
      { action: { type: 'vote', voter: 'alice', author: 'bob', permlink: 'post', weight: 100 }, field: 'voter' },
      { action: { type: 'custom_json', id: 'follow', account: 'alice', target: 'bob' }, field: 'account' },
      { action: { type: 'custom_json', id: 'community', account: 'alice', community: 'hive-123456', action: 'subscribe' }, field: 'account' },
      { action: { type: 'update_proposal_votes', voter: 'alice', proposal_ids: [1], approve: true }, field: 'voter' },
      { action: { type: 'account_witness_vote', account: 'alice', witness: 'witness', approve: true }, field: 'account' }
    ]

    for (const testCase of boundCases) {
      const packet = basePacket([testCase.action])
      expect(checkPacketForAccount(packet, { account: 'alice', now: NOW })).toEqual([])
      const mismatch = checkPacketForAccount(packet, { account: 'carol', now: NOW })
      expectError(mismatch, 'account-mismatch', 'actions[0].' + testCase.field)
      const missing = checkPacketForAccount(packet, { account: '', now: NOW })
      expectError(missing, 'account-required', 'actions[0].' + testCase.field)
    }

    expect(checkPacketForAccount(basePacket([transfer()]), { account: '', now: NOW })).toEqual([])
    expect(checkPacketForAccount(basePacket([transfer()]), { account: 'alice', now: NOW })).toEqual([])
    expectError(
      checkPacketForAccount(basePacket([transfer()]), { account: 'Alice', now: NOW }),
      'invalid-account',
      'account'
    )
    expectError(
      checkPacketForAccount(basePacket([transfer()]), { account: 'alice', now: CREATED + HOUR }),
      'expired',
      'expiresAt'
    )
  })

  it('summarizes every action with human details, key type and risk', () => {
    const expiration = new Date(NOW + 2 * HOUR).toISOString().slice(0, 19)
    const rowsFor = (action, account = 'alice') => summarizePacket(basePacket([action]), { account })

    expect(rowsFor(transfer({ from: 'alice', amount: '1.25', memo: 'hi' }))).toEqual([{
      label: 'Transfer HIVE',
      detail: '1.250 HIVE to @bob from @alice · public memo: hi',
      keyType: 'active',
      risk: 'high'
    }])
    expect(rowsFor(transfer())[0].detail).toContain('from @alice')

    expect(rowsFor({ type: 'limit_order_create', owner: 'alice', amountToSell: '10', minToReceive: '9.5', assetToSell: 'HBD', assetToReceive: 'HIVE', expiration })).toEqual([{
      label: 'Create limit order',
      detail: `Sell 10.000 HBD for at least 9.500 HIVE · for @alice · expires ${expiration.replace('T', ' ')} UTC`,
      keyType: 'active',
      risk: 'high'
    }])
    expect(rowsFor({ type: 'limit_order_cancel', owner: 'alice', orderId: 42 })).toEqual([{
      label: 'Cancel limit order',
      detail: 'Cancel order #42 · owner @alice',
      keyType: 'active',
      risk: 'high'
    }])
    expect(rowsFor({ type: 'vote', voter: 'alice', author: 'bob', permlink: 'post-1', weight: 10000 })).toEqual([{
      label: 'Vote on post',
      detail: '100% vote on @bob/post-1 as @alice',
      keyType: 'posting',
      risk: 'low'
    }])
    expect(rowsFor({ type: 'vote', voter: 'alice', author: 'bob', permlink: 'post-1', weight: 0 })[0].detail).toContain('Remove vote')
    expect(rowsFor({ type: 'custom_json', id: 'follow', account: 'alice', target: 'bob' })).toEqual([{
      label: 'Follow account',
      detail: 'Follow @bob as @alice',
      keyType: 'posting',
      risk: 'low'
    }])
    expect(rowsFor({ type: 'custom_json', id: 'follow', account: 'alice', target: 'bob', unfollow: true })).toEqual([{
      label: 'Unfollow account',
      detail: 'Unfollow @bob as @alice',
      keyType: 'posting',
      risk: 'low'
    }])
    expect(rowsFor({ type: 'custom_json', id: 'community', account: 'alice', community: 'hive-123456', action: 'subscribe' })).toEqual([{
      label: 'Subscribe to community',
      detail: 'Subscribe @alice to hive-123456',
      keyType: 'posting',
      risk: 'low'
    }])
    expect(rowsFor({ type: 'update_proposal_votes', voter: 'alice', proposal_ids: [12, 34], approve: true })).toEqual([{
      label: 'Approve DHF proposals',
      detail: 'Approve proposals #12, #34 · voter @alice',
      keyType: 'active',
      risk: 'medium'
    }])
    expect(rowsFor({ type: 'update_proposal_votes', voter: 'alice', proposal_ids: [12], approve: false })).toEqual([{
      label: 'Remove DHF proposal votes',
      detail: 'Remove vote on proposal #12 · voter @alice',
      keyType: 'active',
      risk: 'medium'
    }])
    expect(rowsFor({ type: 'account_witness_vote', account: 'alice', witness: 'good-witness', approve: true })).toEqual([{
      label: 'Vote for witness',
      detail: 'Approve witness @good-witness as @alice',
      keyType: 'active',
      risk: 'medium'
    }])
    expect(rowsFor({ type: 'account_witness_vote', account: 'alice', witness: 'good-witness', approve: false })[0].label).toBe('Unvote witness')

    const packet = basePacket([transfer(), { type: 'vote', author: 'bob', permlink: 'post-1', weight: 5000 }])
    const rows = summarizePacket(packet)
    expect(rows).toHaveLength(2)
    expect(Object.keys(rows[0]).sort()).toEqual(['detail', 'keyType', 'label', 'risk'])
    expectActionError(() => summarizePacket(null), 'invalid-packet')
  })
})

describe('queue conversion', () => {
  it('maps transfer to an active queue tuple and never auto-marks the packet', () => {
    const storage = memoryStorage()
    const packet = basePacket([transfer({ from: 'alice', amount: '1.25', memo: 'hi' })])
    const actions = packetToQueueActions(packet, { account: 'alice', now: NOW, storage })

    expect(actions).toEqual([
      ['alice', 'active', ['transfer', { from: 'alice', to: 'bob', amount: '1.250 HIVE', memo: 'hi' }]]
    ])
    expect(isPacketUsed(packet.id, computePacketDigest(packet), { storage })).toBe(false)
    expect(storage.getItem(SEEN_STORAGE_KEY)).toBeNull()

    const unbound = packetToQueueActions(basePacket([transfer()]), { account: 'alice', now: NOW, storage })
    expect(unbound[0][2][1]).toMatchObject({ from: 'alice', memo: EMPTY_MEMO })
  })

  it('maps posting actions with the posting key and correct custom_json payloads', () => {
    const storage = memoryStorage()
    const vote = packetToQueueActions(basePacket([
      { type: 'vote', voter: 'alice', author: 'bob', permlink: 'post-1', weight: 10000 }
    ]), { account: 'alice', now: NOW, storage })
    expect(vote).toEqual([
      ['alice', 'posting', ['vote', { voter: 'alice', author: 'bob', permlink: 'post-1', weight: 10000 }]]
    ])

    const follow = packetToQueueActions(basePacket([
      { type: 'custom_json', id: 'follow', account: 'alice', target: 'bob' }
    ]), { account: 'alice', now: NOW, storage })
    expect(follow[0][0]).toBe('alice')
    expect(follow[0][1]).toBe('posting')
    expect(follow[0][2][0]).toBe('custom_json')
    expect(follow[0][2][1]).toMatchObject({
      required_auths: [],
      required_posting_auths: ['alice'],
      id: 'follow'
    })
    expect(JSON.parse(follow[0][2][1].json)).toEqual(['follow', { follower: 'alice', following: 'bob', what: ['blog'] }])

    const unfollow = packetToQueueActions(basePacket([
      { type: 'custom_json', id: 'follow', account: 'alice', target: 'bob', unfollow: true }
    ]), { account: 'alice', now: NOW, storage })
    expect(JSON.parse(unfollow[0][2][1].json)).toEqual(['follow', { follower: 'alice', following: 'bob', what: [] }])

    const community = packetToQueueActions(basePacket([
      { type: 'custom_json', id: 'community', account: 'alice', community: 'hive-123456', action: 'unsubscribe' }
    ]), { account: 'alice', now: NOW, storage })
    expect(community[0][1]).toBe('posting')
    expect(community[0][2][1].id).toBe('community')
    expect(JSON.parse(community[0][2][1].json)).toEqual(['unsubscribe', { community: 'hive-123456' }])
  })

  it('maps proposal and witness actions with the active key', () => {
    const storage = memoryStorage()
    const proposal = packetToQueueActions(basePacket([
      { type: 'update_proposal_votes', voter: 'alice', proposal_ids: [12, 34], approve: true }
    ]), { account: 'alice', now: NOW, storage })
    expect(proposal).toEqual([
      ['alice', 'active', ['update_proposal_votes', { voter: 'alice', proposal_ids: [12, 34], approve: true, extensions: [] }]]
    ])

    const witness = packetToQueueActions(basePacket([
      { type: 'account_witness_vote', account: 'alice', witness: 'good-witness', approve: false }
    ]), { account: 'alice', now: NOW, storage })
    expect(witness).toEqual([
      ['alice', 'active', ['account_witness_vote', { account: 'alice', witness: 'good-witness', approve: false }]]
    ])
  })

  it('maps limit order create and cancel with active key shapes', () => {
    const storage = memoryStorage()
    const expiration = new Date(NOW + 3 * HOUR).toISOString().slice(0, 19)
    const created = packetToQueueActions(basePacket([
      { type: 'limit_order_create', owner: 'alice', amountToSell: '10', minToReceive: '9.5', assetToSell: 'HBD', assetToReceive: 'HIVE', expiration }
    ]), { account: 'alice', now: NOW, storage })
    expect(created).toHaveLength(1)
    expect(created[0][0]).toBe('alice')
    expect(created[0][1]).toBe('active')
    const createOp = created[0][2]
    expect(createOp[0]).toBe('limit_order_create')
    expect(createOp[1]).toMatchObject({
      owner: 'alice',
      amount_to_sell: '10.000 HBD',
      min_to_receive: '9.500 HIVE',
      fill_or_kill: false,
      expiration
    })
    expect(Number.isInteger(createOp[1].orderid)).toBe(true)
    expect(createOp[1].orderid).toBeGreaterThan(0)
    expect(createOp[1].orderid).toBeLessThanOrEqual(4294967295)

    const defaulted = packetToQueueActions(basePacket([
      { type: 'limit_order_create', amountToSell: '1', minToReceive: '1', assetToSell: 'HIVE', assetToReceive: 'HBD' }
    ]), { account: 'alice', now: NOW, storage })
    expect(defaulted[0][2][1].expiration).toBe(new Date(NOW + 7 * DAY).toISOString().slice(0, 19))
    expect(defaulted[0][2][1].owner).toBe('alice')

    const cancel = packetToQueueActions(basePacket([
      { type: 'limit_order_cancel', owner: 'alice', orderId: 42 }
    ]), { account: 'alice', now: NOW, storage })
    expect(cancel).toEqual([
      ['alice', 'active', ['limit_order_cancel', { owner: 'alice', orderid: 42 }]]
    ])

    const expiredOrder = basePacket([
      { type: 'limit_order_create', owner: 'alice', amountToSell: '1', minToReceive: '1', assetToSell: 'HBD', assetToReceive: 'HIVE', expiration: new Date(NOW - HOUR).toISOString().slice(0, 19) }
    ])
    expectActionError(() => packetToQueueActions(expiredOrder, { account: 'alice', now: NOW, storage }), 'order-expired')
  })

  it('rejects missing accounts, mismatches, expiry and already-used packets', () => {
    const storage = memoryStorage()
    const packet = basePacket([transfer({ from: 'alice' })])
    const digest = computePacketDigest(packet)

    expectActionError(() => packetToQueueActions(packet, { account: '', now: NOW, storage }), 'account-required')
    expectActionError(() => packetToQueueActions(packet, { account: 'Alice', now: NOW, storage }), 'invalid-account')
    expectActionError(() => packetToQueueActions(packet, { account: 'carol', now: NOW, storage }), 'account-mismatch')
    expectActionError(() => packetToQueueActions(packet, { account: 'alice', now: CREATED + HOUR, storage }), 'expired')

    markPacketUsed(packet.id, digest, { storage, now: NOW })
    expectActionError(() => packetToQueueActions(packet, { account: 'alice', now: NOW, storage }), 'already-used')
  })
})

describe('packet digest and used-packet dedupe', () => {
  it('computes a stable canonical SHA-256 digest and changes on tamper', () => {
    const packet = basePacket([
      transfer({ amount: '1', memo: 'x' })
    ], { id: 'ACT-digest', title: 'Title', origin: 'https://banksia.io' })

    const reordered = {
      actions: [{ memo: 'x', asset: 'HIVE', amount: '1.000', to: 'bob', type: 'transfer' }],
      origin: 'https://banksia.io',
      title: 'Title',
      expiresAt: packet.expiresAt,
      createdAt: packet.createdAt,
      id: packet.id,
      v: 1
    }
    const digest = computePacketDigest(packet)
    expect(digest).toMatch(/^[0-9a-f]{64}$/)
    expect(computePacketDigest(reordered)).toBe(digest)

    const tamperedAmount = {
      ...packet,
      actions: [{ ...packet.actions[0], amount: '1.001' }]
    }
    const tamperedTo = {
      ...packet,
      actions: [{ ...packet.actions[0], to: 'carol' }]
    }
    const tamperedTitle = { ...packet, title: 'Other title' }
    const tamperedId = { ...packet, id: 'ACT-digest-2' }
    expect(computePacketDigest(tamperedAmount)).not.toBe(digest)
    expect(computePacketDigest(tamperedTo)).not.toBe(digest)
    expect(computePacketDigest(tamperedTitle)).not.toBe(digest)
    expect(computePacketDigest(tamperedId)).not.toBe(digest)

    expectActionError(() => computePacketDigest(null), 'invalid-packet')
  })

  it('marks and detects used packets by id or digest in bounded localStorage state', () => {
    const storage = memoryStorage()
    expect(isPacketUsed('', 'digest', { storage })).toBe(false)
    expect(isPacketUsed('ACT-1', 'digest-1', { storage })).toBe(false)
    expect(markPacketUsed('', 'digest-1', { storage })).toBe(false)
    expect(markPacketUsed('ACT-1', '', { storage })).toBe(false)

    expect(markPacketUsed('ACT-1', 'digest-1', { storage, now: NOW })).toBe(true)
    expect(isPacketUsed('ACT-1', 'digest-1', { storage })).toBe(true)
    expect(isPacketUsed('ACT-1', 'other-digest', { storage })).toBe(true)
    expect(isPacketUsed('ACT-2', 'digest-1', { storage })).toBe(true)
    expect(isPacketUsed('ACT-2', 'digest-2', { storage })).toBe(false)

    const stored = JSON.parse(storage.getItem(SEEN_STORAGE_KEY))
    expect(stored.v).toBe(1)
    expect(stored.entries).toHaveLength(1)
    expect(stored.entries[0]).toEqual({ id: 'ACT-1', digest: 'digest-1', usedAt: NOW })

    expect(markPacketUsed('ACT-1', 'digest-1', { storage, now: NOW + 1 })).toBe(true)
    const updated = JSON.parse(storage.getItem(SEEN_STORAGE_KEY))
    expect(updated.entries).toHaveLength(1)
    expect(updated.entries[0].usedAt).toBe(NOW + 1)
  })

  it('keeps the seen list bounded to the newest entries and tolerates broken storage', () => {
    const storage = memoryStorage()
    for (let i = 0; i < MAX_SEEN_ENTRIES + 5; i++) {
      expect(markPacketUsed('ACT-' + i, 'digest-' + i, { storage, now: NOW + i })).toBe(true)
    }
    const stored = JSON.parse(storage.getItem(SEEN_STORAGE_KEY))
    expect(stored.entries).toHaveLength(MAX_SEEN_ENTRIES)
    expect(isPacketUsed('ACT-0', 'digest-0', { storage })).toBe(false)
    expect(isPacketUsed('ACT-4', 'digest-4', { storage })).toBe(false)
    expect(isPacketUsed('ACT-5', 'digest-5', { storage })).toBe(true)
    expect(isPacketUsed('ACT-' + (MAX_SEEN_ENTRIES + 4), 'digest-' + (MAX_SEEN_ENTRIES + 4), { storage })).toBe(true)

    const broken = memoryStorage({ [SEEN_STORAGE_KEY]: '{broken' })
    expect(isPacketUsed('ACT-1', 'digest-1', { storage: broken })).toBe(false)
    expect(markPacketUsed('ACT-1', 'digest-1', { storage: broken, now: NOW })).toBe(true)
    expect(isPacketUsed('ACT-1', 'digest-1', { storage: broken })).toBe(true)

    const throwing = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') }
    }
    expect(isPacketUsed('ACT-1', 'digest-1', { storage: throwing })).toBe(false)
    expect(markPacketUsed('ACT-1', 'digest-1', { storage: throwing })).toBe(false)
  })
})

function packetToNormalized (packet) {
  return validateActionPacket(packet, { now: NOW }).packet
}
