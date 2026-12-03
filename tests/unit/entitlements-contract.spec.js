import { describe, expect, it } from 'vitest'
import {
  ENTITLEMENT_GATE,
  ENTITLEMENT_STATUS,
  buildEntitlementMemo,
  buildEntitlementProductMetadata,
  buildEntitlementProductOperation,
  entitlementAccess,
  entitlementLifecycle,
  entitlementView,
  isEntitlementProduct,
  parseEntitlementMemo,
  parseEntitlementProduct
} from '../../src/services/entitlements.js'

const AT = Date.parse('2026-11-01T00:00:00Z')
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function product (overrides = {}) {
  return {
    author: 'banksia-io',
    permlink: 'banksia-pro',
    title: 'Banksia Pro',
    json_metadata: JSON.stringify({
      content_type: 'product',
      currency: 'HIVE:HBD',
      price: 5,
      subscription: 1,
      subscription_recurrence: 730,
      status: 1,
      banksia_entitlement: { v: 1, kind: 'analytics' },
      ...overrides
    })
  }
}

describe('entitlement memo', () => {
  it('builds and parses a generic payment memo', () => {
    const memo = buildEntitlementMemo({
      product: 'banksia-io/banksia-pro',
      kind: 'analytics',
      subject: 'alice',
      account: 'alice'
    })
    expect(parseEntitlementMemo(memo)).toMatchObject({
      product: 'banksia-io/banksia-pro',
      kind: 'analytics',
      subject: 'alice',
      account: 'alice',
      quantity: 1
    })
  })

  it('emits the legacy custom-domain fields for compatibility', () => {
    const memo = buildEntitlementMemo({
      product: 'banksia-io/custom-domain',
      kind: 'custom_domain',
      subject: 'blog.alice.example',
      account: 'alice',
      plan: 'domain'
    })
    const parsed = JSON.parse(memo)
    expect(parsed.banksia).toMatchObject({
      kind: 'custom_domain',
      host: 'blog.alice.example',
      blog: 'alice',
      plan: 'domain'
    })
    expect(parseEntitlementMemo(memo)).toMatchObject({
      kind: 'custom_domain',
      subject: 'blog.alice.example',
      account: 'alice',
      plan: 'domain'
    })
  })

  it('parses a memo written by the older custom-domain product', () => {
    const memo = JSON.stringify({
      product: 'banksia-io/custom-domain',
      quantity: 1,
      banksia: {
        v: 1,
        kind: 'custom_domain',
        plan: 'domain',
        blog: 'alice',
        host: 'blog.alice.example'
      }
    })
    expect(parseEntitlementMemo(memo)).toMatchObject({
      kind: 'custom_domain',
      subject: 'blog.alice.example',
      account: 'alice'
    })
  })

  it('rejects malformed, oversized and unbound memos', () => {
    expect(parseEntitlementMemo('not json')).toBeNull()
    expect(parseEntitlementMemo(JSON.stringify({ product: 'banksia-io/x', quantity: 1 }))).toBeNull()
    expect(parseEntitlementMemo(JSON.stringify({
      product: 'banksia-io/x',
      quantity: 2,
      banksia: { v: 1, kind: 'analytics', subject: 'alice', account: 'alice' }
    }))).toBeNull()
    expect(parseEntitlementMemo(JSON.stringify({
      product: 'banksia-io/x',
      quantity: 1,
      banksia: { v: 2, kind: 'analytics', subject: 'alice', account: 'alice' }
    }))).toBeNull()
    expect(parseEntitlementMemo(JSON.stringify({
      product: 'banksia-io/x',
      quantity: 1,
      banksia: { v: 1, kind: 'analytics', subject: 'not a subject', account: 'alice' }
    }))).toBeNull()
    expect(buildEntitlementMemo({ product: 'nope', kind: 'analytics', subject: 'alice', account: 'alice' })).toBeNull()
  })
})

describe('entitlement product', () => {
  it('reads a generic subscription product', () => {
    expect(parseEntitlementProduct(product())).toMatchObject({
      product: 'banksia-io/banksia-pro',
      kind: 'analytics',
      price: 5,
      priceLabel: '5.000 HBD',
      recurrenceHours: 730,
      oneTime: false,
      extension: 'banksia_entitlement'
    })
  })

  it('reads a generic one-time product', () => {
    const oneTime = product({
      subscription: 0,
      subscription_recurrence: undefined,
      banksia_entitlement: { v: 1, kind: 'tax_report', one_time: true, period_hours: 8760 }
    })
    expect(parseEntitlementProduct(oneTime)).toMatchObject({
      kind: 'tax_report',
      recurrenceHours: 8760,
      oneTime: true
    })
  })

  it('reads a legacy custom-domain product', () => {
    const legacy = {
      author: 'banksia-io',
      permlink: 'custom-domain',
      title: 'Custom domain',
      json_metadata: JSON.stringify({
        content_type: 'product',
        currency: 'HIVE:HBD',
        price: 3,
        subscription: 1,
        subscription_recurrence: 730,
        status: 1,
        banksia_custom_domain: { v: 1, plan: 'domain', recurrence: 730, executions: 24 }
      })
    }
    expect(parseEntitlementProduct(legacy, { kind: 'custom_domain' })).toMatchObject({
      kind: 'custom_domain',
      price: 3,
      recurrenceHours: 730,
      extension: 'banksia_custom_domain'
    })
    expect(isEntitlementProduct(legacy, { kind: 'custom_domain' })).toBe(true)
    expect(isEntitlementProduct(legacy, { kind: 'analytics' })).toBe(false)
  })

  it('rejects a product with the wrong currency, price or subscription shape', () => {
    expect(parseEntitlementProduct(product({ currency: 'HIVE' }))).toBeNull()
    expect(parseEntitlementProduct(product({ price: 0 }))).toBeNull()
    expect(parseEntitlementProduct(product({ subscription: 0 }))).toBeNull()
  })

  it('builds a subscription product post that parses back', () => {
    const operation = buildEntitlementProductOperation({
      account: 'banksia-io',
      permlink: 'analytics',
      title: 'Analytics',
      kind: 'analytics',
      price: 5,
      recurrenceHours: 730
    })
    expect(operation[0]).toBe('comment')
    const post = {
      author: operation[1].author,
      permlink: operation[1].permlink,
      title: operation[1].title,
      json_metadata: operation[1].json_metadata
    }
    expect(parseEntitlementProduct(post)).toMatchObject({
      product: 'banksia-io/analytics',
      kind: 'analytics',
      price: 5,
      recurrenceHours: 730,
      oneTime: false
    })
  })

  it('builds a one-time product post that parses back', () => {
    const operation = buildEntitlementProductOperation({
      account: 'banksia-io',
      permlink: 'tax-report-2026',
      title: 'Tax report',
      kind: 'tax_report',
      price: 20,
      recurrenceHours: 8760,
      oneTime: true
    })
    const post = {
      author: operation[1].author,
      permlink: operation[1].permlink,
      title: operation[1].title,
      json_metadata: operation[1].json_metadata
    }
    expect(parseEntitlementProduct(post)).toMatchObject({
      kind: 'tax_report',
      price: 20,
      recurrenceHours: 8760,
      oneTime: true
    })
  })

  it('rejects invalid product metadata', () => {
    expect(buildEntitlementProductMetadata({ kind: 'Bad Kind', price: 5 })).toBeNull()
    expect(buildEntitlementProductMetadata({ kind: 'analytics', price: 0 })).toBeNull()
    expect(buildEntitlementProductOperation({
      account: 'banksia-io',
      permlink: 'Bad Slug',
      kind: 'analytics',
      price: 5
    })).toBeNull()
  })
})

describe('entitlement lifecycle', () => {
  const base = { paidThrough: new Date(AT + HOUR).toISOString() }

  it('moves from pending through grace, degraded, suspended and expired', () => {
    expect(entitlementLifecycle({}, AT).status).toBe(ENTITLEMENT_STATUS.PENDING)
    expect(entitlementLifecycle(base, AT).status).toBe(ENTITLEMENT_STATUS.ACTIVE)
    expect(entitlementLifecycle(base, AT + 2 * HOUR).status).toBe(ENTITLEMENT_STATUS.GRACE)
    expect(entitlementLifecycle(base, AT + 26 * HOUR).status).toBe(ENTITLEMENT_STATUS.DEGRADED)
    expect(entitlementLifecycle(base, AT + 8 * DAY).status).toBe(ENTITLEMENT_STATUS.SUSPENDED)
    expect(entitlementLifecycle(base, AT + 38 * DAY).status).toBe(ENTITLEMENT_STATUS.EXPIRED)
  })

  it('treats revocation as terminal', () => {
    expect(entitlementLifecycle({ ...base, revokedAt: AT }, AT).status).toBe(ENTITLEMENT_STATUS.REVOKED)
  })

  it('honours per-plan windows', () => {
    const plan = { graceHours: 72, cutoffDays: 7, retainDays: 7 }
    expect(entitlementLifecycle(base, AT + 25 * HOUR, plan).status).toBe(ENTITLEMENT_STATUS.GRACE)
    expect(entitlementLifecycle(base, AT + 4 * DAY, plan).status).toBe(ENTITLEMENT_STATUS.DEGRADED)
    expect(entitlementLifecycle(base, AT + 8 * DAY, plan).status).toBe(ENTITLEMENT_STATUS.SUSPENDED)
    expect(entitlementLifecycle(base, AT + 15 * DAY, plan).status).toBe(ENTITLEMENT_STATUS.EXPIRED)
  })
})

describe('entitlement access', () => {
  it('fails closed behind a pending or blocked gate', () => {
    expect(entitlementAccess(ENTITLEMENT_STATUS.ACTIVE, ENTITLEMENT_GATE.OPEN).enabled).toBe(true)
    expect(entitlementAccess(ENTITLEMENT_STATUS.ACTIVE, ENTITLEMENT_GATE.PENDING).enabled).toBe(false)
    expect(entitlementAccess(ENTITLEMENT_STATUS.ACTIVE, ENTITLEMENT_GATE.BLOCKED).enabled).toBe(false)
  })

  it('limits degraded access and retains suspended rows', () => {
    expect(entitlementAccess(ENTITLEMENT_STATUS.DEGRADED, ENTITLEMENT_GATE.OPEN)).toMatchObject({
      enabled: true,
      full: false,
      limited: true,
      banner: true,
      retained: true
    })
    expect(entitlementAccess(ENTITLEMENT_STATUS.SUSPENDED, ENTITLEMENT_GATE.OPEN)).toMatchObject({
      enabled: false,
      retained: true
    })
  })

  it('projects a public view from the live lifecycle', () => {
    const view = entitlementView({
      id: 'analytics:alice',
      kind: 'analytics',
      subject: 'alice',
      account: 'alice',
      gate: 'open',
      paidThrough: new Date(AT + HOUR).toISOString()
    }, AT)
    expect(view).toMatchObject({
      id: 'analytics:alice',
      status: 'active',
      statusLabel: 'Active',
      gate: 'open',
      access: { enabled: true }
    })
  })
})
