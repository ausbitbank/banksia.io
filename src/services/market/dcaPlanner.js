// Local-only DCA/recurring-buy reminder plans. Nothing in this module signs,
// broadcasts, or records an order; a plan only schedules a reminder that can
// prefill the normal market ticket for the user to review and submit.

import { t } from '../../i18n'

export const DCA_STORAGE_KEY = 'hive.market.dcaPlans.v1'
export const DCA_PAIR = 'HIVE/HBD'

export const DCA_CADENCES = [
  { value: 'daily', get label () { return t('transferDialog.recurrenceDaily') } },
  { value: 'weekly', get label () { return t('vaultSettings.cadenceWeekly') } },
  { value: 'monthly', get label () { return t('vaultSettings.cadenceMonthly') } }
]

const DAY_MS = 24 * 60 * 60 * 1000
const MONTH_NAMES = new Set(['daily', 'weekly', 'monthly'])
let dcaIdCounter = 0

function resolveStorage (storage) {
  if (storage !== undefined) return storage
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function readJson (storage, key) {
  try {
    const raw = storage?.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeJson (storage, key, value) {
  try {
    if (!storage?.setItem) return false
    storage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function positiveNumber (value) {
  if (value === null || value === undefined || value === '') return null
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

function finiteNumber (value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function makeDcaPlanId (now) {
  dcaIdCounter += 1
  return `dca-${now.toString(36)}-${dcaIdCounter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function normalizeCadence (value) {
  const cadence = String(value ?? '').trim().toLowerCase()
  return MONTH_NAMES.has(cadence) ? cadence : ''
}

export function cadenceLabel (value) {
  const cadence = normalizeCadence(value)
  const found = DCA_CADENCES.find(item => item.value === cadence)
  return found ? found.label : ''
}

function daysInUtcMonth (year, monthIndex) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
}

function addUtcMonthsClamped (timestamp, months) {
  const date = new Date(timestamp)
  const totalMonth = date.getUTCMonth() + months
  const year = date.getUTCFullYear() + Math.floor(totalMonth / 12)
  const month = ((totalMonth % 12) + 12) % 12
  const day = Math.min(date.getUTCDate(), daysInUtcMonth(year, month))
  return Date.UTC(
    year,
    month,
    day,
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds()
  )
}

/** Add one cadence period to a timestamp using UTC calendar math. */
export function addCadence (timestamp, cadence) {
  const base = Number(timestamp)
  const period = normalizeCadence(cadence)
  if (!Number.isFinite(base) || !period) return null
  if (period === 'daily') return base + DAY_MS
  if (period === 'weekly') return base + 7 * DAY_MS
  return addUtcMonthsClamped(base, 1)
}

/** The first cadence occurrence strictly after `now`. */
export function nextDueAfter (now, cadence) {
  const base = Number(now)
  const period = normalizeCadence(cadence)
  if (!Number.isFinite(base) || !period) return null
  return nextScheduledAfter(base, period, base)
}

/**
 * First scheduled occurrence strictly after `after`, anchored at `anchor`.
 * Monthly anchors keep their original day-of-month (clamped for short months),
 * so Jan 31 schedules Feb 28 and then Mar 31 rather than drifting to Mar 28.
 */
export function nextScheduledAfter (anchor, cadence, after) {
  const anchorMs = Number(anchor)
  const afterMs = Number(after)
  const period = normalizeCadence(cadence)
  if (!Number.isFinite(anchorMs) || !Number.isFinite(afterMs) || !period) return null
  if (anchorMs > afterMs) return anchorMs
  if (period === 'daily' || period === 'weekly') {
    const unit = period === 'daily' ? DAY_MS : 7 * DAY_MS
    const steps = Math.max(1, Math.floor((afterMs - anchorMs) / unit) + 1)
    return anchorMs + steps * unit
  }
  const anchorDate = new Date(anchorMs)
  const afterDate = new Date(afterMs)
  let months = (afterDate.getUTCFullYear() - anchorDate.getUTCFullYear()) * 12 +
    (afterDate.getUTCMonth() - anchorDate.getUTCMonth())
  if (months < 0) months = 0
  let candidate = addUtcMonthsClamped(anchorMs, months)
  if (candidate <= afterMs) {
    months += 1
    candidate = addUtcMonthsClamped(anchorMs, months)
  }
  return candidate
}

export function normalizeDcaPlan (raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : ''
  const side = raw.side === 'buy' || raw.side === 'sell' ? raw.side : ''
  const cadence = normalizeCadence(raw.cadence)
  const amount = positiveNumber(raw.amount)
  const nextDue = positiveNumber(raw.nextDue)
  const anchorAt = positiveNumber(raw.anchorAt) ?? nextDue
  if (!id || !name || !side || !cadence || !amount || !nextDue || !anchorAt) return null
  const createdAt = positiveNumber(raw.createdAt) ?? nextDue
  const updatedAt = positiveNumber(raw.updatedAt) ?? createdAt
  return {
    id,
    name,
    pair: DCA_PAIR,
    side,
    asset: side === 'buy' ? 'HIVE' : 'HBD',
    spendAsset: side === 'buy' ? 'HBD' : 'HIVE',
    amount,
    cadence,
    anchorAt,
    nextDue,
    paused: raw.paused === true,
    createdAt,
    updatedAt
  }
}

/**
 * Build a normalized plan. `side: 'buy'` gets HIVE and spends HBD;
 * `side: 'sell'` gets HBD and spends HIVE. `amount` is the spend amount.
 */
export function createDcaPlan (input = {}, { now = Date.now(), id = null } = {}) {
  if (!input || typeof input !== 'object') return null
  const nowMs = finiteNumber(now, Date.now())
  const pair = input.pair === undefined || input.pair === null || input.pair === ''
    ? DCA_PAIR
    : String(input.pair).trim().toUpperCase()
  if (pair !== DCA_PAIR) return null
  let side = input.side === 'buy' || input.side === 'sell' ? input.side : ''
  if (!side) {
    const asset = String(input.asset ?? '').trim().toUpperCase()
    if (asset === 'HIVE') side = 'buy'
    else if (asset === 'HBD') side = 'sell'
  }
  if (!side) return null
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 60) : ''
  if (!name) return null
  const cadence = normalizeCadence(input.cadence)
  if (!cadence) return null
  const amount = positiveNumber(input.amount)
  if (!amount) return null

  const rawStart = input.nextDue ?? input.firstDue ?? input.startAt
  let nextDue
  if (rawStart !== undefined && rawStart !== null && rawStart !== '') {
    nextDue = positiveNumber(rawStart)
    if (!nextDue) return null
  } else {
    nextDue = nextDueAfter(nowMs, cadence)
    if (!nextDue) return null
  }
  const anchorAt = positiveNumber(input.anchorAt) ?? nextDue
  const planId = typeof (id || input.id) === 'string' && String(id || input.id).trim()
    ? String(id || input.id).trim()
    : makeDcaPlanId(nowMs)
  return normalizeDcaPlan({
    id: planId,
    name,
    pair: DCA_PAIR,
    side,
    amount,
    cadence,
    anchorAt,
    nextDue,
    paused: false,
    createdAt: nowMs,
    updatedAt: nowMs
  })
}

export function isDcaPlanDue (plan, now = Date.now()) {
  if (!plan || plan.paused === true) return false
  const nextDue = Number(plan.nextDue)
  const nowMs = Number(now)
  return Number.isFinite(nextDue) && Number.isFinite(nowMs) && nextDue <= nowMs
}

export function dueDcaPlans (plans, now = Date.now()) {
  if (!Array.isArray(plans)) return []
  return plans
    .filter(plan => isDcaPlanDue(plan, now))
    .slice()
    .sort((a, b) => Number(a.nextDue) - Number(b.nextDue))
}

/** Advance a plan's reminder to its next future occurrence without executing it. */
export function advanceDcaPlan (plan, { now = Date.now() } = {}) {
  const normalized = normalizeDcaPlan(plan)
  if (!normalized) return null
  const nowMs = finiteNumber(now, Date.now())
  const floor = Math.max(nowMs, normalized.nextDue)
  const nextDue = nextScheduledAfter(normalized.anchorAt || normalized.nextDue, normalized.cadence, floor)
  if (!(nextDue > normalized.nextDue)) return normalized
  return normalizeDcaPlan({ ...normalized, nextDue, updatedAt: nowMs })
}

function normalizePlanList (raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.plans) ? raw.plans : []
  const seen = new Set()
  const plans = []
  for (const item of list) {
    const plan = normalizeDcaPlan(item)
    if (!plan || seen.has(plan.id)) continue
    seen.add(plan.id)
    plans.push(plan)
  }
  return plans
}

export function loadDcaPlans (storage) {
  return normalizePlanList(readJson(resolveStorage(storage), DCA_STORAGE_KEY))
}

export function saveDcaPlans (storage, plans) {
  const normalized = normalizePlanList(plans)
  writeJson(resolveStorage(storage), DCA_STORAGE_KEY, normalized)
  return normalized
}

export function addDcaPlan (storage, input, { now = Date.now(), id = null } = {}) {
  const store = resolveStorage(storage)
  const plans = loadDcaPlans(store)
  const plan = createDcaPlan(input, { now, id })
  if (!plan) return { plan: null, plans }
  if (plans.some(item => item.id === plan.id)) return { plan: null, plans }
  const saved = saveDcaPlans(store, [...plans, plan])
  return { plan, plans: saved }
}

export function updateDcaPlan (storage, planId, patch = {}, { now = Date.now() } = {}) {
  const store = resolveStorage(storage)
  const plans = loadDcaPlans(store)
  const index = plans.findIndex(plan => plan.id === planId)
  if (index < 0) return { plan: null, plans }
  const current = plans[index]
  const nowMs = finiteNumber(now, Date.now())
  const updated = normalizeDcaPlan({
    ...current,
    ...patch,
    id: current.id,
    pair: DCA_PAIR,
    createdAt: current.createdAt,
    updatedAt: nowMs
  })
  if (!updated) return { plan: current, plans }
  const next = plans.slice()
  next[index] = updated
  const saved = saveDcaPlans(store, next)
  return { plan: saved[index], plans: saved }
}

export function setDcaPlanPaused (storage, planId, paused, { now = Date.now() } = {}) {
  return updateDcaPlan(storage, planId, { paused: Boolean(paused) }, { now })
}

export function advanceDcaPlanInStore (storage, planId, { now = Date.now() } = {}) {
  const store = resolveStorage(storage)
  const plans = loadDcaPlans(store)
  const current = plans.find(plan => plan.id === planId)
  if (!current) return { plan: null, plans }
  const advanced = advanceDcaPlan(current, { now })
  if (!advanced) return { plan: current, plans }
  return updateDcaPlan(store, planId, { nextDue: advanced.nextDue, anchorAt: advanced.anchorAt }, { now })
}

export function removeDcaPlan (storage, planId) {
  const store = resolveStorage(storage)
  const plans = loadDcaPlans(store)
  const removed = plans.find(plan => plan.id === planId) || null
  if (!removed) return { plan: null, plans }
  const saved = saveDcaPlans(store, plans.filter(plan => plan.id !== planId))
  return { plan: removed, plans: saved }
}
