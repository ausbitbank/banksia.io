// Pure shadow-read comparison between a custom-domain claim and an
// entitlement row.
//
// Shadow mode is read-only: both services process the same seller history, and
// this module answers "do the money state and lifecycle agree?". DNS, TLS and
// the on-chain declaration stay owned by the custom-domain plane.

import { customDomainLifecycle } from '../../src/services/customDomains.js'
import { entitlementLifecycle } from '../../src/services/entitlements.js'

const DEFAULT_WINDOWS = { graceHours: 24, cutoffDays: 7, retainDays: 30 }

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

function windowsOf (options) {
  return {
    graceHours: options && options.graceHours !== undefined ? options.graceHours : DEFAULT_WINDOWS.graceHours,
    cutoffDays: options && options.cutoffDays !== undefined ? options.cutoffDays : DEFAULT_WINDOWS.cutoffDays,
    retainDays: options && options.retainDays !== undefined ? options.retainDays : DEFAULT_WINDOWS.retainDays
  }
}

/**
 * Compare one domain claim with one entitlement row.
 *
 * @returns {{
 *   ok: boolean,
 *   skipped?: boolean,
 *   reason?: string,
 *   differences: string[],
 *   expected: object,
 *   actual: object|null
 * }}
 */
export function compareDomainEntitlement (claim, entitlement, { now = Date.now(), ...windows } = {}) {
  const options = windowsOf(windows)
  const claimLifecycle = customDomainLifecycle(claim, now, options)
  const expected = {
    kind: 'custom_domain',
    subject: claim && claim.host ? String(claim.host).toLowerCase() : '',
    account: claim && claim.account ? String(claim.account).toLowerCase() : '',
    paidThrough: iso(claimLifecycle.paidThrough),
    status: claimLifecycle.status
  }

  if (!expected.subject) {
    return { ok: false, reason: 'invalid-claim', differences: ['subject'], expected, actual: null }
  }
  if (claimLifecycle.status === 'released') {
    return { ok: true, skipped: true, reason: 'released', differences: [], expected, actual: null }
  }
  if (!claimLifecycle.paidThrough) {
    return { ok: true, skipped: true, reason: 'unpaid', differences: [], expected, actual: null }
  }
  if (!entitlement) {
    return { ok: false, reason: 'missing', differences: ['missing'], expected, actual: null }
  }

  const actualLifecycle = entitlementLifecycle(entitlement, now, options)
  const actual = {
    kind: typeof entitlement.kind === 'string' ? entitlement.kind : 'custom_domain',
    subject: typeof entitlement.subject === 'string' ? entitlement.subject.toLowerCase() : '',
    account: typeof entitlement.account === 'string' ? entitlement.account.toLowerCase() : '',
    paidThrough: iso(entitlement.paidThrough),
    status: actualLifecycle.status,
    gate: typeof entitlement.gate === 'string' ? entitlement.gate : ''
  }

  const differences = []
  if (actual.kind !== expected.kind) differences.push('kind')
  if (actual.subject !== expected.subject) differences.push('subject')
  if (actual.account !== expected.account) differences.push('account')
  if (actual.paidThrough !== expected.paidThrough) differences.push('paidThrough')
  if (actual.status !== expected.status) differences.push('status')

  return {
    ok: differences.length === 0,
    reason: differences[0] || '',
    differences,
    expected,
    actual
  }
}

/**
 * Compare every paid claim in a domain store with the matching entitlement.
 *
 * `entitlementStore` is the parsed `entitlements.json` document
 * (`{ entitlements: { 'kind:subject': row } }`). `graceMs` skips claims touched
 * within the window, so a payment that one poller applied first is not reported
 * as a mismatch before the other catches up.
 */
export function compareDomainStores (domainStore, entitlementStore, {
  now = Date.now(),
  graceMs = 0,
  limit = 100,
  ...windows
} = {}) {
  const options = windowsOf(windows)
  const claims = domainStore && domainStore.claims && typeof domainStore.claims === 'object'
    ? domainStore.claims
    : {}
  const entitlements = entitlementStore && entitlementStore.entitlements && typeof entitlementStore.entitlements === 'object'
    ? entitlementStore.entitlements
    : {}

  const results = []
  let checked = 0
  let matched = 0
  let mismatched = 0
  let skipped = 0
  let missing = 0

  for (const [key, claim] of Object.entries(claims)) {
    if (!claim || typeof claim !== 'object') continue
    const host = String(claim.host || key).toLowerCase()
    const updatedAt = timeMs(claim.updatedAt)
    if (graceMs > 0 && updatedAt > 0 && now - updatedAt < graceMs) {
      skipped++
      results.push({
        subject: host,
        ok: true,
        skipped: true,
        reason: 'recent',
        differences: [],
        expected: null,
        actual: null
      })
      continue
    }
    const entitlement = entitlements['custom_domain:' + host] || null
    const comparison = compareDomainEntitlement({ ...claim, host }, entitlement, { now, ...options })
    if (comparison.skipped) {
      skipped++
    } else {
      checked++
      if (comparison.ok) matched++
      else mismatched++
    }
    if (comparison.reason === 'missing') missing++
    if (!comparison.ok) {
      results.push({ subject: host, ...comparison })
    }
  }

  results.sort((a, b) => String(a.subject).localeCompare(String(b.subject)))
  return {
    at: new Date(now).toISOString(),
    checked,
    matched,
    mismatched,
    skipped,
    missing,
    ok: mismatched === 0,
    results: results.slice(0, Math.max(1, limit))
  }
}

/** Compact one-line summary for logs and CLI output. */
export function shadowSummary (report) {
  if (!report) return 'shadow: no report'
  const error = report.error ? ' error=' + report.error : ''
  return 'shadow: checked=' + report.checked +
    ' matched=' + report.matched +
    ' mismatched=' + report.mismatched +
    ' skipped=' + report.skipped +
    ' missing=' + report.missing + error
}
