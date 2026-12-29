import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  evaluateQueueAction,
  listGuardAudit,
  normalizeGuardPolicy,
  saveGuardState,
  setPanicLock
} from '../../src/services/security/signingGuard'
import {
  createPasskeyApproval,
  guardDirectSigning,
  runGuardGate
} from '../../src/services/security/signingGate'
import { installFakePasskeys } from './fakePasskey'

const ACCOUNT = 'alice'
const ORIGIN = 'https://banksia.io'
const NOW = Date.UTC(2026, 0, 15, 12, 0, 0)
const OPERATIONS = [['transfer', { from: ACCOUNT, to: 'bob', amount: '1.000 HBD', memo: '' }]]

function policy (overrides = {}) {
  return normalizeGuardPolicy({
    enabled: true,
    ...overrides
  })
}

function enforcePolicy (overrides = {}, storage) {
  saveGuardState({
    policies: {
      [ACCOUNT]: policy({ recipientAllowlist: ['bob'], ...overrides })
    }
  }, storage)
}

function vmWithDialog (answer = '') {
  return {
    loggedInUser: ACCOUNT,
    $q: {
      notify: vi.fn(),
      dialog: vi.fn(() => ({
        onOk: fn => fn(answer),
        onCancel: vi.fn()
      }))
    }
  }
}

function fixedPasskeys () {
  const fake = installFakePasskeys()
  const prf = new Uint8Array(32).fill(7)
  const rawId = new Uint8Array(16).fill(5)
  fake.credentials.get = async () => ({
    rawId,
    getClientExtensionResults: () => ({ prf: { enabled: true, results: { first: prf } } })
  })
  return fake
}

describe('guard direct signing gate', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('blocks direct signing under panic lock and retains the audit entry', async () => {
    enforcePolicy()
    setPanicLock(ACCOUNT, true)
    const vm = { loggedInUser: ACCOUNT, $q: { notify: vi.fn() } }

    const result = await guardDirectSigning(vm, {
      keyType: 'active',
      operations: OPERATIONS,
      origin: ORIGIN,
      now: NOW
    })

    expect(result).toMatchObject({ ok: false, blocked: true })
    expect(result.error).toMatch(/Panic lock is active/)
    expect(vm.$q.notify).toHaveBeenCalled()
    expect(listGuardAudit(ACCOUNT)[0]).toMatchObject({ decision: 'blocked' })
  })

  it('fails closed when passkey approval is required but no approval dialog exists', async () => {
    enforcePolicy({ requirePasskeyApproval: true })
    const vm = { loggedInUser: ACCOUNT, $q: { notify: vi.fn() } }

    const result = await guardDirectSigning(vm, {
      keyType: 'active',
      operations: OPERATIONS,
      origin: ORIGIN,
      now: NOW
    })

    expect(result).toMatchObject({ ok: false, blocked: true })
    expect(result.error).toMatch(/passkey approval/i)
    expect(listGuardAudit(ACCOUNT)[0]).toMatchObject({ decision: 'blocked' })
  })

  it('creates, seals and proves a passkey approval before allowing signing', async () => {
    enforcePolicy({ requirePasskeyApproval: true })
    const fake = fixedPasskeys()
    try {
      const vm = vmWithDialog('')
      const result = await guardDirectSigning(vm, {
        keyType: 'active',
        operations: OPERATIONS,
        origin: ORIGIN,
        now: NOW
      })

      expect(result.ok).toBe(true)
      expect(result.approval.created).toBe(true)
      expect(result.approval.opened).toMatchObject({
        account: ACCOUNT,
        keyType: 'active',
        origin: ORIGIN
      })
      expect(listGuardAudit(ACCOUNT)[0]).toMatchObject({ decision: 'approved' })
    } finally {
      fake.restore()
    }
  })

  it('accepts a pasted digest-bound token only when it opens for the exact action', async () => {
    enforcePolicy({ requirePasskeyApproval: true })
    const fake = fixedPasskeys()
    try {
      const { token } = await createPasskeyApproval({
        account: ACCOUNT,
        keyType: 'active',
        operations: OPERATIONS,
        origin: ORIGIN,
        now: NOW
      })
      const accepted = await guardDirectSigning(vmWithDialog(JSON.stringify(token)), {
        keyType: 'active',
        operations: OPERATIONS,
        origin: ORIGIN,
        now: NOW
      })
      expect(accepted.ok).toBe(true)
      expect(accepted.approval.created).toBe(false)

      const rejected = await guardDirectSigning(vmWithDialog(JSON.stringify(token)), {
        keyType: 'active',
        operations: [['transfer', { from: ACCOUNT, to: 'bob', amount: '2.000 HBD', memo: '' }]],
        origin: ORIGIN,
        now: NOW
      })
      expect(rejected).toMatchObject({ ok: false, blocked: true })
      expect(rejected.error).toMatch(/does not match/i)
    } finally {
      fake.restore()
    }
  })

  it('pauses auto-send when passkey approval is required and records review', async () => {
    enforcePolicy({ requirePasskeyApproval: true })
    const vm = { loggedInUser: ACCOUNT, $q: { notify: vi.fn() } }
    const action = [ACCOUNT, 'active', OPERATIONS]

    const result = await runGuardGate(vm, action, { auto: true, origin: ORIGIN, now: NOW })

    expect(result).toMatchObject({ ok: false, reviewRequired: true })
    expect(result.error).toMatch(/Passkey approval requires a manual action/)
    expect(evaluateQueueAction({ account: ACCOUNT, action, origin: ORIGIN, now: NOW }).requiresPasskeyApproval).toBe(true)
    expect(listGuardAudit(ACCOUNT)[0]).toMatchObject({ decision: 'review-required' })
  })
})
