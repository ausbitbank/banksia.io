// Pure control-plane rules for entitlements.
//
// No filesystem, network, clock or key access lives here. The service module
// wires these rules to Hive and the store so they can be tested directly.

import {
  ENTITLEMENT_GATE,
  ENTITLEMENT_STATUS,
  entitlementId,
  entitlementLifecycle,
  normalizeEntitlementRecurrenceHours,
  normalizeSubjectValue,
  parseEntitlementMemo
} from '../../src/services/entitlements.js'
import {
  isHostname,
  isValidHiveAccountName,
  normalizeHostname
} from '../../src/services/blog/blogHost.js'
import { parseHbdAmount } from '../../src/services/hive/hiveAmounts.js'

const ZERO_TXID_RE = /^0+$/
const HOUR_MS = 60 * 60 * 1000
const PAYMENT_OPS = new Set(['transfer', 'fill_recurrent_transfer'])

function normaliseAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function timeMs (value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

function iso (value) {
  const time = timeMs(value)
  return time ? new Date(time).toISOString() : ''
}

function rowIndex (row) {
  const index = Number(Array.isArray(row) ? row[0] : NaN)
  return Number.isInteger(index) ? index : null
}

/**
 * Stable payment identity.
 *
 * A `fill_recurrent_transfer` is a virtual operation and Hive reports its
 * `trx_id` as all zeros. Prefer the account-history index for those rows so two
 * renewals are never mistaken for one payment.
 */
export function entitlementPaymentId (record, fallback = '') {
  const raw = String((record && (record.trx_id || record.trxId)) || '')
  if (raw && !ZERO_TXID_RE.test(raw)) return raw
  const stable = String(fallback || '').trim()
  if (stable) return stable
  const block = Number(record && record.block)
  const op = Number(record && record.op_in_trx)
  if (Number.isInteger(block) && block > 0 && Number.isInteger(op) && op >= 0) {
    return 'virtual:' + block + ':' + op
  }
  return ''
}

/**
 * Generic hostname subject.
 *
 * Domain-specific policy (the apex, reserved brands, ingress routing) stays in
 * the custom-domain control plane; this only rejects shapes that can never be a
 * public hostname.
 */
export function normalizeHostSubject (value) {
  const host = normalizeHostname(value)
  if (!host || host.length > 253) return ''
  if (host.includes('*')) return ''
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return ''
  if (host === 'localhost' || /\.(?:localhost|local|internal|home\.arpa|invalid)$/.test(host)) return ''
  if (!isHostname(host)) return ''
  return normalizeSubjectValue(host)
}

/**
 * Apply the plan's stricter subject rule (hostname or account name).
 *
 * @returns {string} the normalized subject, or '' when invalid.
 */
export function normalizePlanSubject (plan, value) {
  if (!plan) return ''
  switch (plan.subjectType) {
    case 'host':
      return normalizeHostSubject(value)
    case 'account': {
      const account = normaliseAccount(value)
      return isValidHiveAccountName(account) ? account : ''
    }
    default:
      return normalizeSubjectValue(value)
  }
}

/**
 * Parse one incoming seller-history row as an entitlement payment.
 *
 * Only real money movements count. An open `recurrent_transfer` is a plan, not
 * a payment. The initial transfer and every `fill_recurrent_transfer` count.
 *
 * @returns {object|null}
 */
export function parseEntitlementPaymentRow (row, seller) {
  if (!Array.isArray(row) || row.length < 2) return null
  const record = row[1]
  if (!record || typeof record !== 'object' || !Array.isArray(record.op)) return null
  const [name, body] = record.op
  if (!PAYMENT_OPS.has(name)) return null
  if (!body || typeof body !== 'object') return null
  if (normaliseAccount(body.to) !== normaliseAccount(seller)) return null
  const payer = normaliseAccount(body.from)
  if (!isValidHiveAccountName(payer)) return null
  const amount = parseHbdAmount(body.amount)
  if (!amount || amount.value <= 0) return null
  const memo = parseEntitlementMemo(body.memo)
  if (!memo) return null
  const at = timeMs(record.timestamp)
  const index = rowIndex(row)
  const id = entitlementPaymentId(record, index === null ? '' : 'history:' + index)
  if (!id) return null
  return {
    id,
    trxid: String(record.trx_id || ''),
    block: Number(record.block) || 0,
    opInTrx: Number(record.op_in_trx) || 0,
    operation: name,
    at,
    timestamp: iso(at),
    payer,
    account: memo.account,
    kind: memo.kind,
    subject: memo.subject,
    product: memo.product,
    plan: memo.plan,
    amount: amount.value,
    amountLabel: amount.label,
    currency: 'HBD'
  }
}

/** A fresh entitlement with no paid period yet. */
export function newEntitlement ({
  kind,
  subject,
  account,
  product = '',
  source = 'claim',
  gate = ENTITLEMENT_GATE.OPEN,
  now = Date.now()
} = {}) {
  return {
    id: entitlementId(kind, subject),
    kind,
    subject,
    account: normaliseAccount(account),
    status: ENTITLEMENT_STATUS.PENDING,
    gate: gate === ENTITLEMENT_GATE.BLOCKED || gate === ENTITLEMENT_GATE.PENDING
      ? gate
      : ENTITLEMENT_GATE.OPEN,
    gateReason: '',
    source,
    product,
    price: 0,
    paidThrough: '',
    degradedAt: '',
    cutoffAt: '',
    retainUntil: '',
    lastPaidAt: '',
    lastTxid: '',
    createdAt: now,
    updatedAt: now,
    revokedAt: 0,
    revokeReason: '',
    expiredAt: 0
  }
}

function remember (state, type, detail) {
  state.events.push({
    at: new Date().toISOString(),
    type,
    ...detail
  })
  // The audit log is intentionally bounded; the payment map is the durable
  // money record.
  if (state.events.length > 1000) state.events.splice(0, state.events.length - 1000)
}

/**
 * Apply one verified payment to an entitlement.
 *
 * The first payment sets the price. Renewals accept the lower of the
 * grandfathered price and the current product price, so a price change neither
 * strands existing subscribers nor accepts a deliberately underpaid renewal.
 *
 * @param {object} entitlement
 * @param {object} payment result of parseEntitlementPaymentRow
 * @param {object} product result of parseEntitlementProduct
 * @param {{ now?: number }} [options]
 * @returns {{ ok: boolean, reason?: string, periods?: number, paidThrough?: string }}
 */
export function applyEntitlementPayment (entitlement, payment, product, { now = Date.now() } = {}) {
  if (!entitlement || !payment || !product) return { ok: false, reason: 'missing' }
  if (entitlement.kind !== payment.kind) return { ok: false, reason: 'kind-mismatch' }
  if (entitlement.subject !== payment.subject) return { ok: false, reason: 'subject-mismatch' }
  if (entitlement.account !== payment.account) return { ok: false, reason: 'payer-mismatch' }
  if (payment.account !== payment.payer) return { ok: false, reason: 'payer-mismatch' }
  if (payment.product !== product.product) return { ok: false, reason: 'product-mismatch' }
  if (product.kind !== entitlement.kind) return { ok: false, reason: 'kind-mismatch' }
  if (!product.price || product.price <= 0) return { ok: false, reason: 'invalid-plan' }

  const storedPrice = Number(entitlement.price) || 0
  const currentPrice = Number(product.price) || 0
  const expected = storedPrice > 0
    ? (currentPrice > 0 ? Math.min(storedPrice, currentPrice) : storedPrice)
    : currentPrice
  if (!expected || expected <= 0) return { ok: false, reason: 'invalid-price' }
  const amount = Number(payment.amount)
  if (!Number.isFinite(amount) || amount + 1e-9 < expected) {
    return { ok: false, reason: 'underpaid' }
  }

  const maxPeriods = product.oneTime ? 10 : 24
  const periods = Math.max(1, Math.min(maxPeriods, Math.floor((amount + 1e-9) / expected)))
  const at = timeMs(payment.at) || now
  const base = Math.max(timeMs(entitlement.paidThrough), at)
  const recurrence = normalizeEntitlementRecurrenceHours(product.recurrenceHours) || 730
  const paidThrough = base + periods * recurrence * HOUR_MS

  entitlement.product = product.product
  entitlement.price = expected
  entitlement.paidThrough = new Date(paidThrough).toISOString()
  entitlement.lastPaidAt = new Date(at).toISOString()
  entitlement.lastTxid = payment.id
  entitlement.updatedAt = now
  entitlement.expiredAt = 0
  if (!entitlement.gate) entitlement.gate = ENTITLEMENT_GATE.OPEN
  refreshEntitlement(entitlement, { now })

  return {
    ok: true,
    periods,
    paidThrough: entitlement.paidThrough
  }
}

/** Mark an entitlement revoked without deleting its audit trail. */
export function revokeEntitlement (entitlement, { now = Date.now(), reason = 'revoked' } = {}) {
  if (!entitlement) return null
  entitlement.revokedAt = now
  entitlement.revokeReason = String(reason || 'revoked')
  entitlement.updatedAt = now
  entitlement.status = ENTITLEMENT_STATUS.REVOKED
  return entitlement
}

/** Refresh the stored lifecycle fields and return the entitlement. */
export function refreshEntitlement (entitlement, { now = Date.now(), graceHours, cutoffDays, retainDays } = {}) {
  const lifecycle = entitlementLifecycle(entitlement, now, { graceHours, cutoffDays, retainDays })
  entitlement.status = lifecycle.status
  entitlement.degradedAt = iso(lifecycle.degradedAt)
  entitlement.cutoffAt = iso(lifecycle.cutoffAt)
  entitlement.retainUntil = iso(lifecycle.retainUntil)
  if (lifecycle.status === ENTITLEMENT_STATUS.EXPIRED && !timeMs(entitlement.expiredAt)) {
    entitlement.expiredAt = now
  }
  entitlement.updatedAt = entitlement.updatedAt || now
  return entitlement
}

export { remember }
