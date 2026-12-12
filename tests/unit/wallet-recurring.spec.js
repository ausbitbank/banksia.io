import { describe, expect, it } from 'vitest'
import {
  buildRecurringReport,
  detectRecurringPayments,
  monthlyEquivalent,
  normalizeRecurrentTransfer,
  recurringCancelOperation,
  recurringRecurrenceLabel
} from '../../src/services/wallet/walletRecurring'

const NOW = Date.parse('2026-11-20T12:00:00Z')
const READER_KEY = 'p256:' + 'a'.repeat(43)
const SUB = 'b'.repeat(20)

const vaultMemo = JSON.stringify({
  product: 'creator/blog',
  quantity: 1,
  banksia: {
    v: 1,
    plan: 'member',
    reader_key: READER_KEY,
    sub: SUB,
    gift_for: null
  }
})

function scheduled (overrides = {}) {
  return {
    from: 'alice',
    to: 'creator',
    amount: '5.000 HBD',
    memo: vaultMemo,
    recurrence: 730,
    remaining_executions: 11,
    trigger_date: '2026-12-20T10:00:00',
    pair_id: 3,
    ...overrides
  }
}

function row (type, data, timestamp) {
  return [1, { op: [type, data], timestamp, trx_id: 'tx-' + timestamp, block: 10, op_in_trx: 0 }]
}

function transfer (to, amount, timestamp, from = 'alice', memo = '') {
  return row('transfer', { from, to, amount, memo }, timestamp)
}

describe('wallet recurring helpers', () => {
  it('labels common recurrence periods', () => {
    expect(recurringRecurrenceLabel(24)).toBe('daily')
    expect(recurringRecurrenceLabel(168)).toBe('weekly')
    expect(recurringRecurrenceLabel(720)).toBe('monthly')
    expect(recurringRecurrenceLabel(744)).toBe('monthly')
    expect(recurringRecurrenceLabel(8760)).toBe('yearly')
    expect(recurringRecurrenceLabel(360)).toBe('every 15 days')
    expect(recurringRecurrenceLabel(6)).toBe('every 6 hours')
    expect(recurringRecurrenceLabel(0)).toBe('')
  })

  it('estimates the monthly cost of a recurrence', () => {
    expect(monthlyEquivalent(5, 730)).toBeCloseTo(5, 6)
    expect(monthlyEquivalent(1, 168)).toBeCloseTo(4.35, 2)
    expect(monthlyEquivalent('nope', 730)).toBeNull()
    expect(monthlyEquivalent(5, 0)).toBeNull()
  })

  it('normalises open recurrent transfers in both directions', () => {
    const out = normalizeRecurrentTransfer(scheduled(), 'alice')
    expect(out).toMatchObject({
      source: 'scheduled',
      direction: 'out',
      counterparty: 'creator',
      amount: '5.000 HBD',
      currency: 'HBD',
      amountNumber: 5,
      recurrenceHours: 730,
      recurrenceLabel: 'monthly',
      remainingExecutions: 11,
      pairId: 3,
      kind: 'membership',
      product: 'creator/blog',
      title: '@creator membership',
      cancellable: true
    })
    expect(out.nextExecution).toBe('2026-12-20T10:00:00')

    const incoming = normalizeRecurrentTransfer(scheduled({ from: 'bob', to: 'alice', memo: '', pair_id: 0 }), 'alice')
    expect(incoming).toMatchObject({ direction: 'in', counterparty: 'bob', kind: 'transfer', cancellable: false })
    expect(incoming.nextExecution).toBe('2026-12-20T10:00:00')
  })

  it('rejects malformed or unrelated recurrent transfers', () => {
    expect(normalizeRecurrentTransfer(null, 'alice')).toBeNull()
    expect(normalizeRecurrentTransfer(scheduled({ to: 'alice' }), 'bob')).toBeNull()
    expect(normalizeRecurrentTransfer(scheduled({ amount: '0.000 HBD' }), 'alice')).toBeNull()
    expect(normalizeRecurrentTransfer(scheduled({ amount: 'five HBD' }), 'alice')).toBeNull()
    expect(normalizeRecurrentTransfer(scheduled({ recurrence: 0 }), 'alice')).toBeNull()
    expect(normalizeRecurrentTransfer(scheduled({ from: 'alice', to: 'alice' }), 'alice')).toBeNull()
  })

  it('detects regular payments from history', () => {
    const entries = [
      transfer('creator', '5.000 HBD', '2026-08-15T10:00:00'),
      transfer('creator', '5.000 HBD', '2026-09-15T10:00:00'),
      transfer('creator', '5.000 HBD', '2026-10-15T10:00:00'),
      transfer('creator', '5.000 HBD', '2026-11-15T10:00:00')
    ]
    const items = detectRecurringPayments(entries, { username: 'alice', now: NOW })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      source: 'detected',
      direction: 'out',
      counterparty: 'creator',
      amount: '5.000 HBD',
      recurrenceHours: 744,
      occurrences: 4,
      active: true,
      cancellable: false
    })
    expect(items[0].title).toBe('Payment to @creator')
    expect(items[0].nextExecution).toBeTruthy()
  })

  it('ignores irregular or one-off transfers', () => {
    const irregular = [
      transfer('creator', '5.000 HBD', '2026-08-01T10:00:00'),
      transfer('creator', '5.000 HBD', '2026-08-06T10:00:00'),
      transfer('creator', '5.000 HBD', '2026-09-15T10:00:00')
    ]
    expect(detectRecurringPayments(irregular, { username: 'alice', now: NOW })).toEqual([])

    const oneOff = [
      transfer('creator', '5.000 HBD', '2026-08-01T10:00:00'),
      transfer('creator', '5.000 HBD', '2026-10-01T10:00:00')
    ]
    expect(detectRecurringPayments(oneOff, { username: 'alice', now: NOW })).toEqual([])
  })

  it('uses on-chain recurrence from fill_recurrent_transfer rows', () => {
    const fills = [
      row('fill_recurrent_transfer', {
        from: 'alice', to: 'creator', amount: '0.500 HBD', recurrence: 168, pair_id: 9, remaining_executions: 3
      }, '2026-11-01T10:00:00'),
      row('fill_recurrent_transfer', {
        from: 'alice', to: 'creator', amount: '0.500 HBD', recurrence: 168, pair_id: 9, remaining_executions: 4
      }, '2026-11-08T10:00:00')
    ]
    const items = detectRecurringPayments(fills, { username: 'alice', now: NOW })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      direction: 'out',
      recurrenceHours: 168,
      recurrenceLabel: 'weekly',
      occurrences: 2,
      pairId: 9
    })
  })

  it('ignores payment-app transfers and ended patterns older than 90 days', () => {
    const v4vapp = [
      transfer('v4vapp', '1.000 HBD', '2026-08-15T10:00:00'),
      transfer('v4vapp', '1.000 HBD', '2026-09-15T10:00:00'),
      transfer('v4vapp', '1.000 HBD', '2026-10-15T10:00:00')
    ]
    expect(detectRecurringPayments(v4vapp, { username: 'alice', now: NOW })).toEqual([])

    const old = [
      transfer('creator', '2.000 HBD', '2025-01-15T10:00:00'),
      transfer('creator', '2.000 HBD', '2025-02-15T10:00:00'),
      transfer('creator', '2.000 HBD', '2025-03-15T10:00:00')
    ]
    expect(detectRecurringPayments(old, { username: 'alice', now: NOW })).toEqual([])
  })

  it('merges schedules and detection without double-counting', () => {
    const report = buildRecurringReport({
      openTransfers: [
        scheduled(),
        scheduled({ from: 'supporter', to: 'alice', amount: '1.000 HBD', memo: '', recurrence: 168, pair_id: 4 })
      ],
      entries: [
        transfer('creator', '5.000 HBD', '2026-08-15T10:00:00'),
        transfer('creator', '5.000 HBD', '2026-09-15T10:00:00'),
        transfer('creator', '5.000 HBD', '2026-10-15T10:00:00'),
        transfer('creator', '5.000 HBD', '2026-11-15T10:00:00')
      ],
      username: 'alice',
      now: NOW
    })

    expect(report.items).toHaveLength(2)
    expect(report.summary).toMatchObject({
      total: 2,
      scheduledCount: 2,
      detectedCount: 0,
      outgoingCount: 1,
      incomingCount: 1
    })
    expect(report.summary.monthlyOut).toEqual([{ currency: 'HBD', amount: 5 }])
    expect(report.summary.monthlyIn[0].currency).toBe('HBD')
    expect(report.summary.monthlyIn[0].amount).toBeCloseTo(4.35, 2)
    expect(report.summary.next).toBeTruthy()
  })

  it('keeps a detected plan that is not open on-chain', () => {
    const report = buildRecurringReport({
      openTransfers: [],
      entries: [
        transfer('creator', '5.000 HBD', '2026-08-15T10:00:00'),
        transfer('creator', '5.000 HBD', '2026-09-15T10:00:00'),
        transfer('creator', '5.000 HBD', '2026-10-15T10:00:00'),
        transfer('creator', '5.000 HBD', '2026-11-15T10:00:00')
      ],
      username: 'alice',
      now: NOW
    })
    expect(report.summary).toMatchObject({ scheduledCount: 0, detectedCount: 1, outgoingCount: 1 })
    expect(report.items[0].source).toBe('detected')
  })

  it('builds a zero-amount cancel operation only for own open schedules', () => {
    const item = normalizeRecurrentTransfer(scheduled(), 'alice')
    const operation = recurringCancelOperation(item, 'alice')
    expect(operation[0]).toBe('recurrent_transfer')
    expect(operation[1]).toMatchObject({
      from: 'alice',
      to: 'creator',
      amount: '0.000 HBD',
      recurrence: 730,
      executions: 2,
      memo: vaultMemo
    })
    expect(operation[1].extensions).toEqual([{ type: 1, value: { pair_id: 3 } }])

    const generic = normalizeRecurrentTransfer(scheduled({ memo: '', amount: '2.000 HIVE', pair_id: 0 }), 'alice')
    expect(recurringCancelOperation(generic, 'alice')[1]).toMatchObject({
      amount: '0.000 HIVE',
      memo: '',
      extensions: []
    })

    const incoming = normalizeRecurrentTransfer(scheduled({ from: 'bob', to: 'alice' }), 'alice')
    expect(recurringCancelOperation(incoming, 'alice')).toBeNull()

    const detected = { ...item, source: 'detected' }
    expect(recurringCancelOperation(detected, 'alice')).toBeNull()
    expect(recurringCancelOperation(item, 'bob')).toBeNull()
  })
})
