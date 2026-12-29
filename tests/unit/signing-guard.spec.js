import { describe, expect, it, vi } from 'vitest'
import {
  GUARD_CONFIRMATION_PHRASE,
  GUARD_STORAGE_KEY,
  GUARD_VERSION,
  MAX_GUARD_AUDIT,
  emptyGuardState,
  evaluateQueueAction,
  evaluateSigningPolicy,
  listGuardAudit,
  loadGuardState,
  normalizeGuardPolicy,
  recordGuardAudit,
  saveGuardState,
  setPanicLock
} from '../../src/services/security/signingGuard'

const NOON_UTC = Date.UTC(2026, 0, 15, 12, 0, 0)

function memoryStorage (initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: vi.fn(key => (data.has(key) ? data.get(key) : null)),
    setItem: vi.fn((key, value) => { data.set(key, String(value)) }),
    removeItem: vi.fn(key => { data.delete(key) })
  }
}

function basePolicy (overrides = {}) {
  return {
    enabled: true,
    panicLocked: false,
    maxPerOp: { HIVE: null, HBD: null },
    dailyCap: { HIVE: null, HBD: null },
    recipientAllowlist: ['bob'],
    holdNewRecipients: true,
    blockAuthorityChanges: true,
    blockOwnerChanges: true,
    quietHours: { enabled: false, start: '22:00', end: '07:00', timezoneOffsetMinutes: null },
    requireTypedConfirmation: false,
    ...overrides
  }
}

function transfer (to = 'bob', amount = '1.000 HIVE') {
  return ['transfer', { from: 'alice', to, amount, memo: '' }]
}

function evaluate ({ policy = basePolicy(), operations = [transfer()], now = NOON_UTC, ...rest } = {}) {
  return evaluateSigningPolicy({
    policy,
    account: 'alice',
    keyType: 'active',
    operations,
    now,
    ...rest
  })
}

describe('Banksia Guard storage and normalization', () => {
  it('loads a normalized empty state from missing, corrupt or unreadable storage', () => {
    expect(loadGuardState(memoryStorage())).toEqual(emptyGuardState())
    expect(loadGuardState(memoryStorage({ [GUARD_STORAGE_KEY]: '{not-json' }))).toEqual(emptyGuardState())
    expect(loadGuardState(memoryStorage({ [GUARD_STORAGE_KEY]: '[]' }))).toEqual(emptyGuardState())
    expect(loadGuardState({
      getItem: vi.fn(() => { throw new Error('blocked') }),
      setItem: vi.fn()
    })).toEqual(emptyGuardState())
    expect(loadGuardState(memoryStorage({ [GUARD_STORAGE_KEY]: JSON.stringify({ version: 99, policies: 'bad', audit: {} }) }))).toEqual({
      ...emptyGuardState(),
      version: GUARD_VERSION
    })
  })

  it('normalizes policy fields, caps, allowlist and quiet hours', () => {
    const policy = normalizeGuardPolicy({
      enabled: true,
      panicLocked: 'true',
      maxPerOp: { hive: '2.5', HBD: '-1' },
      dailyCap: { HIVE: 0, HBD: '3.25' },
      recipientAllowlist: ['Alice', 'bob', 'bad name', 'alice', '@carol'],
      holdNewRecipients: false,
      blockAuthorityChanges: false,
      blockOwnerChanges: false,
      quietHours: { enabled: true, start: '7:05', end: '25:00', timezoneOffsetMinutes: '90.4' },
      requireTypedConfirmation: true,
      requirePasskeyApproval: true
    })
    expect(policy).toEqual({
      enabled: true,
      panicLocked: true,
      maxPerOp: { HIVE: 2.5, HBD: 0 },
      dailyCap: { HIVE: 0, HBD: 3.25 },
      recipientAllowlist: ['alice', 'bob', 'carol'],
      holdNewRecipients: false,
      blockAuthorityChanges: false,
      blockOwnerChanges: false,
      quietHours: { enabled: true, start: '07:05', end: '07:00', timezoneOffsetMinutes: 90 },
      requireTypedConfirmation: true,
      requirePasskeyApproval: true
    })

    const defaults = normalizeGuardPolicy({})
    expect(defaults.enabled).toBe(false)
    expect(defaults.holdNewRecipients).toBe(true)
    expect(defaults.blockAuthorityChanges).toBe(true)
    expect(defaults.blockOwnerChanges).toBe(true)
    expect(defaults.requirePasskeyApproval).toBe(false)
    expect(defaults.quietHours).toEqual({
      enabled: false,
      start: '22:00',
      end: '07:00',
      timezoneOffsetMinutes: null
    })
  })

  it('saves and reloads normalized policies and bounded audit entries', () => {
    const storage = memoryStorage()
    const audit = Array.from({ length: MAX_GUARD_AUDIT + 5 }, (_, index) => ({
      id: `entry-${index}`,
      account: 'Alice',
      keyType: 'ACTIVE',
      summary: `Transfer ${index}`,
      decision: 'allowed',
      timestamp: 1000 + index,
      aggregate: { hive: index, HBD: 0 },
      reasons: ['ok']
    }))
    const saved = saveGuardState({
      policies: {
        Alice: {
          enabled: true,
          maxPerOp: { HIVE: 5 },
          recipientAllowlist: ['Bob']
        }
      },
      audit
    }, storage)

    expect(saved.version).toBe(GUARD_VERSION)
    expect(saved.policies.alice.maxPerOp.HIVE).toBe(5)
    expect(saved.policies.alice.recipientAllowlist).toEqual(['bob'])
    expect(saved.audit).toHaveLength(MAX_GUARD_AUDIT)
    expect(saved.audit[0].id).toBe('entry-5')
    expect(saved.audit.at(-1).account).toBe('alice')

    const loaded = loadGuardState(storage)
    expect(loaded).toEqual(saved)
    expect(loaded.audit.at(-1).keyType).toBe('active')
  })
})

describe('Banksia Guard signing policy evaluation', () => {
  it('allows when the guard is disabled even if other limits would block', () => {
    const result = evaluate({
      policy: basePolicy({
        enabled: false,
        maxPerOp: { HIVE: 0.5, HBD: null },
        dailyCap: { HIVE: 0.5, HBD: null },
        quietHours: { enabled: true, start: '00:00', end: '23:59', timezoneOffsetMinutes: 0 }
      }),
      operations: [transfer('stranger', '100.000 HIVE')]
    })

    expect(result).toMatchObject({
      allow: true,
      blocked: false,
      requiresConfirmation: false,
      reasons: [],
      warnings: [],
      aggregate: { HIVE: 100, HBD: 0 }
    })
  })

  it('blocks malformed or empty signing operations', () => {
    const result = evaluate({ operations: [] })
    expect(result.allow).toBe(false)
    expect(result.blocked).toBe(true)
    expect(result.reasons[0]).toMatch(/No signing operation/i)
  })

  it('treats a zero cap as blocking spending of that asset', () => {
    const result = evaluate({
      policy: basePolicy({ maxPerOp: { HIVE: 0, HBD: null }, holdNewRecipients: false })
    })
    expect(result.blocked).toBe(true)
    expect(result.reasons[0]).toMatch(/HIVE per-operation cap exceeded/)
  })

  it('allows an under-limit transfer to an allowlisted recipient', () => {
    const result = evaluate({
      policy: basePolicy({
        maxPerOp: { HIVE: 5, HBD: 5 },
        dailyCap: { HIVE: 10, HBD: 10 }
      })
    })

    expect(result).toEqual({
      allow: true,
      blocked: false,
      requiresConfirmation: false,
      requiresPasskeyApproval: false,
      reasons: [],
      warnings: [],
      summary: expect.stringContaining('HIVE'),
      aggregate: { HIVE: 1, HBD: 0 }
    })
  })

  it('treats transfer_to_vesting as a transfer with caps, recipients and holds', () => {
    const op = to => ['transfer_to_vesting', { from: 'alice', to, amount: '4.000 HIVE' }]
    const result = evaluate({
      policy: basePolicy({ maxPerOp: { HIVE: 5, HBD: null } }),
      operations: [op('bob')]
    })
    expect(result.allow).toBe(true)
    expect(result.aggregate).toEqual({ HIVE: 4, HBD: 0 })
    expect(result.requiresConfirmation).toBe(false)

    const capped = evaluate({
      policy: basePolicy({ maxPerOp: { HIVE: 3, HBD: null } }),
      operations: [op('bob')]
    })
    expect(capped.blocked).toBe(true)
    expect(capped.reasons[0]).toMatch(/HIVE per-operation cap exceeded/)

    const held = evaluate({ operations: [op('carol')] })
    expect(held.allow).toBe(true)
    expect(held.requiresConfirmation).toBe(true)
    expect(held.reasons).toContain('New recipient @carol is not in the allowlist.')
  })

  it('aggregates escrow transfers in both assets and checks both counterparties', () => {
    const escrow = (to = 'bob', agent = 'agent') => ['escrow_transfer', {
      from: 'alice',
      to,
      agent,
      escrow_id: 1,
      hbd_amount: '2.000 HBD',
      hive_amount: '3.000 HIVE',
      fee: '0.010 HIVE',
      ratification_deadline: '2026-01-20T00:00:00',
      escrow_expiration: '2026-01-21T00:00:00',
      json_meta: '{}'
    }]

    const allowed = evaluate({
      policy: basePolicy({
        recipientAllowlist: ['bob', 'agent'],
        maxPerOp: { HIVE: 4, HBD: 3 }
      }),
      operations: [escrow()]
    })
    expect(allowed.allow).toBe(true)
    expect(allowed.aggregate).toEqual({ HIVE: 3.01, HBD: 2 })
    expect(allowed.requiresConfirmation).toBe(false)

    const capped = evaluate({
      policy: basePolicy({
        recipientAllowlist: ['bob', 'agent'],
        maxPerOp: { HIVE: 2, HBD: null }
      }),
      operations: [escrow()]
    })
    expect(capped.blocked).toBe(true)
    expect(capped.reasons.join(' ')).toMatch(/HIVE per-operation cap exceeded/)

    const agentHeld = evaluate({ operations: [escrow('bob', 'carol')] })
    expect(agentHeld.allow).toBe(true)
    expect(agentHeld.requiresConfirmation).toBe(true)
    expect(agentHeld.reasons).toContain('New recipient @carol is not in the allowlist.')
  })

  it('reports requiresPasskeyApproval only when the policy enables it and signing is not blocked', () => {
    const enabled = evaluate({ policy: basePolicy({ requirePasskeyApproval: true }) })
    expect(enabled.allow).toBe(true)
    expect(enabled.requiresPasskeyApproval).toBe(true)

    const blocked = evaluate({
      policy: basePolicy({ requirePasskeyApproval: true, panicLocked: true })
    })
    expect(blocked.blocked).toBe(true)
    expect(blocked.requiresPasskeyApproval).toBe(false)
  })

  it('blocks per-operation caps and aggregates amounts across a batch', () => {
    const policy = basePolicy({
      maxPerOp: { HIVE: 5, HBD: 2 }
    })
    const batch = [
      transfer('bob', '3.000 HIVE'),
      ['transfer_to_savings', { from: 'alice', to: 'bob', amount: '2.000 HBD' }],
      ['convert', { owner: 'alice', amount: '1.500 HBD' }]
    ]

    const allowed = evaluate({ policy, operations: batch.slice(0, 2) })
    expect(allowed.allow).toBe(true)
    expect(allowed.aggregate).toEqual({ HIVE: 3, HBD: 2 })

    const blocked = evaluate({ policy, operations: batch })
    expect(blocked.allow).toBe(false)
    expect(blocked.blocked).toBe(true)
    expect(blocked.aggregate).toEqual({ HIVE: 3, HBD: 3.5 })
    expect(blocked.reasons).toEqual(expect.arrayContaining([
      expect.stringMatching(/HBD per-operation cap exceeded/)
    ]))
  })

  it('evaluates transfer-like queue batches and retains the operation summary', () => {
    const storage = memoryStorage()
    saveGuardState({
      policies: {
        alice: basePolicy({ maxPerOp: { HIVE: 10, HBD: 10 }, holdNewRecipients: false })
      }
    }, storage)
    const action = [
      'alice',
      'active',
      [
        transfer('bob', '2.000 HIVE'),
        ['transfer_from_savings', { from: 'alice', request_id: 1, to: 'bob', amount: '1.000 HBD', memo: '' }],
        ['recurrent_transfer', { from: 'alice', to: 'bob', amount: '3.000 HIVE', memo: '', recurrence: 24, executions: 2, extensions: [] }]
      ]
    ]

    const result = evaluateQueueAction({ account: 'alice', action, now: NOON_UTC, storage })
    expect(result.allow).toBe(true)
    expect(result.aggregate).toEqual({ HIVE: 8, HBD: 1 })
    expect(result.summary).toContain('HIVE')
    expect(result.summary).toContain('HBD')

    const capped = evaluateQueueAction({
      account: 'alice',
      action,
      now: NOON_UTC,
      storage,
      policy: basePolicy({ maxPerOp: { HIVE: 4, HBD: null }, holdNewRecipients: false })
    })
    expect(capped.blocked).toBe(true)
    expect(capped.reasons[0]).toMatch(/HIVE per-operation cap exceeded/)
  })

  it('handles decimal cap boundaries without floating-point false positives', () => {
    const policy = basePolicy({ maxPerOp: { HIVE: 0.3, HBD: null } })
    const result = evaluate({
      policy,
      operations: [
        transfer('bob', '0.100 HIVE'),
        transfer('bob', '0.200 HIVE')
      ]
    })
    expect(result.allow).toBe(true)
    expect(result.aggregate).toEqual({ HIVE: 0.3, HBD: 0 })
  })

  it('holds new recipients for confirmation and honors the explicit one-time override', () => {
    const transferToCarol = [transfer('carol', '1.000 HIVE')]

    const held = evaluate({ operations: transferToCarol })
    expect(held.allow).toBe(true)
    expect(held.blocked).toBe(false)
    expect(held.requiresConfirmation).toBe(true)
    expect(held.reasons).toContain('New recipient @carol is not in the allowlist.')

    const overridden = evaluate({
      operations: transferToCarol,
      allowNewRecipient: true
    })
    expect(overridden.allow).toBe(true)
    expect(overridden.requiresConfirmation).toBe(false)
    expect(overridden.warnings).toContain('New recipient @carol is not in the allowlist; allowed by this one-time confirmation.')

    const allowlisted = evaluate({ operations: [transfer('BOB', '1.000 HIVE')] })
    expect(allowlisted.requiresConfirmation).toBe(false)
    expect(allowlisted.warnings).toEqual([])
  })

  it('only warns for new recipients when holding new recipients is off', () => {
    const result = evaluate({
      policy: basePolicy({ holdNewRecipients: false }),
      operations: [transfer('carol', '1.000 HIVE')]
    })
    expect(result.allow).toBe(true)
    expect(result.requiresConfirmation).toBe(false)
    expect(result.warnings).toContain('New recipient @carol is not in the allowlist.')
  })

  it('blocks signing under panic lock and clears the lock without losing policy', () => {
    const storage = memoryStorage()
    saveGuardState({
      policies: {
        alice: basePolicy({ maxPerOp: { HIVE: 5, HBD: null } })
      }
    }, storage)

    const locked = setPanicLock('ALICE', true, storage)
    expect(locked.panicLocked).toBe(true)
    expect(locked.enabled).toBe(true)
    expect(locked.maxPerOp.HIVE).toBe(5)
    expect(locked.recipientAllowlist).toEqual(['bob'])

    const action = ['alice', 'active', transfer()]
    const blocked = evaluateQueueAction({ account: 'alice', action, now: NOON_UTC, storage })
    expect(blocked).toMatchObject({ allow: false, blocked: true, requiresConfirmation: false })
    expect(blocked.reasons[0]).toMatch(/Panic lock is active/)
    expect(blocked.aggregate).toEqual({ HIVE: 1, HBD: 0 })

    const unlocked = setPanicLock('alice', false, storage)
    expect(unlocked.panicLocked).toBe(false)
    expect(evaluateQueueAction({ account: 'alice', action, now: NOON_UTC, storage }).allow).toBe(true)
    expect(() => setPanicLock('', true, storage)).toThrow(/account/i)
  })

  it('blocks quiet hours using explicit time and timezone offset', () => {
    const nightPolicy = basePolicy({
      quietHours: { enabled: true, start: '22:00', end: '07:00', timezoneOffsetMinutes: 0 },
      holdNewRecipients: false
    })

    const late = evaluate({
      policy: nightPolicy,
      now: Date.UTC(2026, 0, 15, 23, 30)
    })
    expect(late.blocked).toBe(true)
    expect(late.reasons[0]).toMatch(/Quiet hours \(22:00–07:00\)/)

    expect(evaluate({ policy: nightPolicy, now: Date.UTC(2026, 0, 15, 6, 59) }).blocked).toBe(true)
    expect(evaluate({ policy: nightPolicy, now: Date.UTC(2026, 0, 15, 7, 0) }).allow).toBe(true)
    expect(evaluate({ policy: nightPolicy, now: Date.UTC(2026, 0, 15, 12, 0) }).allow).toBe(true)

    const offsetPolicy = basePolicy({
      quietHours: { enabled: true, start: '22:00', end: '07:00', timezoneOffsetMinutes: 120 },
      holdNewRecipients: false
    })
    // 20:30 UTC is 22:30 at UTC+2; 19:30 UTC is 21:30.
    expect(evaluate({ policy: offsetPolicy, now: Date.UTC(2026, 0, 15, 20, 30) }).blocked).toBe(true)
    expect(evaluate({ policy: offsetPolicy, now: Date.UTC(2026, 0, 15, 19, 30) }).allow).toBe(true)
  })

  it('blocks authority and owner changes according to policy and allows metadata updates', () => {
    const activeUpdate = ['account_update', { account: 'alice', active: { weight_threshold: 1, account_auths: [], key_auths: [] } }]
    const ownerUpdate = ['account_update', { account: 'alice', owner: { weight_threshold: 1, account_auths: [], key_auths: [] } }]
    const metadataUpdate = ['account_update2', { account: 'alice', posting_json_metadata: '{"profile":{}}' }]

    const activeBlocked = evaluate({
      policy: basePolicy({ blockAuthorityChanges: true, blockOwnerChanges: false }),
      operations: [activeUpdate]
    })
    expect(activeBlocked.blocked).toBe(true)
    expect(activeBlocked.reasons).toContain('Authority changes are blocked by Banksia Guard.')

    const ownerBlocked = evaluate({
      policy: basePolicy({ blockAuthorityChanges: false, blockOwnerChanges: true }),
      operations: [ownerUpdate]
    })
    expect(ownerBlocked.blocked).toBe(true)
    expect(ownerBlocked.reasons).toContain('Owner authority changes are blocked by Banksia Guard.')

    const ownerReviewed = evaluate({
      policy: basePolicy({ blockAuthorityChanges: false, blockOwnerChanges: false }),
      operations: [ownerUpdate]
    })
    expect(ownerReviewed.allow).toBe(true)
    expect(ownerReviewed.warnings.some(warning => /authority/i.test(warning))).toBe(true)

    const metadataAllowed = evaluate({
      policy: basePolicy({ blockAuthorityChanges: true, blockOwnerChanges: true }),
      operations: [metadataUpdate]
    })
    expect(metadataAllowed).toMatchObject({ allow: true, blocked: false, warnings: [] })

    const memoWarning = evaluate({
      policy: basePolicy({ blockAuthorityChanges: false, blockOwnerChanges: false }),
      operations: [['account_update2', { account: 'alice', memo_key: 'STM...' }]]
    })
    expect(memoWarning.allow).toBe(true)
    expect(memoWarning.warnings.some(warning => /memo key/i.test(warning))).toBe(true)
  })

  it('blocks a batch when any operation changes blocked authority', () => {
    const result = evaluate({
      policy: basePolicy({ maxPerOp: { HIVE: 5, HBD: null } }),
      operations: [
        transfer('bob', '2.000 HIVE'),
        ['account_update', { account: 'alice', owner: { weight_threshold: 1, account_auths: [], key_auths: [] } }]
      ]
    })
    expect(result.aggregate).toEqual({ HIVE: 2, HBD: 0 })
    expect(result.blocked).toBe(true)
    expect(result.reasons).toEqual(expect.arrayContaining([
      'Owner authority changes are blocked by Banksia Guard.',
      'Authority changes are blocked by Banksia Guard.'
    ]))
  })

  it('reviews limit orders and unknown operations and aggregates their amounts', () => {
    const limit = evaluate({
      policy: basePolicy({ maxPerOp: { HIVE: null, HBD: 2 }, holdNewRecipients: false }),
      operations: [['limit_order_create', {
        owner: 'alice',
        orderid: 1,
        amount_to_sell: '2.500 HBD',
        min_to_receive: '1.000 HIVE',
        fill_or_kill: false,
        expiration: '2026-01-16T00:00:00'
      }]]
    })
    expect(limit.aggregate).toEqual({ HIVE: 0, HBD: 2.5 })
    expect(limit.blocked).toBe(true)
    expect(limit.warnings).toContain('Limit order: review the price and total before signing.')

    const convert = evaluate({
      policy: basePolicy({ maxPerOp: { HIVE: 2, HBD: null } }),
      operations: [['convert', { owner: 'alice', requestid: 1, amount: '1.500 HIVE' }]]
    })
    expect(convert.allow).toBe(true)
    expect(convert.aggregate).toEqual({ HIVE: 1.5, HBD: 0 })

    const unknown = evaluate({
      policy: basePolicy({ holdNewRecipients: false }),
      operations: [['mystery_operation', { owner: 'alice' }]]
    })
    expect(unknown.allow).toBe(true)
    expect(unknown.requiresConfirmation).toBe(true)
    expect(unknown.warnings).toContain('Unknown operation "mystery_operation" — review before signing.')
    expect(unknown.reasons).toContain('Unknown operation "mystery_operation" requires confirmation before signing.')

    const vote = evaluate({
      policy: basePolicy(),
      keyType: 'posting',
      operations: [['vote', { voter: 'alice', author: 'bob', permlink: 'post', weight: 10000 }]]
    })
    expect(vote.allow).toBe(true)
    expect(vote.warnings).toEqual([])
  })

  it('requires typed confirmation for every action when configured', () => {
    const result = evaluate({
      policy: basePolicy({ requireTypedConfirmation: true })
    })
    expect(result.allow).toBe(true)
    expect(result.requiresConfirmation).toBe(true)
    expect(result.reasons).toContain('Typed confirmation is required by Banksia Guard.')
    expect(GUARD_CONFIRMATION_PHRASE).toBe('CONFIRM')
  })
})

describe('Banksia Guard daily cap and audit ledger', () => {
  it('sums recent approved and confirmed audit entries toward the daily cap', () => {
    const storage = memoryStorage()
    const policies = {
      alice: basePolicy({
        maxPerOp: { HIVE: null, HBD: null },
        dailyCap: { HIVE: 10, HBD: 10 },
        holdNewRecipients: false
      })
    }
    saveGuardState({ policies }, storage)

    recordGuardAudit({
      account: 'alice',
      keyType: 'active',
      summary: 'Earlier HIVE transfer',
      decision: 'allowed',
      timestamp: NOON_UTC - 2 * 60 * 60 * 1000,
      aggregate: { HIVE: 6 }
    }, storage)
    recordGuardAudit({
      account: 'alice',
      keyType: 'active',
      summary: 'Confirm HBD transfer',
      decision: 'confirmed',
      timestamp: NOON_UTC - 60 * 1000,
      aggregate: { HBD: 8 }
    }, storage)
    // Blocked, cancelled and older entries must not consume the cap.
    recordGuardAudit({
      account: 'alice',
      decision: 'blocked',
      timestamp: NOON_UTC - 60 * 1000,
      aggregate: { HIVE: 100, HBD: 100 }
    }, storage)
    recordGuardAudit({
      account: 'alice',
      decision: 'cancelled',
      timestamp: NOON_UTC - 60 * 1000,
      aggregate: { HIVE: 100, HBD: 100 }
    }, storage)
    recordGuardAudit({
      account: 'alice',
      decision: 'allowed',
      timestamp: NOON_UTC - 25 * 60 * 60 * 1000,
      aggregate: { HIVE: 100, HBD: 100 }
    }, storage)
    recordGuardAudit({
      account: 'bob',
      decision: 'allowed',
      timestamp: NOON_UTC - 60 * 1000,
      aggregate: { HIVE: 100, HBD: 100 }
    }, storage)

    const action = (amount, asset = 'HIVE') => ['alice', 'active', [transfer('carol', `${amount} ${asset}`)]]

    const under = evaluateQueueAction({ account: 'alice', action: action('4.000'), now: NOON_UTC, storage })
    expect(under.allow).toBe(true)
    expect(under.aggregate).toEqual({ HIVE: 4, HBD: 0 })

    const exact = evaluateQueueAction({ account: 'alice', action: action('2.000', 'HBD'), now: NOON_UTC, storage })
    expect(exact.allow).toBe(true)

    const exceededHive = evaluateQueueAction({ account: 'alice', action: action('4.001'), now: NOON_UTC, storage })
    expect(exceededHive.blocked).toBe(true)
    expect(exceededHive.reasons[0]).toMatch(/Daily HIVE cap exceeded/)
    expect(exceededHive.reasons[0]).toContain('6 HIVE')
    expect(exceededHive.reasons[0]).toContain('4.001 HIVE')

    const exceededHbd = evaluateQueueAction({ account: 'alice', action: action('2.001', 'HBD'), now: NOON_UTC, storage })
    expect(exceededHbd.blocked).toBe(true)
    expect(exceededHbd.reasons[0]).toMatch(/Daily HBD cap exceeded/)

    // The rolling 24-hour window releases old entries.
    const later = NOON_UTC + 25 * 60 * 60 * 1000
    const afterCooldown = evaluateQueueAction({ account: 'alice', action: action('9.000'), now: later, storage })
    expect(afterCooldown.allow).toBe(true)
  })

  it('records normalized append-only audit entries without private fields and filters by account', () => {
    const storage = memoryStorage()
    const first = recordGuardAudit({
      account: 'Alice',
      keyType: 'ACTIVE',
      summary: 'Transfer 1.000 HIVE to @bob',
      decision: 'ALLOWED',
      timestamp: 5000,
      aggregate: { hive: '1.000', HBD: 0 },
      reasons: ['Checked'],
      warnings: ['Note'],
      privateKey: '5K-private-material',
      operations: [transfer()]
    }, storage)
    expect(first).toMatchObject({
      account: 'alice',
      keyType: 'active',
      summary: 'Transfer 1.000 HIVE to @bob',
      decision: 'allowed',
      timestamp: 5000,
      aggregate: { HIVE: 1, HBD: 0 },
      reasons: ['Checked'],
      warnings: ['Note']
    })
    expect(first).not.toHaveProperty('privateKey')
    expect(first).not.toHaveProperty('operations')

    const second = recordGuardAudit({
      account: 'alice',
      summary: 'Blocked action',
      decision: 'blocked',
      timestamp: 6000,
      reasons: ['Cap exceeded']
    }, storage)
    const other = recordGuardAudit({
      account: 'bob',
      summary: 'Other account',
      decision: 'allowed',
      timestamp: 7000
    }, storage)

    expect(second.id).toBeTruthy()
    expect(other.account).toBe('bob')
    expect(recordGuardAudit({ summary: 'missing account' }, storage)).toBeNull()

    const all = listGuardAudit(undefined, storage)
    expect(all.map(entry => entry.timestamp)).toEqual([7000, 6000, 5000])

    const forAlice = listGuardAudit('ALICE', storage)
    expect(forAlice).toHaveLength(2)
    expect(forAlice[0].timestamp).toBe(6000)
    expect(forAlice[1].timestamp).toBe(5000)

    const rawStored = storage.getItem(GUARD_STORAGE_KEY)
    expect(rawStored).not.toContain('5K-private-material')
    expect(rawStored).not.toContain('posting_json_metadata')
  })

  it('keeps the newest audit entries when the ledger is bounded', () => {
    const now = Date.UTC(2026, 0, 15, 12, 0, 0)
    const storage = memoryStorage()
    recordGuardAudit({
      id: 'keep-oldest',
      account: 'alice',
      decision: 'allowed',
      timestamp: now - 30 * 60 * 60 * 1000,
      aggregate: { HIVE: 1 }
    }, storage)
    for (let index = 0; index < MAX_GUARD_AUDIT + 3; index++) {
      recordGuardAudit({
        account: 'alice',
        decision: 'allowed',
        timestamp: now + index,
        aggregate: { HIVE: 0 }
      }, storage)
    }
    const state = loadGuardState(storage)
    expect(state.audit).toHaveLength(MAX_GUARD_AUDIT)
    expect(state.audit[0].id).not.toBe('keep-oldest')
    expect(state.audit.at(-1).timestamp).toBe(now + MAX_GUARD_AUDIT + 2)
  })
})
