// Read-only insights for a managed Banksia Vault relay operator.
//
// The relay account publishes a public status snapshot into its
// `posting_json_metadata["banksia.io"].vault_relay`. Provider payments are
// ordinary HBD transfers (or recurrent transfers) whose memo names the Hive
// Open Market product. This module turns those two public sources into the
// tenant, payment and attention rows the operator console shows. It never
// talks to a provider URL, never holds a key and never changes billing state:
// the relay portal remains the billing authority.

import { parseTimestampMs } from 'src/utils/primitives'

import { relayHealthSummary } from './vault/vaultRelayProvider'

// Cover the longest HOM recurrence (365 days) plus a grace margin.
export const RELAY_OPERATOR_HISTORY_DAYS = 400
export const RELAY_OPERATOR_HISTORY_PAGES = 5
export const RELAY_OPERATOR_PAYMENT_WINDOW_DAYS = 30

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const PRODUCT_RE = /^[a-z][a-z0-9.-]{2,15}\/[a-z0-9][a-z0-9._-]{0,255}$/
const PERIOD_RE = /^(\d{4})-(0[1-9]|1[0-2])$/
const HBD_RE = /^(\d+(?:\.\d{1,3})?) HBD$/
const TRANSFER_OPS = new Set(['transfer', 'recurrent_transfer', 'fill_recurrent_transfer'])

/** Lowercase a Hive account name without a leading `@`. */
export function normalizeRelayAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function normalizeAccount (value) {
  return normalizeRelayAccount(value)
}

function roundHbd (value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000) / 1000
}

function formatHbd (value) {
  const number = Number(value)
  return (Number.isFinite(number) ? Math.max(0, number) : 0).toFixed(3) + ' HBD'
}

/** A safe HTTPS portal origin from chain metadata, or '' when unusable. */
export function safeRelayPortal (value) {
  const text = String(value || '').trim()
  if (!text) return ''
  try {
    const url = new URL(text)
    if (url.protocol !== 'https:' || url.username || url.password) return ''
    return url.toString().replace(/\/+$/, '')
  } catch {
    return ''
  }
}

/** Current UTC Vault period, e.g. `2026-12`. */
export function currentRelayPeriod (now = Date.now()) {
  const date = new Date(now)
  return date.getUTCFullYear() + '-' + String(date.getUTCMonth() + 1).padStart(2, '0')
}

/** First instant of a `YYYY-MM` period, or 0 when the period is invalid. */
export function relayPeriodStart (period) {
  const match = String(period || '').match(PERIOD_RE)
  if (!match) return 0
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)
}

/** Age of the reported bundle period in whole days, or 0 when unknown. */
export function relayPeriodAgeDays (period, now = Date.now()) {
  const start = relayPeriodStart(period)
  if (!start) return 0
  return Math.max(0, Math.floor((now - start) / (24 * 60 * 60 * 1000)))
}

/** Product reference from a payment memo, or '' when the memo is not a product. */
export function relayPaymentProduct (memo) {
  if (memo && typeof memo === 'object' && !Array.isArray(memo)) {
    return String(memo.product || '').trim().toLowerCase()
  }
  const text = String(memo || '').trim()
  if (!text) return ''
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return ''
    return String(parsed.product || '').trim().toLowerCase()
  } catch {
    return ''
  }
}

function paymentRecord (row) {
  if (Array.isArray(row)) {
    return { index: Number(row[0]) || 0, record: row[1] }
  }
  return { index: 0, record: row }
}

/**
 * Parse provider account-history rows into relay payments.
 *
 * A payment is an HBD transfer/recurrent transfer to the provider whose memo
 * is JSON naming the provider listing product, exactly as the upload portal
 * verifies it. Plain-text memos and transfers to other accounts are ignored.
 * Results are oldest first.
 *
 * @returns {object[]} Normalised payments.
 */
export function parseRelayPaymentRows (rows, {
  provider,
  product,
  sinceMs = 0
} = {}) {
  const payee = normalizeAccount(provider)
  const reference = String(product || '').trim().toLowerCase()
  if (!ACCOUNT_RE.test(payee) || !PRODUCT_RE.test(reference)) return []
  const since = Number(sinceMs) > 0 ? Number(sinceMs) : 0
  const payments = []

  for (const row of Array.isArray(rows) ? rows : []) {
    const { index, record } = paymentRecord(row)
    if (!record || typeof record !== 'object' || !Array.isArray(record.op) || record.op.length < 2) continue
    const [name, body] = record.op
    if (!TRANSFER_OPS.has(name)) continue
    if (!body || typeof body !== 'object') continue
    if (normalizeAccount(body.to) !== payee) continue
    const payer = normalizeAccount(body.from)
    if (!ACCOUNT_RE.test(payer)) continue
    const amountMatch = String(body.amount || '').trim().match(HBD_RE)
    if (!amountMatch) continue
    const amount = Number(amountMatch[1])
    if (!Number.isFinite(amount) || amount <= 0) continue
    if (relayPaymentProduct(body.memo) !== reference) continue
    const at = parseTimestampMs(record.timestamp)
    if (!at || (since && at < since)) continue
    payments.push({
      id: String(record.trx_id || record.trxId || 'row-' + index),
      index,
      from: payer,
      to: payee,
      amount: roundHbd(amount),
      amountLabel: formatHbd(amount),
      memo: String(body.memo || ''),
      product: reference,
      type: name,
      recurring: name !== 'transfer',
      timestamp: String(record.timestamp || ''),
      at,
      txid: String(record.trx_id || record.trxId || '')
    })
  }

  return payments.sort((a, b) => a.at - b.at || a.index - b.index)
}

/**
 * De-duplicate the same transfer seen in provider and tenant history. A txid is
 * the stable identity; the fallback keeps malformed older rows from doubling.
 */
export function dedupeRelayPayments (payments) {
  const seen = new Set()
  const out = []
  for (const payment of Array.isArray(payments) ? payments : []) {
    if (!payment || !payment.from) continue
    const key = payment.txid
      ? payment.txid + '|' + payment.from + '|' + payment.amountLabel
      : payment.from + '|' + payment.timestamp + '|' + payment.amountLabel + '|' + payment.type
    if (seen.has(key)) continue
    seen.add(key)
    out.push(payment)
  }
  return out.sort((a, b) => a.at - b.at || a.index - b.index)
}

/**
 * Latest payment per payer plus revenue over the scanned set and a rolling
 * window. The window exists so a busy old ledger does not dominate "recent".
 */
export function summarizeRelayPayments (payments, {
  now = Date.now(),
  windowDays = RELAY_OPERATOR_PAYMENT_WINDOW_DAYS
} = {}) {
  const list = (Array.isArray(payments) ? payments : [])
    .filter(payment => payment && payment.at && Number(payment.amount) > 0)
    .slice()
    .sort((a, b) => a.at - b.at)
  const days = Math.max(1, Number(windowDays) || RELAY_OPERATOR_PAYMENT_WINDOW_DAYS)
  const windowStart = now - days * 24 * 60 * 60 * 1000
  const latestByBlog = {}
  let scannedAmount = 0
  let windowAmount = 0
  let windowCount = 0
  const windowPayers = new Set()
  const scannedPayers = new Set()

  for (const payment of list) {
    scannedAmount += Number(payment.amount) || 0
    scannedPayers.add(payment.from)
    latestByBlog[payment.from] = payment
    if (payment.at >= windowStart) {
      windowAmount += Number(payment.amount) || 0
      windowCount++
      windowPayers.add(payment.from)
    }
  }

  return {
    payments: list,
    latestByBlog,
    windowDays: days,
    windowStart,
    window: {
      amount: roundHbd(windowAmount),
      amountLabel: formatHbd(windowAmount),
      count: windowCount,
      payers: windowPayers.size
    },
    scanned: {
      amount: roundHbd(scannedAmount),
      amountLabel: formatHbd(scannedAmount),
      count: list.length,
      payers: scannedPayers.size
    },
    lastPayment: list.length ? list[list.length - 1] : null
  }
}

/**
 * Payment state for one tenant, based on that blog's newest matched payment.
 * A missing payment is not an accusation: the tenant may be comped or paid by
 * another account, and the portal is the authority.
 */
export function relayTenantPaymentState (payment, {
  now = Date.now(),
  recurrenceHours = 730,
  expectedAmount = 0
} = {}) {
  const expected = Number(expectedAmount) > 0 ? Number(expectedAmount) : 0
  const expectedLabel = expected > 0 ? formatHbd(expected) : ''
  if (!payment) {
    return {
      state: 'unmatched',
      tone: 'neutral',
      label: 'No payment seen',
      detail: 'No matching HBD payment from this blog was found in the scanned window. It may be comped or paid by another account.',
      payment: null,
      paidThrough: 0,
      overdue: false,
      amountShort: false,
      expectedLabel
    }
  }
  const hours = Number(recurrenceHours) > 0 ? Number(recurrenceHours) : 0
  const paidThrough = hours ? payment.at + hours * 60 * 60 * 1000 : 0
  const amountShort = expected > 0 && Number(payment.amount) < expected
  const overdue = Boolean(paidThrough && now > paidThrough)
  if (amountShort) {
    return {
      state: 'short',
      tone: 'warning',
      label: 'Short payment',
      detail: 'The latest payment was ' + payment.amountLabel + '; the listing price is ' + expectedLabel + '.',
      payment,
      paidThrough,
      overdue,
      amountShort,
      expectedLabel
    }
  }
  if (overdue) {
    return {
      state: 'overdue',
      tone: 'negative',
      label: 'Payment overdue',
      detail: 'The latest payment was ' + payment.amountLabel + ' and its paid period ended.',
      payment,
      paidThrough,
      overdue,
      amountShort,
      expectedLabel
    }
  }
  return {
    state: 'active',
    tone: 'positive',
    label: 'Paid',
    detail: hours
      ? 'Covered through ' + new Date(paidThrough).toISOString().slice(0, 10) + '.'
      : 'A matching payment was found.',
    payment,
    paidThrough,
    overdue,
    amountShort,
    expectedLabel
  }
}

function tenantNeedsAttention (tenant) {
  return !tenant.ok ||
    !tenant.certificate ||
    tenant.pending > 0 ||
    !tenant.periodCurrent ||
    tenant.payment.state === 'overdue' ||
    tenant.payment.state === 'short'
}

/**
 * Build the complete operator snapshot from a parsed relay status and payment
 * list. Pure: the page supplies chain reads and the current clock.
 */
export function buildRelayOperatorSnapshot ({
  status,
  provider = null,
  product = '',
  payments = [],
  recurrenceHours = 730,
  expectedAmount = 0,
  historyTruncated = false,
  now = Date.now()
} = {}) {
  const summary = summarizeRelayPayments(payments, { now })
  const periodNow = currentRelayPeriod(now)
  const relays = status && Array.isArray(status.relays) ? status.relays : []
  const tenants = relays
    .filter(relay => relay && ACCOUNT_RE.test(normalizeAccount(relay.blog)))
    .map(relay => {
      const blog = normalizeAccount(relay.blog)
      const period = String(relay.period || '')
      const rawPreissued = Array.isArray(relay.preissued_periods)
        ? relay.preissued_periods
        : (Array.isArray(relay.preissuedPeriods) ? relay.preissuedPeriods : [])
      const preissuedPeriods = [...new Set(
        rawPreissued
          .map(value => String(value || ''))
          .filter(value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value))
      )].sort()
      const storedPeriod = String(relay.bundle_period || relay.bundlePeriod || period || '')
      const payment = relayTenantPaymentState(summary.latestByBlog[blog] || null, {
        now,
        recurrenceHours,
        expectedAmount
      })
      const tenant = {
        blog,
        ok: relay.ok !== false,
        certificate: relay.certificate === true,
        period,
        storedPeriod,
        preissuedPeriods,
        periodCurrent: period === periodNow,
        storedPeriodCurrent: storedPeriod === periodNow,
        preissuedCurrent: preissuedPeriods.includes(periodNow),
        periodAgeDays: relayPeriodAgeDays(period, now),
        pending: Math.max(0, Number(relay.pending) || 0),
        lastBlock: Number(relay.last_block) || 0,
        payment
      }
      tenant.needsAttention = tenantNeedsAttention(tenant)
      return tenant
    })
    .sort((a, b) => {
      if (a.needsAttention !== b.needsAttention) return a.needsAttention ? -1 : 1
      return a.blog.localeCompare(b.blog)
    })

  const capacityMax = Math.max(0, Number(status && status.capacity && status.capacity.maxTenants) || 0)
  const capacityUsed = tenants.length
  const utilisation = capacityMax > 0 ? Math.min(1, capacityUsed / capacityMax) : 0
  const overdueTenants = tenants.filter(tenant => tenant.payment.state === 'overdue').length
  const shortTenants = tenants.filter(tenant => tenant.payment.state === 'short').length
  const unmatchedTenants = tenants.filter(tenant => tenant.payment.state === 'unmatched').length
  const attentionTenants = tenants.filter(tenant => tenant.needsAttention).length
  const health = relayHealthSummary(status, { now })

  const warnings = []
  if (!status) {
    warnings.push({
      tone: 'warning',
      label: 'No live status',
      detail: 'The relay account has not published a vault_relay status document yet.'
    })
  } else {
    if (!status.ok) {
      warnings.push({
        tone: 'negative',
        label: 'Relay reports a problem',
        detail: health.detail
      })
    }
  }
  if (status && capacityMax > 0 && capacityUsed >= capacityMax) {
    warnings.push({
      tone: 'warning',
      label: 'At capacity',
      detail: capacityUsed + ' of ' + capacityMax + ' tenant slots are in use.'
    })
  }
  if (status && tenants.length === 0) {
    warnings.push({
      tone: 'neutral',
      label: 'No tenants yet',
      detail: 'The relay is running but is not serving any blogs.'
    })
  }
  if (overdueTenants > 0) {
    warnings.push({
      tone: 'negative',
      label: overdueTenants + ' overdue payment' + (overdueTenants === 1 ? '' : 's'),
      detail: 'Tenants with an expired paid period. Confirm the portal did not already suspend them.'
    })
  }
  if (shortTenants > 0) {
    warnings.push({
      tone: 'warning',
      label: shortTenants + ' short payment' + (shortTenants === 1 ? '' : 's'),
      detail: 'The latest matched payment was below the listing price.'
    })
  }
  if (status && unmatchedTenants > 0) {
    warnings.push({
      tone: 'neutral',
      label: unmatchedTenants + ' tenant' + (unmatchedTenants === 1 ? '' : 's') + ' without a matched payment',
      detail: 'These may be comped tenants or paid from another account. The portal remains the billing authority.'
    })
  }
  for (const tenant of tenants) {
    if (!tenant.certificate) {
      warnings.push({
        tone: 'negative',
        label: '@' + tenant.blog + ' has no certificate',
        detail: 'Readers fall back to the normal paywall until the creator signs a relay certificate.'
      })
    }
    if (tenant.pending > 0) {
      warnings.push({
        tone: 'warning',
        label: '@' + tenant.blog + ' has ' + tenant.pending + ' queued grant' + (tenant.pending === 1 ? '' : 's'),
        detail: 'The relay has not published every waiting grant yet.'
      })
    }
    if (tenant.period && !tenant.periodCurrent) {
      const stored = tenant.storedPeriod && tenant.storedPeriod !== tenant.period
        ? ' (stored bundle period ' + tenant.storedPeriod + ')'
        : ''
      warnings.push({
        tone: 'warning',
        label: '@' + tenant.blog + ' bundle is ' + tenant.period,
        detail: 'The relay is serving ' + tenant.period + stored + ' while the current period is ' + periodNow +
          '. Upload a refreshed bundle from the Vault dashboard; public-key uploads accept pre-issued periods before month end.'
      })
    }
    if (!tenant.period) {
      warnings.push({
        tone: 'warning',
        label: '@' + tenant.blog + ' has no bundle period',
        detail: 'The relay cannot confirm which content-key period it holds.'
      })
    }
  }
  if (historyTruncated) {
    warnings.push({
      tone: 'warning',
      label: 'Payment scan was truncated',
      detail: 'Only the newest pages of provider history were read. Older payments may be missing from this view.'
    })
  }

  return {
    relayAccount: status ? status.relayAccount : '',
    providerAccount: provider && provider.author ? normalizeAccount(provider.author) : '',
    product: String(product || '').trim().toLowerCase(),
    status,
    health,
    bundleEncryption: status && (status.bundleKey || status.bundle_key) ? 'public-key' : 'passphrase',
    tenants,
    payments: summary.payments.slice().reverse(),
    summary: {
      tenants: tenants.length,
      healthyTenants: tenants.filter(tenant => tenant.ok).length,
      attentionTenants,
      capacityMax,
      capacityUsed,
      utilisation,
      overdueTenants,
      shortTenants,
      unmatchedTenants,
      paymentWindow: summary.window,
      scannedPayments: summary.scanned,
      lastPayment: summary.lastPayment,
      period: periodNow
    },
    warnings
  }
}
