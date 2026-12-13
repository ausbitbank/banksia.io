// Pure merge/finalise helpers for the DHF ledger snapshot.
//
// The generator does one full build, then daily runs read the previous JSON and
// merge only the payouts after its watermark. Keeping the arithmetic here (and
// out of the psql wrapper) lets the unit tests verify that a delta cannot
// double-count, drop a new proposal, or skew a yearly/receiver total.

import {
  categoryForReceiver,
  categoryForProposal,
  categoryOverrideForProposal,
  DHF_OTHER_CATEGORY
} from './dhf-categories.mjs'

export const DHF_LEDGER_SCHEMA_VERSION = 3
export const DHF_CREDIT = {
  source: 'HafSQL',
  author: 'mahdiyari',
  url: 'https://mahdiyari.gitlab.io/hafsql/',
  proposals: '/proposals?search=mahdiyari'
}

const DAY_MS = 24 * 60 * 60 * 1000
const SUM_EPSILON = 0.02

function finite (value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

export function round (value, digits = 3) {
  const factor = Math.pow(10, digits)
  return Math.round(finite(value) * factor) / factor
}

function parseUtc (value) {
  if (!value) return null
  const text = String(value)
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : null
}

function totalDays (start, end) {
  const from = parseUtc(start)
  const to = parseUtc(end)
  if (from === null || to === null) return 0
  return Math.max(0, Math.ceil((to - from) / DAY_MS))
}

function flagsFor (id, receiver) {
  const proposalId = Number(id)
  const name = String(receiver || '').toLowerCase()
  return {
    isReturn: proposalId === 0,
    isStabilizer: name === 'hbdstabilizer'
  }
}

function categoryFor (id, receiver, explicit) {
  const flags = flagsFor(id, receiver)
  if (flags.isReturn || flags.isStabilizer) return null
  return categoryOverrideForProposal(id) || explicit || categoryForReceiver(receiver)
}

function metaToMap (metadata) {
  const map = new Map()
  for (const row of Array.isArray(metadata) ? metadata : []) {
    const id = Number(row?.id)
    if (!Number.isFinite(id)) continue
    map.set(id, row)
  }
  return map
}

function applyMetadata (entry, meta) {
  if (!meta) return entry
  const receiver = meta.receiver || entry.receiver
  const days = totalDays(meta.start_date, meta.end_date)
  const flags = flagsFor(meta.id, receiver)
  return {
    ...entry,
    creator: meta.creator || entry.creator || '',
    receiver,
    subject: meta.subject || entry.subject || '',
    permlink: meta.permlink || entry.permlink || '',
    startDate: meta.start_date || entry.startDate || null,
    endDate: meta.end_date || entry.endDate || null,
    dailyPayHbd: round(finite(meta.daily_pay_hbd, entry.dailyPayHbd)),
    requestedHbd: flags.isReturn ? 0 : round(finite(meta.daily_pay_hbd) * days),
    totalDays: days,
    removed: Boolean(meta.removed),
    isReturn: flags.isReturn,
    isStabilizer: flags.isStabilizer,
    category: categoryFor(meta.id, receiver, entry.category)
  }
}

function newEntry (id, receiver, meta) {
  const flags = flagsFor(id, receiver)
  const base = {
    id: Number(id),
    creator: '',
    receiver: receiver || '',
    subject: '',
    permlink: '',
    startDate: null,
    endDate: null,
    dailyPayHbd: 0,
    requestedHbd: 0,
    paidHbd: 0,
    paidHive: 0,
    fundedDays: 0,
    totalDays: 0,
    removed: false,
    isReturn: flags.isReturn,
    isStabilizer: flags.isStabilizer,
    category: categoryFor(id, receiver, null)
  }
  return applyMetadata(base, meta)
}

function refreshCategory (entry) {
  if (entry.isReturn || entry.isStabilizer) return null
  const override = categoryOverrideForProposal(entry.id)
  if (override) return override
  const mapped = categoryForReceiver(entry.receiver)
  if (!entry.category) return mapped
  // Preserve explicit categories, but let a newly mapped receiver replace a
  // stale "Other" left by an older snapshot.
  if (entry.category === DHF_OTHER_CATEGORY && mapped !== DHF_OTHER_CATEGORY) return mapped
  return entry.category
}

function updateFundedDays (entry) {
  // A haircut payout is HIVE at a conversion rate we do not record, so the HBD
  // daily rate cannot derive days. Leave it null instead of showing 0 days.
  if (finite(entry.paidHive) > 0 && finite(entry.paidHbd) === 0) {
    entry.fundedDays = null
    return entry
  }
  if (!entry.dailyPayHbd || !entry.totalDays) {
    entry.fundedDays = 0
    return entry
  }
  entry.fundedDays = round(Math.min(entry.totalDays, entry.paidHbd / entry.dailyPayHbd), 1)
  return entry
}

/**
 * Build the public ledger shape from proposal rows. Used by both the full build
 * and the incremental merge so totals, receivers and categories always come
 * from the same arithmetic.
 */
export function finalizeLedger ({
  byProposal = [],
  byYear = [],
  stabilizer = {},
  proposalsCreated = 0,
  generatedAt = new Date().toISOString(),
  watermark = null,
  periodFrom = '2020-03-20',
  source = 'HafSQL proposal_pay virtual operations',
  method = '',
  credit = DHF_CREDIT
} = {}) {
  const proposals = (Array.isArray(byProposal) ? byProposal : [])
    .filter(row => row && Number.isFinite(Number(row.id)))
    .map(row => {
      const entry = {
        id: Number(row.id),
        creator: String(row.creator || ''),
        receiver: String(row.receiver || ''),
        subject: String(row.subject || ''),
        permlink: String(row.permlink || ''),
        startDate: row.startDate || null,
        endDate: row.endDate || null,
        dailyPayHbd: round(finite(row.dailyPayHbd)),
        requestedHbd: round(finite(row.requestedHbd)),
        paidHbd: round(finite(row.paidHbd)),
        paidHive: round(finite(row.paidHive)),
        fundedDays: row.fundedDays === null ? null : round(finite(row.fundedDays), 1),
        totalDays: finite(row.totalDays),
        removed: Boolean(row.removed),
        isReturn: Boolean(row.isReturn),
        isStabilizer: Boolean(row.isStabilizer),
        category: row.category || null
      }
      entry.category = refreshCategory(entry)
      return updateFundedDays(entry)
    })
    .sort((a, b) => b.paidHbd - a.paidHbd || b.paidHive - a.paidHive)

  // A proposal that never paid is neither funded nor a receiver. Keep it in
  // byProposal for the history, but do not inflate the funded/receiver counts.
  const paidGrants = proposals.filter(row =>
    !row.isReturn && !row.isStabilizer && row.paidHbd + row.paidHive > 0)
  const receiverMap = new Map()
  for (const row of paidGrants) {
    const category = row.category || categoryForProposal(row.id, row.receiver)
    if (!receiverMap.has(row.receiver)) {
      receiverMap.set(row.receiver, {
        account: row.receiver,
        paidHbd: 0,
        paidHive: 0,
        proposals: 0,
        categories: new Set()
      })
    }
    const entry = receiverMap.get(row.receiver)
    entry.paidHbd += row.paidHbd
    entry.paidHive += row.paidHive
    entry.proposals += 1
    entry.categories.add(category)
  }
  const byReceiver = [...receiverMap.values()]
    .map(({ categories, ...row }) => {
      const category = [...categories][0] || DHF_OTHER_CATEGORY
      return {
        ...row,
        category: categories.size > 1 ? 'Mixed' : category,
        paidHbd: round(row.paidHbd),
        paidHive: round(row.paidHive)
      }
    })
    .sort((a, b) => b.paidHbd - a.paidHbd || b.paidHive - a.paidHive)

  const categoryMap = new Map()
  for (const row of paidGrants) {
    const category = row.category || 'Other'
    if (!categoryMap.has(category)) {
      categoryMap.set(category, { category, paidHbd: 0, paidHive: 0, proposals: 0 })
    }
    const entry = categoryMap.get(category)
    entry.paidHbd += row.paidHbd
    entry.paidHive += row.paidHive
    entry.proposals += 1
  }
  const byCategory = [...categoryMap.values()]
    .map(row => ({ ...row, paidHbd: round(row.paidHbd), paidHive: round(row.paidHive) }))
    .sort((a, b) => b.paidHbd - a.paidHbd || b.paidHive - a.paidHive || a.category.localeCompare(b.category))

  const yearMap = new Map()
  for (const row of (Array.isArray(byYear) ? byYear : [])) {
    const year = Number(row?.year)
    if (!Number.isFinite(year)) continue
    const entry = yearMap.get(year) || { paidHbd: 0, paidHive: 0 }
    entry.paidHbd += finite(row.paidHbd)
    entry.paidHive += finite(row.paidHive)
    yearMap.set(year, entry)
  }
  const years = [...yearMap.entries()]
    .map(([year, row]) => ({ year, paidHbd: round(row.paidHbd), paidHive: round(row.paidHive) }))
    .sort((a, b) => a.year - b.year)

  const grantsHbd = round(paidGrants.reduce((sum, row) => sum + row.paidHbd, 0))
  const grantsHive = round(paidGrants.reduce((sum, row) => sum + row.paidHive, 0))
  const stabilizerHbd = round(proposals
    .filter(row => row.isStabilizer)
    .reduce((sum, row) => sum + row.paidHbd, 0))
  const stabilizerHive = round(proposals
    .filter(row => row.isStabilizer)
    .reduce((sum, row) => sum + row.paidHive, 0))
  const returnProposalHbd = round(proposals
    .filter(row => row.isReturn)
    .reduce((sum, row) => sum + row.paidHbd, 0))
  const returnProposalHive = round(proposals
    .filter(row => row.isReturn)
    .reduce((sum, row) => sum + row.paidHive, 0))

  return {
    schemaVersion: DHF_LEDGER_SCHEMA_VERSION,
    generatedAt,
    dataThrough: watermark?.paidAt || generatedAt,
    source,
    method,
    credit,
    period: {
      from: periodFrom || '2020-03-20',
      to: String(generatedAt).slice(0, 10)
    },
    watermark: watermark || null,
    totals: {
      grantsHbd,
      grantsHive,
      fundedProposals: paidGrants.length,
      receivers: byReceiver.length,
      proposalsCreated: finite(proposalsCreated),
      stabilizerHbd,
      stabilizerHive,
      returnProposalHbd,
      returnProposalHive
    },
    stabilizer: {
      returnedHbd: round(finite(stabilizer.returnedHbd)),
      returnedHive: round(finite(stabilizer.returnedHive))
    },
    byProposal: proposals,
    byReceiver,
    byCategory,
    byYear: years
  }
}

/**
 * Merge payments/transfers after the previous snapshot's watermark.
 *
 * `payments` and `years` carry the receiver from the proposal_pay virtual op so
 * a delta can be classified even when the proposal was removed from
 * current_proposals. Metadata is still used to refresh daily pay, window and
 * category for new/updated proposals.
 */
export function mergePaymentDeltas (previous, {
  payments = [],
  years = [],
  transfers = {},
  metadata = [],
  proposalsCreated = 0,
  generatedAt = new Date().toISOString(),
  watermark = null
} = {}) {
  if (!previous || !Array.isArray(previous.byProposal) || !Array.isArray(previous.byYear)) {
    throw new Error('Previous DHF snapshot is missing byProposal/byYear')
  }

  const metadataMap = metaToMap(metadata)
  const byProposalMap = new Map()
  for (const row of previous.byProposal) {
    byProposalMap.set(Number(row.id), {
      ...row,
      paidHbd: round(finite(row.paidHbd)),
      paidHive: round(finite(row.paidHive)),
      fundedDays: row.fundedDays === null ? null : finite(row.fundedDays),
      dailyPayHbd: finite(row.dailyPayHbd),
      totalDays: finite(row.totalDays),
      requestedHbd: finite(row.requestedHbd)
    })
  }

  for (const delta of payments) {
    const id = Number(delta?.proposalId)
    if (!Number.isFinite(id)) continue
    const receiver = String(delta.receiver || '')
    const paidHbd = round(finite(delta.paidHbd))
    const paidHive = round(finite(delta.paidHive))
    if (!paidHbd && !paidHive) continue

    let entry = byProposalMap.get(id)
    if (!entry) {
      entry = newEntry(id, receiver, metadataMap.get(id))
      byProposalMap.set(id, entry)
    } else {
      entry = applyMetadata(entry, metadataMap.get(id))
      if (receiver) entry.receiver = receiver
      byProposalMap.set(id, entry)
    }
    entry.paidHbd = round(entry.paidHbd + paidHbd)
    entry.paidHive = round(round(finite(entry.paidHive)) + paidHive)
    entry.isReturn = id === 0
    entry.isStabilizer = String(entry.receiver || '').toLowerCase() === 'hbdstabilizer'
    entry.category = categoryFor(id, entry.receiver, entry.category)
    updateFundedDays(entry)
  }

  const yearMap = new Map()
  for (const row of previous.byYear) {
    yearMap.set(Number(row.year), {
      paidHbd: finite(row.paidHbd),
      paidHive: finite(row.paidHive)
    })
  }
  for (const delta of years) {
    const id = Number(delta?.proposalId)
    const year = Number(delta?.year)
    if (!Number.isFinite(id) || !Number.isFinite(year)) continue
    const flags = flagsFor(id, delta.receiver)
    if (flags.isReturn || flags.isStabilizer) continue
    const entry = yearMap.get(year) || { paidHbd: 0, paidHive: 0 }
    entry.paidHbd += finite(delta.paidHbd)
    entry.paidHive += finite(delta.paidHive)
    yearMap.set(year, entry)
  }

  const previousStabilizer = previous.stabilizer || {}
  const stabilizer = {
    returnedHbd: finite(previousStabilizer.returnedHbd) + finite(transfers.returnedHbd),
    returnedHive: finite(previousStabilizer.returnedHive) + finite(transfers.returnedHive)
  }

  return finalizeLedger({
    byProposal: [...byProposalMap.values()],
    byYear: [...yearMap.entries()].map(([year, row]) => ({
      year,
      paidHbd: row.paidHbd,
      paidHive: row.paidHive
    })),
    stabilizer,
    proposalsCreated: finite(proposalsCreated) || finite(previous.totals?.proposalsCreated),
    generatedAt,
    watermark,
    periodFrom: previous.period?.from || '2020-03-20',
    source: previous.source,
    method: previous.method,
    credit: previous.credit || DHF_CREDIT
  })
}

/** Return a list of human-readable consistency errors. */
export function validateLedger (ledger) {
  const errors = []
  if (!ledger || !ledger.totals) return ['ledger.totals is missing']
  const total = finite(ledger.totals.grantsHbd)
  const close = (a, b) => Math.abs(finite(a) - finite(b)) <= SUM_EPSILON

  const proposalTotal = (Array.isArray(ledger.byProposal) ? ledger.byProposal : [])
    .filter(row => !row.isReturn && !row.isStabilizer)
    .reduce((sum, row) => sum + finite(row.paidHbd), 0)
  if (!close(proposalTotal, total)) {
    errors.push(`byProposal grants ${round(proposalTotal)} != totals.grantsHbd ${total}`)
  }

  const receiverTotal = (Array.isArray(ledger.byReceiver) ? ledger.byReceiver : [])
    .reduce((sum, row) => sum + finite(row.paidHbd), 0)
  if (!close(receiverTotal, total)) {
    errors.push(`byReceiver ${round(receiverTotal)} != totals.grantsHbd ${total}`)
  }

  const categoryTotal = (Array.isArray(ledger.byCategory) ? ledger.byCategory : [])
    .reduce((sum, row) => sum + finite(row.paidHbd), 0)
  if (!close(categoryTotal, total)) {
    errors.push(`byCategory ${round(categoryTotal)} != totals.grantsHbd ${total}`)
  }

  const yearTotal = (Array.isArray(ledger.byYear) ? ledger.byYear : [])
    .reduce((sum, row) => sum + finite(row.paidHbd), 0)
  if (!close(yearTotal, total)) {
    errors.push(`byYear ${round(yearTotal)} != totals.grantsHbd ${total}`)
  }

  const hiveTotal = finite(ledger.totals.grantsHive)
  const proposalHiveTotal = (Array.isArray(ledger.byProposal) ? ledger.byProposal : [])
    .filter(row => !row.isReturn && !row.isStabilizer)
    .reduce((sum, row) => sum + finite(row.paidHive), 0)
  if (!close(proposalHiveTotal, hiveTotal)) {
    errors.push(`byProposal HIVE grants ${round(proposalHiveTotal)} != totals.grantsHive ${hiveTotal}`)
  }

  const receiverHiveTotal = (Array.isArray(ledger.byReceiver) ? ledger.byReceiver : [])
    .reduce((sum, row) => sum + finite(row.paidHive), 0)
  if (!close(receiverHiveTotal, hiveTotal)) {
    errors.push(`byReceiver HIVE ${round(receiverHiveTotal)} != totals.grantsHive ${hiveTotal}`)
  }

  const categoryHiveTotal = (Array.isArray(ledger.byCategory) ? ledger.byCategory : [])
    .reduce((sum, row) => sum + finite(row.paidHive), 0)
  if (!close(categoryHiveTotal, hiveTotal)) {
    errors.push(`byCategory HIVE ${round(categoryHiveTotal)} != totals.grantsHive ${hiveTotal}`)
  }

  const yearHiveTotal = (Array.isArray(ledger.byYear) ? ledger.byYear : [])
    .reduce((sum, row) => sum + finite(row.paidHive), 0)
  if (!close(yearHiveTotal, hiveTotal)) {
    errors.push(`byYear HIVE ${round(yearHiveTotal)} != totals.grantsHive ${hiveTotal}`)
  }

  const stabilizerTotal = (Array.isArray(ledger.byProposal) ? ledger.byProposal : [])
    .filter(row => row.isStabilizer)
    .reduce((sum, row) => sum + finite(row.paidHbd), 0)
  if (!close(stabilizerTotal, ledger.totals.stabilizerHbd)) {
    errors.push(`stabilizer proposals ${round(stabilizerTotal)} != totals.stabilizerHbd ${ledger.totals.stabilizerHbd}`)
  }

  const returnTotal = (Array.isArray(ledger.byProposal) ? ledger.byProposal : [])
    .filter(row => row.isReturn)
    .reduce((sum, row) => sum + finite(row.paidHbd), 0)
  if (!close(returnTotal, ledger.totals.returnProposalHbd)) {
    errors.push(`return proposal ${round(returnTotal)} != totals.returnProposalHbd ${ledger.totals.returnProposalHbd}`)
  }

  return errors
}
