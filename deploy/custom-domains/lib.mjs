// Pure control-plane rules for custom-domain claims.
//
// No filesystem, network, clock or key access lives here. The service module
// wires these rules to Hive, DNS and the store so they can be tested directly.

import {
  CUSTOM_DOMAIN_RECURRENCE_HOURS,
  CUSTOM_DOMAIN_STATUS
} from '../../src/config/customDomains.js'
import {
  customDomainClaimView,
  customDomainLifecycle,
  parseCustomDomainMemo,
  parseHbdAmount
} from '../../src/services/customDomains.js'
import { isValidHiveAccountName } from '../../src/services/blog/blogHost.js'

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
 * `trx_id` as all zeros. Using that as a key would make every renewal look
 * like the same payment. Prefer the account-history index (unique and stable
 * per account); fall back to block + op position only when a caller has no
 * index, since that pair is not globally unique across transactions in one
 * block.
 */
export function customDomainPaymentId (record, fallback = '') {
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
 * Parse one incoming seller-history row as a custom-domain payment.
 *
 * Only real money movements count. An open `recurrent_transfer` is a plan, not
 * a payment. The initial transfer and every `fill_recurrent_transfer` count.
 *
 * @returns {object|null}
 */
export function parseCustomDomainPaymentRow (row, seller) {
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
  const memo = parseCustomDomainMemo(body.memo)
  if (!memo) return null
  // The payer is the blog account in the first release. A gifted domain can be
  // added later with a separate on-chain authorisation; silently accepting a
  // third-party payer would make ownership ambiguous.
  if (memo.blog !== payer) return null
  const at = timeMs(record.timestamp)
  const index = rowIndex(row)
  const id = customDomainPaymentId(record, index === null ? '' : 'history:' + index)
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
    blog: memo.blog,
    host: memo.host,
    product: memo.product,
    plan: memo.plan,
    amount: amount.value,
    amountLabel: amount.label,
    currency: 'HBD'
  }
}

/** A fresh pending claim, attached to one account and host. */
export function newCustomDomainClaim ({
  host,
  account,
  product,
  now = Date.now()
} = {}) {
  return {
    host,
    account,
    status: CUSTOM_DOMAIN_STATUS.PENDING,
    product,
    price: 0,
    paidThrough: '',
    lastPaidAt: '',
    lastTxid: '',
    dnsOk: false,
    dnsCheckedAt: 0,
    dnsError: '',
    onchainSeenAt: now,
    onchainCheckedAt: 0,
    onchainError: '',
    createdAt: now,
    updatedAt: now,
    releasedAt: 0,
    releaseReason: ''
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
 * Apply one verified payment to a claim.
 *
 * @param {object} claim
 * @param {object} payment result of parseCustomDomainPaymentRow
 * @param {object} plan result of parseCustomDomainProduct
 * @param {{ now?: number }} [options]
 * @returns {{ ok: boolean, reason?: string, periods?: number, paidThrough?: string }}
 */
export function applyCustomDomainPayment (claim, payment, plan, { now = Date.now() } = {}) {
  if (!claim || !payment || !plan) return { ok: false, reason: 'missing' }
  if (claim.host !== payment.host) return { ok: false, reason: 'host-mismatch' }
  if (claim.account !== payment.payer) return { ok: false, reason: 'payer-mismatch' }
  if (claim.product !== payment.product) return { ok: false, reason: 'product-mismatch' }
  if (!plan.price || plan.price <= 0) return { ok: false, reason: 'invalid-plan' }

  // The first payment sets the price. Renewals accept the lower of the
  // grandfathered price and the current product price, so a price change does
  // not strand existing subscribers while a deliberately underpaid renewal is
  // still rejected.
  const storedPrice = Number(claim.price) || 0
  const currentPrice = Number(plan.price) || 0
  const expected = storedPrice > 0
    ? (currentPrice > 0 ? Math.min(storedPrice, currentPrice) : storedPrice)
    : currentPrice
  if (!expected || expected <= 0) return { ok: false, reason: 'invalid-price' }
  const amount = Number(payment.amount)
  if (!Number.isFinite(amount) || amount + 1e-9 < expected) {
    return { ok: false, reason: 'underpaid' }
  }

  const periods = Math.max(1, Math.min(12, Math.floor((amount + 1e-9) / expected)))
  const at = timeMs(payment.at) || now
  const base = Math.max(timeMs(claim.paidThrough), at)
  const periodMs = Math.max(1, Number(plan.recurrenceHours) || CUSTOM_DOMAIN_RECURRENCE_HOURS) * HOUR_MS
  const paidThrough = base + periods * periodMs

  claim.price = expected
  claim.paidThrough = new Date(paidThrough).toISOString()
  claim.lastPaidAt = new Date(at).toISOString()
  claim.lastTxid = payment.id
  claim.updatedAt = now
  claim.status = customDomainLifecycle(claim, now).status
  return {
    ok: true,
    periods,
    paidThrough: claim.paidThrough
  }
}

/** Mark a claim released without deleting its audit trail. */
export function releaseCustomDomainClaim (claim, { now = Date.now(), reason = 'released' } = {}) {
  if (!claim) return null
  claim.releasedAt = now
  claim.releaseReason = String(reason || 'released')
  claim.updatedAt = now
  claim.status = CUSTOM_DOMAIN_STATUS.RELEASED
  return claim
}

/** Refresh the stored lifecycle fields and return a public view. */
export function refreshCustomDomainClaim (claim, { now = Date.now(), graceHours, cutoffDays, retainDays } = {}) {
  const lifecycle = customDomainLifecycle(claim, now, { graceHours, cutoffDays, retainDays })
  claim.status = lifecycle.status
  claim.degradedAt = lifecycle.degradedAt ? new Date(lifecycle.degradedAt).toISOString() : ''
  claim.cutoffAt = lifecycle.cutoffAt ? new Date(lifecycle.cutoffAt).toISOString() : ''
  claim.retainUntil = lifecycle.retainUntil ? new Date(lifecycle.retainUntil).toISOString() : ''
  if (lifecycle.status === CUSTOM_DOMAIN_STATUS.RELEASED && !timeMs(claim.releasedAt)) {
    claim.releasedAt = now
    claim.releaseReason = 'retention-expired'
  }
  return customDomainClaimView(claim, now, { graceHours, cutoffDays, retainDays })
}

export { remember }
