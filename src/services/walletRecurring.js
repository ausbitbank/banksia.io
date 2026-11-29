// Recurring payments and subscriptions for the wallet page.
//
// Two sources are combined:
//
//  1. Open `recurrent_transfer` rows from
//     `condenser_api.find_recurrent_transfers`. Those are scheduled by the
//     chain and include the next execution date, remaining executions and the
//     pair id needed to cancel them.
//  2. Patterns inferred from account history. A payer who sends the same amount
//     to the same account on a regular cadence is shown as a detected recurring
//     payment even when no recurrent_transfer is open. `fill_recurrent_transfer`
//     rows are direct evidence and keep their on-chain recurrence.
//
// Everything here is pure so the wallet component stays layout-only and the
// heuristics can be unit tested without mounting Quasar.

import { isV4vappTransfer } from './lightning'
import {
  parseAmount,
  parseProductRef,
  parsePurchaseMemo,
  productRefLabel
} from './shopOrders'

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
// A month is approximated as 730 hours, matching the chain's usual 730-hour
// "monthly" recurrence. It is a display estimate, never a chain value.
const MONTH_HOURS = 730
const MIN_INTERVAL_HOURS = 12
const MAX_INTERVAL_HOURS = 24 * 400
const DEFAULT_MIN_PAYMENTS = 3
const DEFAULT_TOLERANCE = 0.35
const ENDED_WINDOW_MS = 90 * DAY_MS

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function isPlainObject (value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value)
}

function timestampMs (value) {
  const text = String(value || '').trim()
  if (!text) return 0
  const time = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(time) ? time : 0
}

function positiveAmount (value) {
  const amount = parseAmount(value)
  if (!amount) return null
  const number = Number(amount.value)
  if (!Number.isFinite(number) || number <= 0) return null
  return { ...amount, number }
}

/** `daily`, `weekly`, `monthly`, `yearly`, `every 30 days`, `every 6 hours`. */
export function recurringRecurrenceLabel (hours) {
  const value = Number(hours)
  if (!Number.isFinite(value) || value <= 0) return ''
  if (value === 24) return 'daily'
  if (value === 48) return 'every 2 days'
  if (value === 168) return 'weekly'
  if (value === 336) return 'every 2 weeks'
  if (value >= 720 && value <= 744) return 'monthly'
  if (value >= 8736 && value <= 8784) return 'yearly'
  if (value % 168 === 0) return 'every ' + (value / 168) + ' weeks'
  if (value % 24 === 0) return 'every ' + (value / 24) + ' days'
  return 'every ' + value + ' hours'
}

/** Amount per 30-day month for a recurring amount; null when it cannot be estimated. */
export function monthlyEquivalent (amount, recurrenceHours) {
  const number = Number(amount)
  const hours = Number(recurrenceHours)
  if (!Number.isFinite(number) || number <= 0) return null
  if (!Number.isFinite(hours) || hours <= 0) return null
  return number * MONTH_HOURS / hours
}

function vaultMemoRef (memo) {
  if (typeof memo !== 'string' || !memo.trim()) return null
  let parsed
  try {
    parsed = JSON.parse(memo)
  } catch {
    return null
  }
  if (!isPlainObject(parsed) || !isPlainObject(parsed.banksia)) return null
  const banksia = parsed.banksia
  if (banksia.v !== 1) return null
  if (typeof banksia.reader_key !== 'string' || typeof banksia.sub !== 'string') return null
  const product = parseProductRef(parsed.product)
  if (!product) return null
  return {
    product,
    plan: typeof banksia.plan === 'string' ? banksia.plan : '',
    sub: banksia.sub
  }
}

function memoDescriptor (memo, counterparty) {
  const vault = vaultMemoRef(memo)
  if (vault) {
    const product = productRefLabel(vault.product)
    return {
      kind: 'membership',
      product,
      plan: vault.plan,
      sub: vault.sub,
      title: '@' + counterparty + ' membership',
      memoLabel: product ? 'Membership · ' + product : 'Membership'
    }
  }
  const order = parsePurchaseMemo(memo)
  if (order) {
    const product = productRefLabel(order.product)
    return {
      kind: 'order',
      product,
      plan: '',
      sub: '',
      title: '@' + counterparty + ' order',
      memoLabel: product ? 'Order · ' + product : 'Recurring order'
    }
  }
  return {
    kind: 'transfer',
    product: '',
    plan: '',
    sub: '',
    title: '',
    memoLabel: ''
  }
}

function cleanMemoLabel (memo) {
  const text = typeof memo === 'string' ? memo.trim() : ''
  if (!text) return ''
  if (text.startsWith('#') || /^[A-Za-z0-9+/=]{40,}$/.test(text)) return ''
  return text.length > 80 ? text.slice(0, 77) + '…' : text
}

/**
 * Normalise one `find_recurrent_transfers` row for an account.
 *
 * Rows that do not involve the account, carry a zero/invalid amount or have no
 * recurrence are dropped. Cancelled rows are not returned by the API but are
 * guarded against anyway.
 */
export function normalizeRecurrentTransfer (row, username) {
  if (!isPlainObject(row)) return null
  const user = normalizeAccount(username)
  const from = normalizeAccount(row.from)
  const to = normalizeAccount(row.to)
  if (!user || !from || !to || from === to) return null
  const direction = from === user ? 'out' : to === user ? 'in' : ''
  if (!direction) return null

  const amount = positiveAmount(row.amount)
  if (!amount) return null
  const recurrenceHours = Number(row.recurrence)
  if (!Number.isFinite(recurrenceHours) || recurrenceHours <= 0) return null

  const pairId = Math.trunc(Number(row.pair_id)) || 0
  const remainingRaw = Number(row.remaining_executions)
  const remainingExecutions = Number.isFinite(remainingRaw)
    ? Math.max(0, Math.trunc(remainingRaw))
    : null
  const memo = typeof row.memo === 'string' ? row.memo : ''
  const counterparty = direction === 'out' ? to : from
  const descriptor = memoDescriptor(memo, counterparty)
  const trigger = typeof row.trigger_date === 'string' ? row.trigger_date : ''
  const nextExecution = trigger && timestampMs(trigger) ? trigger : ''

  return {
    id: 'scheduled:' + from + ':' + to + ':' + pairId + ':' + recurrenceHours + ':' + amount.label,
    source: 'scheduled',
    active: true,
    from,
    to,
    direction,
    counterparty,
    amount: amount.label,
    amountNumber: amount.number,
    currency: amount.currency,
    recurrenceHours,
    recurrenceLabel: recurringRecurrenceLabel(recurrenceHours),
    remainingExecutions,
    nextExecution,
    lastPayment: '',
    occurrences: null,
    pairId,
    memo,
    kind: descriptor.kind,
    title: descriptor.title || (direction === 'out' ? 'Payment to @' + counterparty : 'Payment from @' + counterparty),
    product: descriptor.product,
    plan: descriptor.plan,
    sub: descriptor.sub,
    memoLabel: descriptor.memoLabel || cleanMemoLabel(memo),
    cancellable: direction === 'out'
  }
}

function historyRecord (entry) {
  const tx = Array.isArray(entry) ? entry[1] : entry
  if (!isPlainObject(tx) || !Array.isArray(tx.op) || tx.op.length < 2) return null
  const data = tx.op[1]
  if (!isPlainObject(data)) return null
  return {
    type: String(tx.op[0] || ''),
    data,
    timestamp: tx.timestamp || '',
    ms: timestampMs(tx.timestamp),
    trxid: tx.trx_id || ''
  }
}

function median (values) {
  const sorted = values.slice().sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

function intervalsConsistent (intervals, tolerance) {
  if (!intervals.length) return false
  const center = median(intervals)
  if (!Number.isFinite(center) || center <= 0) return false
  return intervals.every(value => Math.abs(value - center) <= center * tolerance)
}

function paymentItem (group, recurrenceHours, now, endedWindowMs) {
  const payments = group.payments.slice().sort((a, b) => a.ms - b.ms)
  if (!payments.length) return null
  const last = payments[payments.length - 1]
  const nextMs = last.ms + recurrenceHours * HOUR_MS
  const active = nextMs > now
  if (!active && now - last.ms > endedWindowMs) return null

  const descriptor = memoDescriptor(last.data.memo, group.counterparty)
  const title = descriptor.title || (group.direction === 'out'
    ? 'Payment to @' + group.counterparty
    : 'Payment from @' + group.counterparty)

  return {
    id: 'detected:' + group.key,
    source: 'detected',
    active,
    from: group.direction === 'out' ? group.user : group.counterparty,
    to: group.direction === 'out' ? group.counterparty : group.user,
    direction: group.direction,
    counterparty: group.counterparty,
    amount: last.amount.label,
    amountNumber: last.amount.number,
    currency: last.amount.currency,
    recurrenceHours,
    recurrenceLabel: recurringRecurrenceLabel(recurrenceHours),
    remainingExecutions: null,
    nextExecution: active ? new Date(nextMs).toISOString() : '',
    lastPayment: new Date(last.ms).toISOString(),
    occurrences: payments.length,
    pairId: group.pairId,
    memo: typeof last.data.memo === 'string' ? last.data.memo : '',
    kind: descriptor.kind,
    title,
    product: descriptor.product,
    plan: descriptor.plan,
    sub: descriptor.sub,
    memoLabel: descriptor.memoLabel || cleanMemoLabel(last.data.memo),
    cancellable: false
  }
}

/**
 * Detect recurring payments in account history.
 *
 * `transfer` rows are grouped by counterparty, direction and exact amount; at
 * least three payments with consistent intervals are required. Rows carrying
 * `fill_recurrent_transfer` are stronger evidence: their on-chain recurrence is
 * used when present, and a pair_id groups them across amount changes. Payment
 * app transfers (v4vapp/Lightning) are ignored because their amounts and memos
 * are conversions rather than a stable subscription.
 *
 * Ended patterns stay visible for 90 days so a recently cancelled subscription
 * does not silently disappear.
 *
 * @returns {object[]} detected items, newest next execution first.
 */
export function detectRecurringPayments (entries, {
  username,
  now = Date.now(),
  minPayments = DEFAULT_MIN_PAYMENTS,
  tolerance = DEFAULT_TOLERANCE,
  endedWindowMs = ENDED_WINDOW_MS
} = {}) {
  const user = normalizeAccount(username)
  if (!user) return []
  const groups = new Map()

  for (const entry of Array.isArray(entries) ? entries : []) {
    const record = historyRecord(entry)
    if (!record || !record.ms) continue
    if (record.type !== 'transfer' && record.type !== 'fill_recurrent_transfer') continue
    const data = record.data
    if (isV4vappTransfer(data)) continue
    const from = normalizeAccount(data.from)
    const to = normalizeAccount(data.to)
    if (!from || !to || from === to) continue
    const direction = from === user ? 'out' : to === user ? 'in' : ''
    if (!direction) continue

    const amount = positiveAmount(data.amount)
    if (!amount) continue
    const counterparty = direction === 'out' ? to : from
    const pairId = record.type === 'fill_recurrent_transfer'
      ? Math.trunc(Number(data.pair_id)) || 0
      : 0
    const recurrence = Number(data.recurrence)
    const explicitRecurrence = Number.isFinite(recurrence) && recurrence >= MIN_INTERVAL_HOURS
      ? recurrence
      : 0
    const key = pairId > 0
      ? 'pair:' + direction + ':' + pairId
      : 'pay:' + direction + ':' + counterparty + ':' + amount.label

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        user,
        direction,
        counterparty,
        pairId,
        payments: [],
        explicitRecurrence: 0,
        hasFill: false
      })
    }
    const group = groups.get(key)
    group.payments.push({ ms: record.ms, data, amount, type: record.type })
    if (explicitRecurrence) group.explicitRecurrence = explicitRecurrence
    if (record.type === 'fill_recurrent_transfer') group.hasFill = true
  }

  const detected = []
  for (const group of groups.values()) {
    const ordered = group.payments.slice().sort((a, b) => a.ms - b.ms)
    const uniquePayments = ordered.filter((payment, index) =>
      index === 0 || payment.ms !== ordered[index - 1].ms
    )
    group.payments = uniquePayments
    const timestamps = uniquePayments.map(payment => payment.ms)

    const required = group.hasFill ? 2 : Math.max(2, minPayments)
    let recurrenceHours = group.explicitRecurrence
    if (!recurrenceHours) {
      if (timestamps.length < required) continue
      const intervals = []
      for (let i = 1; i < timestamps.length; i += 1) {
        const gap = (timestamps[i] - timestamps[i - 1]) / HOUR_MS
        if (gap > 0) intervals.push(gap)
      }
      if (!intervalsConsistent(intervals, tolerance)) continue
      const center = median(intervals)
      if (center < MIN_INTERVAL_HOURS || center > MAX_INTERVAL_HOURS) continue
      recurrenceHours = Math.round(center)
    }

    const item = paymentItem(group, recurrenceHours, now, endedWindowMs)
    if (item) detected.push(item)
  }

  return detected.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1
    const nextA = timestampMs(a.nextExecution)
    const nextB = timestampMs(b.nextExecution)
    if (nextA !== nextB) return nextA - nextB
    return timestampMs(b.lastPayment) - timestampMs(a.lastPayment)
  })
}

function sameRecurringPlan (scheduled, detected) {
  if (scheduled.direction !== detected.direction) return false
  if (scheduled.counterparty !== detected.counterparty) return false
  if (scheduled.amount === detected.amount) return true
  return Boolean(scheduled.product && scheduled.product === detected.product)
}

function monthlyTotals (items, direction) {
  const totals = new Map()
  for (const item of items) {
    if (!item.active || item.direction !== direction) continue
    const monthly = monthlyEquivalent(item.amountNumber, item.recurrenceHours)
    if (monthly === null) continue
    totals.set(item.currency, (totals.get(item.currency) || 0) + monthly)
  }
  return [...totals.entries()]
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => b.amount - a.amount)
}

function nextPayment (items) {
  let best = null
  for (const item of items) {
    if (!item.active) continue
    const time = timestampMs(item.nextExecution)
    if (!time) continue
    if (!best || time < best.time) best = { item, time }
  }
  return best ? { item: best.item, date: new Date(best.time).toISOString() } : null
}

/**
 * Build the full recurring-payment view model for the wallet.
 *
 * Open chain schedules are authoritative. History detection fills in gaps for
 * plans that were never opened on-chain or that have already expired, and a
 * detected pattern that matches an open schedule is discarded to avoid
 * double-counting the same subscription.
 */
export function buildRecurringReport ({
  openTransfers = [],
  entries = [],
  username,
  now = Date.now(),
  minPayments = DEFAULT_MIN_PAYMENTS,
  tolerance = DEFAULT_TOLERANCE,
  endedWindowMs = ENDED_WINDOW_MS
} = {}) {
  const user = normalizeAccount(username)
  const scheduled = []
  const seen = new Set()
  for (const row of Array.isArray(openTransfers) ? openTransfers : []) {
    const item = normalizeRecurrentTransfer(row, user)
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    scheduled.push(item)
  }

  const detected = detectRecurringPayments(entries, {
    username: user,
    now,
    minPayments,
    tolerance,
    endedWindowMs
  }).filter(item => !scheduled.some(schedule => sameRecurringPlan(schedule, item)))

  const items = [...scheduled, ...detected].sort((a, b) => {
    if (a.source !== b.source) return a.source === 'scheduled' ? -1 : 1
    if (a.active !== b.active) return a.active ? -1 : 1
    const nextA = timestampMs(a.nextExecution)
    const nextB = timestampMs(b.nextExecution)
    if (nextA && nextB && nextA !== nextB) return nextA - nextB
    if (nextA !== nextB) return nextA ? -1 : 1
    return timestampMs(b.lastPayment) - timestampMs(a.lastPayment)
  })

  return {
    items,
    summary: {
      total: items.length,
      scheduledCount: scheduled.length,
      detectedCount: detected.length,
      outgoingCount: items.filter(item => item.active && item.direction === 'out').length,
      incomingCount: items.filter(item => item.active && item.direction === 'in').length,
      monthlyOut: monthlyTotals(items, 'out'),
      monthlyIn: monthlyTotals(items, 'in'),
      next: nextPayment(items)
    }
  }
}

/**
 * Build the zero-amount `recurrent_transfer` that cancels an open schedule.
 *
 * Only an account's own outgoing schedule can be cancelled. Detected patterns
 * have no open chain plan to cancel and return null.
 *
 * @returns {[string, object]|null}
 */
export function recurringCancelOperation (item, username) {
  if (!isPlainObject(item)) return null
  if (item.source !== 'scheduled' || item.direction !== 'out') return null
  const user = normalizeAccount(username)
  if (!user || normalizeAccount(item.from) !== user) return null
  const to = normalizeAccount(item.to)
  if (!to) return null

  const amount = parseAmount(item.amount)
  if (!amount || Number(amount.value) <= 0) return null
  const recurrence = Math.trunc(Number(item.recurrenceHours))
  if (!Number.isFinite(recurrence) || recurrence < MIN_INTERVAL_HOURS) return null

  const pairId = Math.trunc(Number(item.pairId)) || 0
  const extensions = pairId > 0 ? [{ type: 1, value: { pair_id: pairId } }] : []
  return ['recurrent_transfer', {
    from: user,
    to,
    amount: '0.000 ' + amount.currency,
    memo: typeof item.memo === 'string' ? item.memo : '',
    recurrence,
    executions: 2,
    extensions
  }]
}
