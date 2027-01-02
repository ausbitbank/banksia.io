import { describe, expect, it } from 'vitest'
import {
  buildRelayOperatorSnapshot,
  currentRelayPeriod,
  dedupeRelayPayments,
  parseRelayPaymentRows,
  relayPeriodAgeDays,
  relayPeriodStart,
  relayTenantPaymentState,
  safeRelayPortal,
  summarizeRelayPayments
} from '../../src/services/relayOperator'

const NOW = Date.parse('2026-12-05T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const PROVIDER = 'relayco'
const PRODUCT = 'relayco/relay-service'

function row (index, op, body, timestamp = new Date(NOW - day(1)).toISOString(), trxId = 'tx-' + index) {
  return [index, { op: [op, body], timestamp, trx_id: trxId }]
}

function day (count) {
  return count * DAY
}

function memo (product = PRODUCT) {
  return JSON.stringify({ product, quantity: 1 })
}

function payment (from, amount, at, overrides = {}) {
  return {
    id: overrides.txid || 'tx-' + from + '-' + at,
    index: overrides.index || 1,
    from,
    to: PROVIDER,
    amount,
    amountLabel: Number(amount).toFixed(3) + ' HBD',
    memo: memo(),
    product: PRODUCT,
    type: overrides.type || 'transfer',
    recurring: overrides.type && overrides.type !== 'transfer',
    timestamp: new Date(at).toISOString(),
    at,
    txid: overrides.txid || 'tx-' + from + '-' + at
  }
}

function status (overrides = {}) {
  return {
    relayAccount: 'relay-node',
    portal: 'https://relay.example',
    version: '0.2.0',
    startedAt: new Date(NOW - day(2)).toISOString(),
    updatedAt: new Date(NOW - 60 * 1000).toISOString(),
    updatedAtMs: NOW - 60 * 1000,
    uptimeSeconds: 172800,
    tenants: 1,
    capacity: {
      maxTenants: 10,
      hp: 400,
      maxRc: 640000000000,
      rcPerDay: 128000000000,
      bulletinCost: 1150000000
    },
    relays: [
      { blog: 'alice', ok: true, certificate: true, period: '2026-12', pending: 0, last_block: 112233 }
    ],
    ok: true,
    ...overrides
  }
}

describe('relay operator payments', () => {
  it('parses only HBD transfers to the provider whose memo names the listing product', () => {
    const rows = [
      row(1, 'transfer', { from: 'alice', to: 'relayco', amount: '5.000 HBD', memo: memo() }),
      row(2, 'transfer', { from: 'alice', to: 'relayco', amount: '5.000 HBD', memo: 'relayco/relay-service' }),
      row(3, 'transfer', { from: 'alice', to: 'relayco', amount: '5.000 HBD', memo: memo('other/product') }),
      row(4, 'transfer', { from: 'alice', to: 'other', amount: '5.000 HBD', memo: memo() }),
      row(5, 'transfer', { from: 'alice', to: 'relayco', amount: '5.000 HIVE', memo: memo() }),
      row(6, 'vote', { from: 'alice', to: 'relayco', amount: '5.000 HBD', memo: memo() })
    ]

    const payments = parseRelayPaymentRows(rows, {
      provider: PROVIDER,
      product: PRODUCT
    })

    expect(payments).toHaveLength(1)
    expect(payments[0]).toMatchObject({
      from: 'alice',
      to: 'relayco',
      amount: 5,
      amountLabel: '5.000 HBD',
      product: PRODUCT,
      type: 'transfer'
    })
  })

  it('accepts recurrent and fill operations and keeps the scan window', () => {
    const rows = [
      row(1, 'recurrent_transfer', { from: 'alice', to: 'relayco', amount: '5.000 HBD', memo: memo() }, new Date(NOW - day(5)).toISOString()),
      row(2, 'fill_recurrent_transfer', { from: 'bob', to: 'relayco', amount: '5.000 HBD', memo: memo() }, new Date(NOW - day(200)).toISOString())
    ]

    const payments = parseRelayPaymentRows(rows, {
      provider: PROVIDER,
      product: PRODUCT,
      sinceMs: NOW - day(180)
    })

    expect(payments).toHaveLength(1)
    expect(payments[0]).toMatchObject({ from: 'alice', recurring: true })
  })

  it('de-duplicates the same transfer read from provider and tenant history', () => {
    const first = payment('alice', 5, NOW - day(2), { txid: 'shared-tx' })
    expect(dedupeRelayPayments([first, { ...first, index: 99 }])).toHaveLength(1)
    expect(dedupeRelayPayments([
      first,
      payment('bob', 5, NOW - day(2), { txid: 'other-tx' })
    ])).toHaveLength(2)
  })

  it('summarises the newest payment per blog and the rolling payment window', () => {
    const payments = [
      payment('alice', 5, NOW - day(40)),
      payment('alice', 5, NOW - day(5)),
      payment('bob', 5, NOW - day(2))
    ]
    const summary = summarizeRelayPayments(payments, { now: NOW, windowDays: 30 })

    expect(summary.latestByBlog.alice.amount).toBe(5)
    expect(summary.latestByBlog.alice.at).toBe(NOW - day(5))
    expect(summary.window).toMatchObject({ amount: 10, amountLabel: '10.000 HBD', count: 2, payers: 2 })
    expect(summary.scanned).toMatchObject({ amount: 15, amountLabel: '15.000 HBD', count: 3, payers: 2 })
    expect(summary.lastPayment.from).toBe('bob')
  })
})

describe('relay operator tenant payment state', () => {
  it('classifies active, short, overdue and unmatched payments', () => {
    const active = relayTenantPaymentState(payment('alice', 5, NOW - day(2)), {
      now: NOW,
      recurrenceHours: 730,
      expectedAmount: 5
    })
    expect(active).toMatchObject({ state: 'active', tone: 'positive', amountShort: false, overdue: false })
    expect(active.paidThrough).toBe(NOW - day(2) + 730 * 60 * 60 * 1000)

    const short = relayTenantPaymentState(payment('bob', 3, NOW - day(2)), {
      now: NOW,
      recurrenceHours: 730,
      expectedAmount: 5
    })
    expect(short).toMatchObject({ state: 'short', tone: 'warning', amountShort: true })

    const overdue = relayTenantPaymentState(payment('carol', 5, NOW - day(40)), {
      now: NOW,
      recurrenceHours: 730,
      expectedAmount: 5
    })
    expect(overdue).toMatchObject({ state: 'overdue', tone: 'negative', overdue: true })

    const missing = relayTenantPaymentState(null, { now: NOW, expectedAmount: 5 })
    expect(missing).toMatchObject({ state: 'unmatched', tone: 'neutral', payment: null })
  })
})

describe('relay operator snapshot', () => {
  it('joins relay tenants to payments and counts the review workload', () => {
    const payments = [
      payment('alice', 5, NOW - day(2)),
      payment('bob', 3, NOW - day(2)),
      payment('carol', 5, NOW - day(40))
    ]
    const snapshot = buildRelayOperatorSnapshot({
      status: status({
        capacity: { maxTenants: 10, hp: 400, maxRc: 640000000000, rcPerDay: 128000000000, bulletinCost: 1150000000 },
        relays: [
          { blog: 'alice', ok: true, certificate: true, period: '2026-12', pending: 0, last_block: 1 },
          { blog: 'bob', ok: true, certificate: true, period: '2026-12', pending: 0, last_block: 2 },
          { blog: 'carol', ok: true, certificate: true, period: '2026-12', pending: 0, last_block: 3 },
          { blog: 'dave', ok: true, certificate: true, period: '2026-12', pending: 0, last_block: 4 }
        ]
      }),
      provider: { author: PROVIDER, permlink: 'relay-service', price: 5, recurrenceHours: 730 },
      product: PRODUCT,
      payments,
      recurrenceHours: 730,
      expectedAmount: 5,
      now: NOW
    })

    expect(snapshot.tenants.map(tenant => tenant.blog)).toEqual(['bob', 'carol', 'alice', 'dave'])
    expect(snapshot.tenants.find(tenant => tenant.blog === 'alice').payment.state).toBe('active')
    expect(snapshot.tenants.find(tenant => tenant.blog === 'bob').payment.state).toBe('short')
    expect(snapshot.tenants.find(tenant => tenant.blog === 'carol').payment.state).toBe('overdue')
    expect(snapshot.tenants.find(tenant => tenant.blog === 'dave').payment.state).toBe('unmatched')
    expect(snapshot.summary).toMatchObject({
      tenants: 4,
      healthyTenants: 4,
      attentionTenants: 2,
      overdueTenants: 1,
      shortTenants: 1,
      unmatchedTenants: 1,
      capacityMax: 10,
      capacityUsed: 4
    })
    expect(snapshot.warnings.map(warning => warning.label)).toEqual(expect.arrayContaining([
      '1 overdue payment',
      '1 short payment',
      '1 tenant without a matched payment'
    ]))
  })

  it('flags an unhealthy status, missing certificate, queued grants, an old bundle and full capacity', () => {
    const snapshot = buildRelayOperatorSnapshot({
      status: status({
        ok: false,
        updatedAtMs: NOW - day(2),
        updatedAt: new Date(NOW - day(2)).toISOString(),
        capacity: { maxTenants: 1, hp: 400, maxRc: 640000000000, rcPerDay: 128000000000, bulletinCost: 1150000000 },
        relays: [
          { blog: 'alice', ok: false, certificate: false, period: '2026-10', pending: 3, last_block: 1 }
        ]
      }),
      provider: { author: PROVIDER, permlink: 'relay-service', price: 5, recurrenceHours: 730 },
      product: PRODUCT,
      payments: [],
      recurrenceHours: 730,
      expectedAmount: 5,
      historyTruncated: true,
      now: NOW
    })

    const labels = snapshot.warnings.map(warning => warning.label)
    expect(labels).toEqual(expect.arrayContaining([
      'Relay reports a problem',
      'At capacity',
      '@alice has no certificate',
      '@alice has 3 queued grants',
      '@alice bundle is 2026-10',
      'Payment scan was truncated'
    ]))
    expect(labels).not.toContain('Status is stale')
    expect(snapshot.tenants[0]).toMatchObject({
      ok: false,
      certificate: false,
      pending: 3,
      periodCurrent: false,
      storedPeriod: '2026-10',
      needsAttention: true
    })
  })

  it('shows active, stored and preissued periods without false stale warnings', () => {
    const snapshot = buildRelayOperatorSnapshot({
      status: status({
        bundleKey: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' },
        relays: [{
          blog: 'alice',
          ok: true,
          certificate: true,
          period: '2026-12',
          bundle_period: '2026-11',
          preissued_periods: ['2026-12', '2027-01'],
          pending: 0,
          last_block: 1
        }]
      }),
      provider: { author: PROVIDER, permlink: 'relay-service', price: 5, recurrenceHours: 730 },
      product: PRODUCT,
      payments: [],
      recurrenceHours: 730,
      expectedAmount: 5,
      now: NOW
    })

    expect(snapshot.bundleEncryption).toBe('public-key')
    expect(snapshot.tenants[0]).toMatchObject({
      period: '2026-12',
      storedPeriod: '2026-11',
      periodCurrent: true,
      storedPeriodCurrent: false,
      preissuedPeriods: ['2026-12', '2027-01'],
      preissuedCurrent: true,
      needsAttention: false
    })
    expect(snapshot.warnings.map(warning => warning.label)).not.toContain('@alice bundle is 2026-12')
  })

  it('reports the current UTC period and a period age', () => {
    expect(currentRelayPeriod(NOW)).toBe('2026-12')
    expect(relayPeriodStart('2026-02')).toBe(Date.UTC(2026, 1, 1))
    expect(relayPeriodStart('not-a-period')).toBe(0)
    expect(relayPeriodAgeDays('2026-11', Date.parse('2026-12-05T12:00:00Z'))).toBe(34)
  })

  it('only links an HTTPS portal from chain metadata', () => {
    expect(safeRelayPortal('https://relay.example/')).toBe('https://relay.example')
    expect(safeRelayPortal('http://relay.example')).toBe('')
    expect(safeRelayPortal('javascript:alert(1)')).toBe('')
    expect(safeRelayPortal('https://user:pass@relay.example')).toBe('')
    expect(safeRelayPortal('')).toBe('')
  })
})
