// Read model for the committed DHF payout ledger.
//
// The chain keeps the current proposal state, not a payment ledger. A small,
// build-time snapshot (`public/data/dhf-ledger.json`) carries the actual
// proposal_pay totals so /proposals can show what was paid without scanning
// years of history in the browser. Every helper here is pure; only
// `loadDhfLedger` touches the network.

import { dailyPayAsset, daysTotal, formatHbd } from './proposals'

export const DHF_LEDGER_URL = '/data/dhf-ledger.json'
export const DHF_LEDGER_TTL_MS = 5 * 60 * 1000
export const DHF_OTHER_CATEGORY = 'Other'
export const DHF_LEDGER_CREDIT = {
  source: 'HafSQL',
  author: 'mahdiyari',
  url: 'https://mahdiyari.gitlab.io/hafsql/',
  proposals: '/proposals?search=mahdiyari'
}

let cache = { at: 0, value: null, promise: null }

function finite (value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function round (value, digits = 3) {
  const factor = Math.pow(10, digits)
  return Math.round(finite(value) * factor) / factor
}

function share (part, total) {
  return total > 0 ? finite(part) / total : 0
}

export function normalizeLedger (raw) {
  if (!raw || typeof raw !== 'object') return null
  const totals = raw.totals
  if (!totals || !Array.isArray(raw.byProposal) || !Array.isArray(raw.byReceiver)) return null

  const byProposal = raw.byProposal
    .filter(row => row && Number.isFinite(Number(row.id)))
    .map(row => ({
      id: Number(row.id),
      creator: String(row.creator || ''),
      receiver: String(row.receiver || ''),
      subject: String(row.subject || ''),
      permlink: String(row.permlink || ''),
      startDate: row.startDate || null,
      endDate: row.endDate || null,
      dailyPayHbd: finite(row.dailyPayHbd),
      requestedHbd: finite(row.requestedHbd),
      paidHbd: finite(row.paidHbd),
      // A haircut payout is recorded in HIVE; the two assets never add up.
      paidHive: finite(row.paidHive),
      // null means the ledger cannot derive funded days (HIVE-only payouts
      // carry no HBD-per-day rate).
      fundedDays: row.fundedDays === null ? null : finite(row.fundedDays),
      totalDays: finite(row.totalDays),
      removed: Boolean(row.removed),
      isReturn: Boolean(row.isReturn),
      isStabilizer: Boolean(row.isStabilizer),
      category: row.category || null
    }))

  const byReceiver = raw.byReceiver
    .filter(row => row && row.account)
    .map(row => ({
      account: String(row.account),
      paidHbd: finite(row.paidHbd),
      paidHive: finite(row.paidHive),
      proposals: finite(row.proposals),
      category: row.category || DHF_OTHER_CATEGORY
    }))
    .sort((a, b) => b.paidHbd - a.paidHbd)

  const byCategory = (Array.isArray(raw.byCategory) ? raw.byCategory : [])
    .filter(row => row && row.category)
    .map(row => ({
      category: String(row.category),
      paidHbd: finite(row.paidHbd),
      paidHive: finite(row.paidHive),
      proposals: finite(row.proposals)
    }))
    .sort((a, b) => b.paidHbd - a.paidHbd)

  const byYear = (Array.isArray(raw.byYear) ? raw.byYear : [])
    .filter(row => Number.isFinite(Number(row.year)))
    .map(row => ({ year: Number(row.year), paidHbd: finite(row.paidHbd), paidHive: finite(row.paidHive) }))
    .sort((a, b) => a.year - b.year)

  const credit = raw.credit && typeof raw.credit === 'object' ? raw.credit : {}
  const watermark = raw.watermark && typeof raw.watermark === 'object'
    ? {
        sourceOp: raw.watermark.sourceOp ? String(raw.watermark.sourceOp) : '',
        paidAt: raw.watermark.paidAt || null,
        block: finite(raw.watermark.block, 0),
        transferId: raw.watermark.transferId ? String(raw.watermark.transferId) : ''
      }
    : null

  return {
    schemaVersion: finite(raw.schemaVersion, 0),
    generatedAt: raw.generatedAt || null,
    dataThrough: raw.dataThrough || watermark?.paidAt || raw.generatedAt || null,
    source: raw.source || '',
    method: raw.method || '',
    period: raw.period || {},
    watermark,
    credit: {
      source: credit.source || DHF_LEDGER_CREDIT.source,
      author: credit.author || DHF_LEDGER_CREDIT.author,
      url: credit.url || DHF_LEDGER_CREDIT.url,
      proposals: credit.proposals || DHF_LEDGER_CREDIT.proposals
    },
    totals: {
      grantsHbd: finite(totals.grantsHbd),
      grantsHive: finite(totals.grantsHive),
      fundedProposals: finite(totals.fundedProposals),
      receivers: finite(totals.receivers),
      proposalsCreated: finite(totals.proposalsCreated),
      stabilizerHbd: finite(totals.stabilizerHbd),
      stabilizerHive: finite(totals.stabilizerHive),
      returnProposalHbd: finite(totals.returnProposalHbd),
      returnProposalHive: finite(totals.returnProposalHive)
    },
    stabilizer: {
      returnedHbd: finite(raw.stabilizer?.returnedHbd),
      returnedHive: finite(raw.stabilizer?.returnedHive)
    },
    byProposal,
    byReceiver,
    byCategory,
    byYear
  }
}

export function loadDhfLedger ({ force = false } = {}) {
  const now = Date.now()
  if (!force && cache.value && now - cache.at < DHF_LEDGER_TTL_MS) {
    return Promise.resolve(cache.value)
  }
  if (!force && cache.promise) return cache.promise

  cache.promise = fetch(DHF_LEDGER_URL, {
    cache: 'no-cache',
    headers: { accept: 'application/json' }
  })
    .then(response => {
      if (!response.ok) return null
      return response.json()
    })
    .then(normalizeLedger)
    .catch(() => null)
    .then(value => {
      if (value) {
        cache.value = value
        cache.at = Date.now()
      }
      return value
    })
    .finally(() => {
      cache.promise = null
    })

  return cache.promise
}

export function clearDhfLedgerCache () {
  cache = { at: 0, value: null, promise: null }
}

export function ledgerProposalMap (ledger) {
  const map = new Map()
  if (!ledger) return map
  for (const row of ledger.byProposal) map.set(Number(row.id), row)
  return map
}

export function ledgerProposalFor (ledger, id) {
  if (!ledger) return null
  return ledger.byProposal.find(row => Number(row.id) === Number(id)) || null
}

/** Copy proposals and attach their ledger row without mutating the source. */
export function mergeLedgerIntoProposals (proposals, ledger) {
  const list = Array.isArray(proposals) ? proposals : []
  if (!ledger) return list
  const map = ledgerProposalMap(ledger)
  return list.map(proposal => {
    const entry = map.get(Number(proposal?.id))
    return entry ? { ...proposal, _dhf: entry } : proposal
  })
}

export function ledgerConcentration (rows, limit = 10) {
  const list = (Array.isArray(rows) ? rows : [])
    .map(row => ({ ...row, paidHbd: finite(row?.paidHbd) }))
    .filter(row => row.paidHbd > 0)
    .sort((a, b) => b.paidHbd - a.paidHbd)
  const totalHbd = list.reduce((sum, row) => sum + row.paidHbd, 0)
  const top = count => list.slice(0, Math.max(0, count)).reduce((sum, row) => sum + row.paidHbd, 0)

  let squaredShare = 0
  for (const row of list) {
    const value = share(row.paidHbd, totalHbd)
    squaredShare += value * value
  }

  const ascending = list.slice().sort((a, b) => a.paidHbd - b.paidHbd)
  let weighted = 0
  ascending.forEach((row, index) => {
    weighted += (2 * (index + 1) - ascending.length - 1) * row.paidHbd
  })
  const gini = ascending.length > 1 && totalHbd > 0
    ? weighted / (ascending.length * totalHbd)
    : 0

  return {
    totalHbd,
    receivers: list.length,
    top5Share: share(top(5), totalHbd),
    top10Share: share(top(10), totalHbd),
    topShare: share(top(Math.max(0, limit)), totalHbd),
    hhi: squaredShare * 10000,
    gini,
    rows: list.map(row => ({ ...row, share: share(row.paidHbd, totalHbd) }))
  }
}

export function ledgerTopReceivers (ledger, limit = 8) {
  if (!ledger) return []
  return ledgerConcentration(ledger.byReceiver, limit).rows.slice(0, Math.max(0, limit))
}

export function ledgerYearSeries (ledger) {
  if (!ledger) return []
  const byYear = new Map(ledger.byYear.map(row => [row.year, row.paidHbd]))
  const start = Number(String(ledger.period?.from || '').slice(0, 4)) || 2020
  const endYear = Number(String(ledger.period?.to || ledger.generatedAt || '').slice(0, 4)) || new Date().getFullYear()
  const rows = []
  for (let year = start; year <= Math.max(start, endYear); year++) {
    rows.push({
      year,
      label: String(year),
      paidHbd: finite(byYear.get(year))
    })
  }
  return rows
}

export function ledgerCategoryRows (ledger) {
  if (!ledger) return []
  const total = finite(ledger.totals.grantsHbd)
  return ledger.byCategory.map(row => ({
    ...row,
    share: share(row.paidHbd, total)
  }))
}

/**
 * Actual paid amount for one ledger row, keeping HBD and HIVE apart. Only an
 * empty HBD side is omitted; an HBD-only row stays a plain HBD label.
 */
export function ledgerPaidLabel (entry) {
  if (!entry) return '—'
  const hbd = finite(entry.paidHbd)
  const hive = finite(entry.paidHive)
  const parts = []
  if (hbd > 0 || hive === 0) parts.push(formatHbd(hbd) + ' HBD')
  if (hive > 0) parts.push(formatHbd(hive) + ' HIVE')
  return parts.join(' + ')
}

/** Keep the chart readable: top categories plus a merged "Other" bucket. */
export function topLedgerCategories (ledger, limit = 6) {
  const rows = ledgerCategoryRows(ledger)
  if (rows.length <= limit) return rows
  const head = rows.slice(0, limit)
  const tail = rows.slice(limit)
  const other = tail.reduce((sum, row) => sum + row.paidHbd, 0)
  const otherRow = head.find(row => row.category === DHF_OTHER_CATEGORY)
  if (otherRow) {
    otherRow.paidHbd += other
    otherRow.proposals += tail.reduce((sum, row) => sum + row.proposals, 0)
    otherRow.share = share(otherRow.paidHbd, finite(ledger.totals.grantsHbd))
    return head
  }
  return [
    ...head,
    {
      category: DHF_OTHER_CATEGORY,
      paidHbd: other,
      proposals: tail.reduce((sum, row) => sum + row.proposals, 0),
      share: share(other, finite(ledger.totals.grantsHbd))
    }
  ]
}

/** The current list's nominal request total (excludes #0, stabilizer and spam). */
export function requestedTotalHbd (proposals, maxPlausible = Infinity) {
  return (Array.isArray(proposals) ? proposals : []).reduce((sum, proposal) => {
    if (Number(proposal?.id) === 0) return sum
    if (String(proposal?.receiver || '').toLowerCase() === 'hbdstabilizer') return sum
    // HBD-only: a HIVE request is not part of the HBD budget.
    const daily = dailyPayAsset(proposal)
    if (daily.symbol !== 'HBD') return sum
    if (!daily.amount || daily.amount > maxPlausible) return sum
    return sum + daily.amount * daysTotal(proposal)
  }, 0)
}

/** HIVE-denominated requests in the current list, kept out of the HBD budget. */
export function requestedTotalHive (proposals, maxPlausible = Infinity) {
  return (Array.isArray(proposals) ? proposals : []).reduce((sum, proposal) => {
    if (Number(proposal?.id) === 0) return sum
    if (String(proposal?.receiver || '').toLowerCase() === 'hbdstabilizer') return sum
    const daily = dailyPayAsset(proposal)
    if (daily.symbol !== 'HIVE') return sum
    if (!daily.amount || daily.amount > maxPlausible) return sum
    return sum + daily.amount * daysTotal(proposal)
  }, 0)
}

export function formatCompactAmount (value, digits = 2) {
  const number = finite(value)
  const absolute = Math.abs(number)
  const format = (scaled, suffix) => {
    const text = new Intl.NumberFormat('en-US', {
      maximumFractionDigits: digits,
      minimumFractionDigits: 0
    }).format(scaled)
    return text + suffix
  }
  if (absolute >= 1e9) return format(number / 1e9, 'B')
  if (absolute >= 1e6) return format(number / 1e6, 'M')
  if (absolute >= 1e3) return format(number / 1e3, 'k')
  return formatHbd(number)
}

export const formatCompactHbd = formatCompactAmount

export function ledgerTimestampLabel (value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) return ''
  const text = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC'
  }).format(date)
  return text + ' UTC'
}

export function ledgerSnapshotLabel (ledger) {
  return ledgerTimestampLabel(ledger?.generatedAt)
}

export function ledgerDataThroughLabel (ledger) {
  return ledgerTimestampLabel(ledger?.dataThrough || ledger?.watermark?.paidAt || ledger?.generatedAt)
}

export { round, share }
