import { describe, expect, it } from 'vitest'
import {
  applyEntitlementPayment,
  entitlementPaymentId,
  newEntitlement,
  normalizePlanSubject,
  parseEntitlementPaymentRow,
  revokeEntitlement
} from '../../deploy/entitlements/lib.mjs'
import { buildEntitlementMemo } from '../../src/services/entitlements.js'

const AT = Date.parse('2026-11-01T00:00:00Z')
const HOUR = 60 * 60 * 1000
const SELLER = 'banksia-io'

function payment (overrides = {}) {
  return {
    id: 'abc123',
    at: AT,
    timestamp: new Date(AT).toISOString(),
    payer: 'alice',
    account: 'alice',
    kind: 'analytics',
    subject: 'alice',
    product: 'banksia-io/banksia-pro',
    amount: 5,
    amountLabel: '5.000 HBD',
    ...overrides
  }
}

function product (overrides = {}) {
  return {
    product: 'banksia-io/banksia-pro',
    kind: 'analytics',
    price: 5,
    recurrenceHours: 730,
    oneTime: false,
    ...overrides
  }
}

function row ({ operation = 'transfer', from = 'alice', to = SELLER, amount = '5.000 HBD', memo, trxId = 'abc123', index = 1, block = 1, opInTrx = 0 } = {}) {
  return [index, {
    op: [operation, { from, to, amount, memo }],
    timestamp: '2026-11-01T00:00:00',
    trx_id: trxId,
    block,
    op_in_trx: opInTrx
  }]
}

const RELAY_MEMO = buildEntitlementMemo({
  product: 'banksia-io/relay-service',
  kind: 'vault_relay',
  subject: 'alice',
  account: 'alice'
})

describe('entitlement payment identity', () => {
  it('uses the history index for a virtual recurrent fill', () => {
    expect(entitlementPaymentId({ trx_id: '0'.repeat(64) }, 'history:7')).toBe('history:7')
    expect(entitlementPaymentId({ trx_id: 'abc' }, 'history:7')).toBe('abc')
    expect(entitlementPaymentId({ trx_id: '0'.repeat(64), block: 9, op_in_trx: 2 })).toBe('virtual:9:2')
  })
})

describe('entitlement payment rows', () => {
  it('parses a transfer that names an entitlement product', () => {
    expect(parseEntitlementPaymentRow(row({ memo: RELAY_MEMO }), SELLER)).toMatchObject({
      id: 'abc123',
      payer: 'alice',
      account: 'alice',
      kind: 'vault_relay',
      subject: 'alice',
      product: 'banksia-io/relay-service',
      amount: 5,
      amountLabel: '5.000 HBD'
    })
  })

  it('parses a recurrent fill with a zero trx id', () => {
    const parsed = parseEntitlementPaymentRow(row({
      operation: 'fill_recurrent_transfer',
      trxId: '0'.repeat(64),
      index: 42,
      memo: RELAY_MEMO
    }), SELLER)
    expect(parsed.id).toBe('history:42')
    expect(parsed.operation).toBe('fill_recurrent_transfer')
  })

  it('ignores rows that are not payments to the seller', () => {
    expect(parseEntitlementPaymentRow(row({ to: 'someone-else', memo: RELAY_MEMO }), SELLER)).toBeNull()
    expect(parseEntitlementPaymentRow(row({ operation: 'vote', memo: RELAY_MEMO }), SELLER)).toBeNull()
    expect(parseEntitlementPaymentRow(row({ memo: 'not a memo' }), SELLER)).toBeNull()
  })
})

describe('applying an entitlement payment', () => {
  it('sets the price and extends from the payment time', () => {
    const entitlement = newEntitlement({
      kind: 'analytics',
      subject: 'alice',
      account: 'alice',
      product: 'banksia-io/banksia-pro',
      now: AT
    })
    const result = applyEntitlementPayment(entitlement, payment(), product(), { now: AT })
    expect(result.ok).toBe(true)
    expect(entitlement.price).toBe(5)
    expect(entitlement.paidThrough).toBe(new Date(AT + 730 * HOUR).toISOString())
    expect(entitlement.status).toBe('active')
  })

  it('rejects an underpayment', () => {
    const entitlement = newEntitlement({ kind: 'analytics', subject: 'alice', account: 'alice', now: AT })
    expect(applyEntitlementPayment(entitlement, payment({ amount: 4.999 }), product(), { now: AT }))
      .toMatchObject({ ok: false, reason: 'underpaid' })
  })

  it('keeps a grandfathered price when the product price rises', () => {
    const entitlement = newEntitlement({ kind: 'analytics', subject: 'alice', account: 'alice', now: AT })
    entitlement.price = 3
    const result = applyEntitlementPayment(entitlement, payment({ amount: 3 }), product({ price: 5 }), { now: AT })
    expect(result.ok).toBe(true)
    expect(entitlement.price).toBe(3)
  })

  it('accepts the lower price when the product price drops', () => {
    const entitlement = newEntitlement({ kind: 'analytics', subject: 'alice', account: 'alice', now: AT })
    entitlement.price = 5
    const result = applyEntitlementPayment(entitlement, payment({ amount: 3 }), product({ price: 3 }), { now: AT })
    expect(result.ok).toBe(true)
    expect(entitlement.price).toBe(3)
  })

  it('extends a one-time plan by its period', () => {
    const entitlement = newEntitlement({ kind: 'analytics', subject: 'alice', account: 'alice', now: AT })
    const annual = product({ price: 30, recurrenceHours: 8760, oneTime: true })
    const result = applyEntitlementPayment(entitlement, payment({ amount: 30 }), annual, { now: AT })
    expect(result.ok).toBe(true)
    expect(entitlement.paidThrough).toBe(new Date(AT + 8760 * HOUR).toISOString())
  })

  it('rejects a payment for another payer, subject or product', () => {
    const entitlement = newEntitlement({ kind: 'analytics', subject: 'alice', account: 'alice', now: AT })
    expect(applyEntitlementPayment(entitlement, payment({ payer: 'bob' }), product(), { now: AT }))
      .toMatchObject({ ok: false, reason: 'payer-mismatch' })
    expect(applyEntitlementPayment(entitlement, payment({ subject: 'bob' }), product(), { now: AT }))
      .toMatchObject({ ok: false, reason: 'subject-mismatch' })
    expect(applyEntitlementPayment(entitlement, payment({ product: 'banksia-io/other' }), product(), { now: AT }))
      .toMatchObject({ ok: false, reason: 'product-mismatch' })
  })
})

describe('plan subjects', () => {
  it('normalizes host and account subjects with the plan rule', () => {
    expect(normalizePlanSubject({ subjectType: 'host' }, 'Blog.Alice.Example')).toBe('blog.alice.example')
    expect(normalizePlanSubject({ subjectType: 'host' }, 'https://blog.alice.example/path')).toBe('blog.alice.example')
    expect(normalizePlanSubject({ subjectType: 'account' }, '@Alice')).toBe('alice')
    expect(normalizePlanSubject({ subjectType: 'account' }, 'not an account')).toBe('')
  })
})

describe('revocation', () => {
  it('records a terminal reason', () => {
    const entitlement = newEntitlement({ kind: 'analytics', subject: 'alice', account: 'alice', now: AT })
    revokeEntitlement(entitlement, { now: AT, reason: 'chargeback' })
    expect(entitlement.revokedAt).toBe(AT)
    expect(entitlement.revokeReason).toBe('chargeback')
    expect(entitlement.status).toBe('revoked')
  })
})
