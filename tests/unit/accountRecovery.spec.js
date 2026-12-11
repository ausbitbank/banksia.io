import { describe, expect, it } from 'vitest'
import {
  DAY_MS,
  HOUR_MS,
  exposureSummary,
  keyReferencesSummary,
  normalizePendingRecoveryChange,
  normalizeRecoveryRequest,
  recoveryChecklist,
  recoveryFindings,
  recoveryLevel,
  recoveryWindow,
  summariseAuthorityHistory
} from '../../src/services/account/accountRecovery'

const NOW = Date.parse('2026-12-01T12:00:00Z')

function authority (key, weight = 1, threshold = 1, accounts = []) {
  return {
    weight_threshold: threshold,
    key_auths: key ? [[key, weight]] : [],
    account_auths: accounts
  }
}

function account (overrides = {}) {
  return {
    name: 'alice',
    owner: authority('STMowner'),
    active: authority('STMactive'),
    posting: authority('STMposting'),
    memo_key: 'STMmemo',
    recovery_account: 'trusted',
    last_owner_update: '2025-01-01T00:00:00',
    previous_owner_update: '2024-01-01T00:00:00',
    last_account_recovery: '1970-01-01T00:00:00',
    vesting_withdraw_rate: '0.000000 VESTS',
    next_vesting_withdrawal: '1969-12-31T23:59:59',
    proxy: '',
    savings_withdraw_requests: 0,
    ...overrides
  }
}

function row (name, data, timestamp, trxId = name + '-tx') {
  return [1, {
    op: [name, data],
    timestamp,
    trx_id: trxId,
    virtual_op: false
  }]
}

describe('summariseAuthorityHistory', () => {
  it('extracts authority changes and ignores metadata-only account_update2', () => {
    const rows = [
      row('account_update2', {
        account: 'alice',
        posting_json_metadata: '{"profile":{}}',
        json_metadata: ''
      }, '2026-11-20T12:00:00'),
      row('account_update', {
        account: 'alice',
        owner: authority('STMnewowner', 2, 2),
        memo_key: 'STMnewmemo'
      }, '2026-11-21T12:00:00'),
      row('change_recovery_account', {
        account_to_recover: 'alice',
        new_recovery_account: 'newtrustee'
      }, '2026-11-22T12:00:00')
    ]

    const events = summariseAuthorityHistory(rows, { account: 'alice', now: NOW })

    expect(events).toHaveLength(2)
    expect(events[0].kind).toBe('recovery-account-change')
    expect(events[1].summary).toBe('Owner and Memo key changed')
    expect(events[1].details).toContain('Owner: Key STMnewowner · weight 2')
  })

  it('keeps a recovery request and a completed recovery in the timeline', () => {
    const rows = [
      row('request_account_recovery', {
        recovery_account: 'trusted',
        account_to_recover: 'alice',
        new_owner_authority: authority('STMrecover')
      }, '2026-11-25T10:00:00'),
      row('recover_account', {
        account_to_recover: 'alice',
        new_owner_authority: authority('STMrecover'),
        recent_owner_authority: authority('STMold')
      }, '2026-11-25T11:00:00')
    ]

    const events = summariseAuthorityHistory(rows, { account: 'alice', now: NOW })

    expect(events.map(event => event.kind)).toEqual(['recovered', 'recovery-request'])
    expect(events[0].summary).toBe('Account recovered')
    expect(events[1].summary).toContain('@trusted')
  })

  it('keeps withdrawal route changes in the timeline', () => {
    const rows = [
      row('set_withdraw_vesting_route', {
        from_account: 'alice',
        to_account: 'bob',
        percent: 5000,
        auto_vest: true
      }, '2026-11-26T10:00:00'),
      row('set_withdraw_vesting_route', {
        from_account: 'alice',
        to_account: 'bob',
        percent: 0,
        auto_vest: false
      }, '2026-11-26T11:00:00')
    ]

    const events = summariseAuthorityHistory(rows, { account: 'alice', now: NOW })

    expect(events.map(event => event.kind)).toEqual(['withdraw-route-removed', 'withdraw-route'])
    expect(events[1].summary).toBe('Withdrawal route changed')
    expect(events[1].details).toEqual(['50% to @bob as VESTS'])
    expect(events[0].details).toEqual(['Removed the route to @bob'])
  })

  it('collapses repeated witness updates with the same signing key and caps witness noise', () => {
    const rows = []
    for (let index = 0; index < 10; index++) {
      rows.push(row('witness_update', {
        owner: 'alice',
        block_signing_key: index % 2 ? 'STMkeyA' : 'STMkeyB'
      }, '2026-11-' + String(index + 1).padStart(2, '0') + 'T00:00:00', 'witness-' + index))
    }
    rows.push(row('account_update', {
      account: 'alice',
      owner: authority('STMnew')
    }, '2026-11-11T00:00:00', 'owner-tx'))

    const events = summariseAuthorityHistory(rows, { account: 'alice', now: NOW })

    expect(events.some(event => event.kind === 'authority')).toBe(true)
    expect(events.filter(event => event.kind === 'witness')).toHaveLength(6)
  })

  it('collapses consecutive witness updates that keep the same signing key', () => {
    const rows = [1, 2, 3].map(index => row('witness_update', {
      owner: 'alice',
      block_signing_key: 'STMsamekey'
    }, '2026-11-0' + index + 'T00:00:00', 'witness-same-' + index))

    const events = summariseAuthorityHistory(rows, { account: 'alice', now: NOW })

    expect(events.filter(event => event.kind === 'witness')).toHaveLength(1)
  })
})

describe('recoveryWindow', () => {
  it('reports an open window from a previous owner authority inside 30 days', () => {
    const ownerHistory = [{
      id: 1,
      account: 'alice',
      previous_owner_authority: authority('STMold'),
      last_valid_time: '2026-11-20T12:00:00'
    }]
    const result = recoveryWindow({
      account: account({ last_owner_update: '2026-11-20T12:00:00' }),
      ownerHistory,
      now: NOW
    })

    expect(result.status).toBe('window-open')
    expect(result.changedRecently).toBe(true)
    expect(result.daysLeft).toBeCloseTo(19, 5)
    expect(result.eligible).toHaveLength(1)
  })

  it('warns when the owner changed recently but no previous authority is returned', () => {
    const result = recoveryWindow({
      account: account({ last_owner_update: '2026-11-28T12:00:00' }),
      ownerHistory: [],
      now: NOW
    })

    expect(result.status).toBe('window-missing')
    expect(result.changedRecently).toBe(true)
    expect(result.entries).toEqual([])
  })

  it('expires an authority after 30 days', () => {
    const result = recoveryWindow({
      account: account({ last_owner_update: '2026-10-01T00:00:00' }),
      ownerHistory: [{
        account: 'alice',
        previous_owner_authority: authority('STMold'),
        last_valid_time: '2026-10-01T00:00:00'
      }],
      now: NOW
    })

    expect(result.eligible).toEqual([])
    expect(result.status).toBe('history-available')
  })
})

describe('recovery request state', () => {
  it('normalises a pending request and its remaining hours', () => {
    const result = normalizeRecoveryRequest({
      id: 7,
      account_to_recover: 'alice',
      new_owner_authority: authority('STMnew'),
      expires: '2026-12-01T18:00:00'
    }, { now: NOW })

    expect(result.account).toBe('alice')
    expect(result.expired).toBe(false)
    expect(result.hoursLeft).toBeCloseTo(6, 5)
  })

  it('normalises a pending recovery account change', () => {
    const result = normalizePendingRecoveryChange({
      requests: [{
        account_to_recover: 'alice',
        recovery_account: 'newtrustee',
        effective_on: '2026-12-15T12:00:00'
      }]
    }, { now: NOW })

    expect(result.pending).toBe(true)
    expect(result.recoveryAccount).toBe('newtrustee')
    expect(result.daysLeft).toBeCloseTo(14, 5)
  })
})

describe('exposureSummary', () => {
  it('reports active power-down, recurring transfers, savings and a proxy', () => {
    const result = exposureSummary({
      account: account({
        vesting_withdraw_rate: '10.000000 VESTS',
        next_vesting_withdrawal: '2026-12-05T00:00:00',
        proxy: 'trustedproxy',
        savings_withdraw_requests: 1
      }),
      recurrentTransfers: [{ from: 'alice', to: 'bob' }],
      openOrders: [{}],
      now: NOW
    })

    expect(result.items.map(item => item.id)).toEqual(['powerdown', 'recurring', 'orders', 'savings', 'proxy'])
    expect(result.count).toBe(5)
  })

  it('does not call a completed or zero power-down active', () => {
    const result = exposureSummary({
      account: account({
        vesting_withdraw_rate: '0.000000 VESTS',
        next_vesting_withdrawal: '2026-12-05T00:00:00'
      }),
      now: NOW
    })

    expect(result.powerDown).toBe(false)
    expect(result.count).toBe(0)
  })

  it('reports a withdrawal route that sends Hive Power to another account', () => {
    const result = exposureSummary({
      account: account(),
      withdrawRoutes: [
        { id: 1, to_account: 'alice', percent: 5000, auto_vest: false },
        { id: 2, to_account: 'bob', percent: 5000, auto_vest: true }
      ],
      now: NOW
    })

    expect(result.externalWithdrawRoutes).toHaveLength(1)
    expect(result.items.find(item => item.id === 'withdraw-routes')).toMatchObject({
      severity: 'warning',
      action: 'review-withdraw-routes'
    })
    expect(result.items.find(item => item.id === 'withdraw-routes').detail).toContain('50% to @bob as VESTS')
  })

  it('does not warn when every withdrawal route points back to the account', () => {
    const result = exposureSummary({
      account: account(),
      withdrawRoutes: [{ id: 1, to_account: 'alice', percent: 10000, auto_vest: false }],
      now: NOW
    })

    expect(result.externalWithdrawRoutes).toEqual([])
    expect(result.items.find(item => item.id === 'withdraw-routes')).toBeUndefined()
  })
})

describe('keyReferencesSummary', () => {
  it('aligns key rows and marks a key used by more than one account', () => {
    const result = keyReferencesSummary(['STMone', 'STMtwo'], {
      accounts: [['alice'], ['alice', 'bob']]
    })

    expect(result[0].reused).toBe(false)
    expect(result[1].reused).toBe(true)
    expect(result[1].accounts).toEqual(['alice', 'bob'])
  })
})

describe('recoveryFindings', () => {
  const base = {
    account: account(),
    ownerHistory: [],
    recoveryRequest: null,
    pendingRecoveryChange: null,
    recoveryAccount: { name: 'trusted', last_account_update: '2026-11-20T00:00:00' },
    baseline: null,
    timeline: [],
    exposures: { items: [], count: 0 },
    keyReferences: [],
    witness: null,
    warningList: null,
    knownChanges: [],
    now: NOW
  }

  it('flags a recent owner change and an open recovery window', () => {
    const findings = recoveryFindings({
      ...base,
      account: account({ last_owner_update: '2026-11-20T12:00:00' }),
      ownerHistory: [{
        account: 'alice',
        previous_owner_authority: authority('STMold'),
        last_valid_time: '2026-11-20T12:00:00'
      }]
    })

    expect(findings.some(item => item.id === 'owner-change-recent')).toBe(true)
    expect(findings.some(item => item.id === 'recovery-window-open')).toBe(true)
    expect(recoveryLevel(findings)).toBe('review')
  })

  it('flags a missing recovery window, active request and baseline mismatch as critical', () => {
    const findings = recoveryFindings({
      ...base,
      account: account({ last_owner_update: '2026-11-29T12:00:00' }),
      ownerHistory: [],
      recoveryRequest: {
        account_to_recover: 'alice',
        expires: '2026-12-01T18:00:00'
      },
      baseline: { fingerprint: 'old', currentFingerprint: 'new' }
    })

    expect(findings.some(item => item.id === 'recovery-window-missing')).toBe(true)
    expect(findings.some(item => item.id === 'recovery-request-active' && item.severity === 'critical')).toBe(true)
    expect(findings.some(item => item.id === 'authority-baseline-mismatch')).toBe(true)
    expect(recoveryLevel(findings)).toBe('urgent')
  })

  it('flags shared keys and open draining mechanisms', () => {
    const findings = recoveryFindings({
      ...base,
      keyReferences: [{ key: 'STMactive', accounts: ['alice', 'bob'], reused: true }],
      exposures: {
        items: [{ id: 'powerdown', severity: 'warning', label: 'Power-down is active', detail: 'Cancel it.', action: 'cancel-powerdown', authority: 'active' }],
        count: 1
      }
    })

    expect(findings.some(item => item.id === 'key-reused-STMactive')).toBe(true)
    expect(findings.some(item => item.id === 'exposure-powerdown')).toBe(true)
  })
})

describe('recoveryChecklist', () => {
  it('reports a healthy baseline checklist', () => {
    const result = recoveryChecklist({
      account: account(),
      ownerHistory: [],
      recoveryRequest: null,
      pendingRecoveryChange: null,
      recoveryAccount: { name: 'trusted', last_account_update: '2026-11-20T00:00:00' },
      baseline: { fingerprint: 'abc' },
      exposures: { items: [], count: 0 },
      keyReferences: [{ key: 'STMowner', accounts: ['alice'], reused: false }],
      witness: null,
      now: NOW
    })

    expect(result.bad).toBe(0)
    expect(result.items.find(item => item.id === 'recovery-account').status).toBe('ok')
    expect(result.items.find(item => item.id === 'baseline').status).toBe('ok')
  })

  it('reports a self recovery account and no baseline as action items', () => {
    const result = recoveryChecklist({
      account: account({ recovery_account: 'alice' }),
      baseline: null,
      now: NOW
    })

    expect(result.bad).toBe(1)
    expect(result.items.find(item => item.id === 'recovery-account').status).toBe('bad')
    expect(result.items.find(item => item.id === 'baseline').status).toBe('warn')
  })

  it('does not call draining clear when an exposure check failed', () => {
    const result = recoveryChecklist({
      account: account(),
      exposures: { items: [], count: 0, checked: false },
      now: NOW
    })

    const item = result.items.find(row => row.id === 'draining')
    expect(item.status).toBe('unknown')
    expect(item.detail).toContain('cannot be ruled out')
  })

  it('warns when a withdrawal route sends Hive Power to another account', () => {
    const external = recoveryChecklist({
      account: account(),
      withdrawRoutes: [{ to_account: 'bob', percent: 5000 }],
      now: NOW
    })
    expect(external.items.find(row => row.id === 'withdraw-routes')).toMatchObject({ status: 'warn' })

    const own = recoveryChecklist({
      account: account(),
      withdrawRoutes: [{ to_account: 'alice', percent: 10000 }],
      now: NOW
    })
    expect(own.items.find(row => row.id === 'withdraw-routes')).toMatchObject({ status: 'ok' })

    const unknown = recoveryChecklist({ account: account(), now: NOW })
    expect(unknown.items.find(row => row.id === 'withdraw-routes')).toMatchObject({ status: 'unknown' })
  })

  it('records an owner-key drill as a positive checklist item', () => {
    const before = recoveryChecklist({ account: account(), now: NOW })
    expect(before.items.find(row => row.id === 'owner-drill').status).toBe('unknown')

    const after = recoveryChecklist({
      account: account(),
      ownerVerification: { at: NOW - 60000, publicKey: 'STMowner' },
      now: NOW
    })
    expect(after.items.find(row => row.id === 'owner-drill').status).toBe('ok')
  })
})

describe('time constants', () => {
  it('exposes the Hive recovery windows', () => {
    expect(DAY_MS).toBe(86400000)
    expect(HOUR_MS).toBe(3600000)
  })
})
