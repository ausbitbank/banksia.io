// Local-first cost-basis and realized P&L ledger.
//
// Events are normalized into one flat shape so manual entry, CSV imports and
// conservative Hive-history normalization feed the same pure matching engine.
// No market prices are fetched or invented here: a missing price stays `null`
// and is surfaced as a coverage gap rather than silently becoming zero.
//
// Event schema:
//   { id, timestamp, type, asset, quantity, priceUsd, proceedsUsd, feeUsd,
//     counterparty, memo, txId, source, manualEdited }
//
// - timestamp is epoch milliseconds.
// - asset is HIVE, HBD, HP or HE:<SYMBOL>.
// - priceUsd is per unit and may be null when no real price is known.
// - proceedsUsd is an optional total sale/convert proceeds override; otherwise
//   sell and convert use quantity * priceUsd. Sells and converts subtract
//   feeUsd from proceeds. Buys (and other acquisitions) add feeUsd to cost
//   basis. A standalone `fee` event records a fee expense without moving lots.
// - opening, buy, income and transfer_in create lots. income also contributes
//   quantity * priceUsd to incomeUsd when the price is known.
// - sell and convert consume lots per method and realize gain/loss.
// - transfer_out consumes lots at zero proceeds and carries cost out without
//   realizing a taxable gain/loss (non-taxable lot movement).
// - Unmatched disposal quantity is never silently dropped; it is recorded on
//   the disposal and in coverage.unmatchedSells.
// - All events are processed oldest-first (timestamp, then id) for stable
//   tie-breaking. FIFO/LIFO/HIFO consume lots in a deterministic order; average
//   pools each asset and consumes at the running average unit cost.
//
// CSV import header:
//   timestamp,type,asset,quantity,price_usd,fee_usd,counterparty,tx_id,note
//
// Tax CSV export writes disposal rows followed by a blank line and a summary
// section (summary_metric,asset,value).

import { t } from '../../i18n'
import { csvCell } from '../../utils/csv'
import { normalizeAccountName } from '../../utils/primitives'

export const COST_BASIS_EVENT_TYPES = Object.freeze([
  'buy',
  'sell',
  'income',
  'transfer_in',
  'transfer_out',
  'convert',
  'fee',
  'opening'
])

export const COST_BASIS_METHODS = Object.freeze(['fifo', 'lifo', 'hifo', 'average'])

export const COST_BASIS_METHOD_OPTIONS = Object.freeze([
  { value: 'fifo', get label () { return t('costBasis.method.fifo') } },
  { value: 'lifo', get label () { return t('costBasis.method.lifo') } },
  { value: 'hifo', get label () { return t('costBasis.method.hifo') } },
  { value: 'average', get label () { return t('costBasis.method.average') } }
])

export const COST_BASIS_CSV_COLUMNS = Object.freeze([
  'timestamp',
  'type',
  'asset',
  'quantity',
  'price_usd',
  'fee_usd',
  'counterparty',
  'tx_id',
  'note'
])

export const COST_BASIS_CSV_HEADER = COST_BASIS_CSV_COLUMNS.join(',')

export const COST_BASIS_TAX_COLUMNS = Object.freeze([
  'event_id',
  'timestamp',
  'type',
  'asset',
  'quantity',
  'matched_quantity',
  'unmatched_quantity',
  'proceeds_usd',
  'cost_basis_usd',
  'realized_gain_usd',
  'holding_days',
  'taxable',
  'fee_usd',
  'matched_lots',
  'unmatched'
])

export const COST_BASIS_TAX_SUMMARY_COLUMNS = Object.freeze([
  'summary_metric',
  'asset',
  'value'
])

export const COST_BASIS_STORAGE_KEY = 'banksia.costBasis.v1'

export const MAX_COST_BASIS_EVENTS = 2000
export const MAX_COST_BASIS_ACCOUNTS = 20
export const MAX_COST_BASIS_IMPORT_ROWS = 5000
export const MAX_COST_BASIS_CSV_CHARS = 2 * 1024 * 1024
export const MAX_COST_BASIS_WARNINGS = 200
export const MAX_EVENT_ID_LENGTH = 80
export const MAX_MEMO_LENGTH = 500
export const MAX_COUNTERPARTY_LENGTH = 64
export const MAX_TX_ID_LENGTH = 80
export const MAX_QUANTITY = 1e15
export const MAX_USD = 1e12

const DAY_MS = 24 * 60 * 60 * 1000
// Lots and conversions are stored as JS floats. 1e-12 is too tight for
// residuals from long chains of lot subtraction; 1e-9 stays below Hive's
// 8-decimal token precision while preventing false unmatched warnings.
const EPSILON = 1e-9
const ASSET_RE = /^HE:[A-Z0-9][A-Z0-9._-]{0,31}$/
const EVENT_ID_RE = /^[A-Za-z0-9._:@=-]{1,80}$/
const KEY_REDACT_RE = /\b(?:STM[1-9A-HJ-NP-Za-km-z]{30,}|TST[1-9A-HJ-NP-Za-km-z]{30,}|5[HJK][1-9A-HJ-NP-Za-km-z]{30,}|6P[1-9A-HJ-NP-Za-km-z]{30,})\b/g
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g

let eventIdCounter = 0

function redactSecrets (value) {
  return String(value ?? '').replace(KEY_REDACT_RE, '[redacted-key]')
}

function cleanText (value, max = 240) {
  return redactSecrets(value)
    .replace(CONTROL_RE, '')
    .trim()
    .slice(0, max)
}

function cleanNumber (value) {
  if (!Number.isFinite(value)) return 0
  return Object.is(value, -0) ? 0 : value
}

function cleanQuantity (value) {
  const number = cleanNumber(value)
  return Math.abs(number) <= EPSILON ? 0 : number
}

function nextEventId (prefix = 'cb') {
  eventIdCounter += 1
  return prefix + '-' + eventIdCounter.toString(36)
}

export function normalizeCostBasisAsset (value) {
  const text = String(value ?? '').trim().toUpperCase()
  if (text === 'HIVE' || text === 'HBD' || text === 'HP') return text
  return ASSET_RE.test(text) ? text : null
}

export function normalizeCostBasisType (value) {
  const text = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  return COST_BASIS_EVENT_TYPES.includes(text) ? text : null
}

export function normalizeCostBasisMethod (value, fallback = 'fifo') {
  const text = String(value ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '')
  if (text === 'fifo' || text === 'lifo' || text === 'hifo') return text
  if (text === 'average' || text === 'averagecost' || text === 'avg' || text === 'ac' || text === 'weightedaverage') return 'average'
  return fallback
}

/** Parse an ISO/Hive timestamp, Date or epoch-ms value into epoch milliseconds. */
export function parseCostBasisTimestamp (value) {
  if (value instanceof Date) {
    const ms = value.getTime()
    return Number.isFinite(ms) && ms >= 0 ? Math.trunc(ms) : null
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && value <= 8.64e15 ? Math.trunc(value) : null
  }
  if (typeof value !== 'string') return null
  let text = value.trim()
  if (!text) return null
  if (/^\d+$/.test(text)) {
    const ms = Number(text)
    return Number.isFinite(ms) && ms >= 0 && ms <= 8.64e15 ? Math.trunc(ms) : null
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    text += 'T00:00:00Z'
  } else {
    text = text.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T')
    if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(text)) text += 'Z'
  }
  const ms = Date.parse(text)
  return Number.isFinite(ms) && ms >= 0 ? Math.trunc(ms) : null
}

function parseNumberValue (value, { allowEmpty = false, blankValue = null } = {}) {
  if (value === null || value === undefined) {
    return allowEmpty ? { value: blankValue } : { error: t('costBasis.error.valueRequired') }
  }
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return allowEmpty ? { value: blankValue } : { error: t('costBasis.error.valueRequired') }
    const parsed = Number(text.replace(/,/g, ''))
    if (!Number.isFinite(parsed)) return { error: t('costBasis.error.valueFinite') }
    return { value: parsed }
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { error: t('costBasis.error.valueFinite') }
  }
  return { value }
}

function normalizeId (raw, fallbackPrefix) {
  const text = raw === null || raw === undefined ? '' : cleanText(raw, 120)
  if (!text) return nextEventId(fallbackPrefix)
  if (EVENT_ID_RE.test(text) && text.length <= MAX_EVENT_ID_LENGTH) return text
  const compact = text.replace(/[^A-Za-z0-9._:@=-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, MAX_EVENT_ID_LENGTH)
  if (compact && EVENT_ID_RE.test(compact)) return compact
  return nextEventId(fallbackPrefix)
}

/**
 * Validate and normalize one raw event.
 * Returns `{ event, errors }`; errors is a list of `{ field, message }`.
 * Optional fields are capped/cleaned. priceUsd may be null (unknown price).
 */
export function validateCostBasisEvent (raw, { source = 'manual', id = null } = {}) {
  const errors = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { event: null, errors: [{ field: 'event', message: t('costBasis.error.eventObject') }] }
  }

  const type = normalizeCostBasisType(raw.type)
  if (!type) {
    errors.push({
      field: 'type',
      message: t('costBasis.error.typeInvalid', { types: COST_BASIS_EVENT_TYPES.join(', ') })
    })
  }

  const asset = normalizeCostBasisAsset(raw.asset)
  if (!asset) {
    errors.push({ field: 'asset', message: t('costBasis.error.assetInvalid') })
  }

  const timestamp = parseCostBasisTimestamp(raw.timestamp)
  if (timestamp === null) {
    errors.push({ field: 'timestamp', message: t('costBasis.error.timestampInvalid') })
  }

  const quantityResult = parseNumberValue(raw.quantity)
  if (quantityResult.error) {
    errors.push({ field: 'quantity', message: t('costBasis.error.quantityInvalid', { reason: quantityResult.error }) })
  } else if (quantityResult.value < 0) {
    errors.push({ field: 'quantity', message: t('costBasis.error.quantityNegative') })
  } else if (quantityResult.value > MAX_QUANTITY) {
    errors.push({ field: 'quantity', message: t('costBasis.error.quantityCap') })
  }

  const priceResult = parseNumberValue(raw.priceUsd, { allowEmpty: true, blankValue: null })
  if (priceResult.error) {
    errors.push({ field: 'priceUsd', message: t('costBasis.error.priceInvalid', { reason: priceResult.error }) })
  } else if (priceResult.value !== null && priceResult.value < 0) {
    errors.push({ field: 'priceUsd', message: t('costBasis.error.priceNegative') })
  } else if (priceResult.value !== null && priceResult.value > MAX_USD) {
    errors.push({ field: 'priceUsd', message: t('costBasis.error.priceCap') })
  }

  const proceedsResult = parseNumberValue(raw.proceedsUsd, { allowEmpty: true, blankValue: null })
  if (proceedsResult.error) {
    errors.push({ field: 'proceedsUsd', message: t('costBasis.error.proceedsInvalid', { reason: proceedsResult.error }) })
  } else if (proceedsResult.value !== null && proceedsResult.value < 0) {
    errors.push({ field: 'proceedsUsd', message: t('costBasis.error.proceedsNegative') })
  } else if (proceedsResult.value !== null && proceedsResult.value > MAX_USD) {
    errors.push({ field: 'proceedsUsd', message: t('costBasis.error.proceedsCap') })
  }

  const feeResult = parseNumberValue(raw.feeUsd, { allowEmpty: true, blankValue: 0 })
  if (feeResult.error) {
    errors.push({ field: 'feeUsd', message: t('costBasis.error.feeInvalid', { reason: feeResult.error }) })
  } else if (feeResult.value < 0) {
    errors.push({ field: 'feeUsd', message: t('costBasis.error.feeNegative') })
  } else if (feeResult.value > MAX_USD) {
    errors.push({ field: 'feeUsd', message: t('costBasis.error.feeCap') })
  }

  if (errors.length) return { event: null, errors }

  const memoRaw = raw.memo !== undefined && raw.memo !== null && String(raw.memo) !== ''
    ? raw.memo
    : (raw.note ?? raw.notes ?? '')
  const counterpartyRaw = raw.counterparty ?? raw.counterParty ?? ''
  const txIdRaw = raw.txId ?? raw.tx_id ?? raw.txid ?? ''
  const eventSource = cleanText(raw.source || source || 'manual', 32) || 'manual'

  const event = {
    id: normalizeId(id ?? raw.id, 'cb'),
    timestamp,
    type,
    asset,
    quantity: cleanQuantity(quantityResult.value),
    priceUsd: priceResult.value,
    proceedsUsd: proceedsResult.value,
    feeUsd: cleanNumber(feeResult.value),
    counterparty: cleanText(counterpartyRaw, MAX_COUNTERPARTY_LENGTH),
    memo: cleanText(memoRaw, MAX_MEMO_LENGTH),
    txId: cleanText(txIdRaw, MAX_TX_ID_LENGTH),
    source: eventSource,
    manualEdited: raw.manualEdited === true
  }
  return { event, errors: [] }
}

/** Validate and normalize one event, returning null when invalid. */
export function normalizeCostBasisEvent (raw, options = {}) {
  return validateCostBasisEvent(raw, options).event
}

/** Build a normalized manual event with a generated id when none is supplied. */
export function createCostBasisEvent (input = {}, options = {}) {
  const withTimestamp = input && typeof input === 'object' && (input.timestamp === undefined || input.timestamp === null || input.timestamp === '')
    ? { ...input, timestamp: options.now ?? Date.now() }
    : input
  return normalizeCostBasisEvent(withTimestamp, { source: 'manual', ...options })
}

function addWarning (warnings, message) {
  if (warnings.length < MAX_COST_BASIS_WARNINGS) {
    warnings.push(message)
  } else if (warnings.length === MAX_COST_BASIS_WARNINGS) {
    warnings.push(t('costBasis.error.warningLimit'))
  }
}

function makeAssetSummary (asset) {
  return {
    asset,
    acquiredQuantity: 0,
    disposedQuantity: 0,
    soldQuantity: 0,
    convertedQuantity: 0,
    transferredOutQuantity: 0,
    remainingQuantity: 0,
    proceedsUsd: 0,
    costBasisUsd: 0,
    realizedGainUsd: 0,
    incomeUsd: 0,
    feesUsd: 0,
    remainingCostBasisUsd: 0,
    unmatchedQuantity: 0,
    disposalCount: 0,
    incomeCount: 0,
    missingPriceCount: 0
  }
}

function lotUnitCost (quantity, priceUsd, feeUsd) {
  if (priceUsd === null || priceUsd === undefined) return { unitCost: null, costBasisUsd: null }
  const costBasisUsd = quantity * priceUsd + feeUsd
  return {
    unitCost: quantity > 0 ? costBasisUsd / quantity : 0,
    costBasisUsd
  }
}

/**
 * Compute cost basis, disposals, income and coverage metrics for an event list.
 *
 * @param {{ events?: object[], method?: string, unknownOps?: object[] }} input
 * @returns {object} ledger result with lots, disposals, summaryByAsset, totals,
 *   coverage and warnings.
 */
export function computeCostBasis ({ events = [], method = 'fifo', unknownOps = [] } = {}) {
  const warnings = []
  const rawMethod = String(method ?? 'fifo').trim().toLowerCase()
  const normalizedMethod = normalizeCostBasisMethod(rawMethod, '')
  if (!normalizedMethod && rawMethod) {
    addWarning(warnings, t('costBasis.warning.unknownMethod', { method: rawMethod }))
  }
  const methodName = normalizedMethod || 'fifo'

  const coverage = {
    matchedEvents: 0,
    unmatchedEvents: 0,
    disposalEvents: 0,
    unmatchedSells: [],
    unpricedEvents: [],
    unknownOps: Array.isArray(unknownOps) ? unknownOps : [],
    invalidEvents: 0
  }
  const unpricedKeys = new Set()

  function noteUnpriced (event, reason) {
    const key = event.id + '|' + reason
    if (unpricedKeys.has(key)) return
    unpricedKeys.add(key)
    coverage.unpricedEvents.push({
      eventId: event.id,
      timestamp: event.timestamp,
      type: event.type,
      asset: event.asset,
      reason
    })
    addWarning(warnings, t('costBasis.warning.missingPrice', {
      type: event.type,
      asset: event.asset,
      id: event.id,
      reason
    }))
  }

  // Normalize and sort events deterministically. Invalid or duplicate entries
  // stay visible through warnings instead of corrupting the ledger.
  const normalized = []
  const list = Array.isArray(events) ? events : []
  for (let index = 0; index < list.length; index++) {
    const { event, errors } = validateCostBasisEvent(list[index], {
      source: list[index]?.source || 'manual'
    })
    if (!event) {
      coverage.invalidEvents += 1
      addWarning(warnings, t('costBasis.warning.skippedInvalidEvent', {
        number: index + 1,
        errors: errors.map(item => item.field + ' ' + item.message).join(' ')
      }))
      continue
    }
    normalized.push({ event, index })
  }
  normalized.sort((a, b) => {
    if (a.event.timestamp !== b.event.timestamp) return a.event.timestamp - b.event.timestamp
    if (a.index !== b.index) return a.index - b.index
    return String(a.event.id).localeCompare(String(b.event.id))
  })

  const seenIds = new Set()
  const uniqueEvents = []
  for (const item of normalized) {
    if (seenIds.has(item.event.id)) {
      addWarning(warnings, t('costBasis.warning.duplicateEventId', { id: item.event.id }))
      continue
    }
    seenIds.add(item.event.id)
    uniqueEvents.push(item.event)
  }

  const summaryByAsset = {}
  function assetSummary (asset) {
    if (!summaryByAsset[asset]) summaryByAsset[asset] = makeAssetSummary(asset)
    return summaryByAsset[asset]
  }

  const lotsByAsset = new Map()
  const pools = new Map()
  let lotSequence = 0
  const disposals = []
  let incomeUsd = 0
  let feesUsd = 0

  function recordFee (event, detail) {
    if (detail !== null && detail !== undefined) {
      feesUsd = cleanNumber(feesUsd + detail)
      assetSummary(event.asset).feesUsd = cleanNumber(assetSummary(event.asset).feesUsd + detail)
    }
  }

  function addLot (event, unitCost, costBasisUsd) {
    lotSequence += 1
    const lot = {
      id: event.id + ':lot' + lotSequence,
      eventId: event.id,
      asset: event.asset,
      acquiredAt: event.timestamp,
      timestamp: event.timestamp,
      originalQuantity: event.quantity,
      quantity: event.quantity,
      remainingQuantity: event.quantity,
      unitCost,
      priceUsd: event.priceUsd,
      costBasisUsd,
      feeUsd: event.feeUsd,
      source: event.source,
      sequence: lotSequence
    }
    if (methodName === 'average') {
      const pool = pools.get(event.asset) || {
        asset: event.asset,
        quantity: 0,
        totalCost: 0,
        unknownQuantity: 0,
        acquiredMsSum: 0,
        firstAcquiredAt: event.timestamp,
        sequence: lotSequence
      }
      pool.quantity += event.quantity
      if (unitCost === null) pool.unknownQuantity += event.quantity
      else pool.totalCost += costBasisUsd
      pool.acquiredMsSum += event.quantity * event.timestamp
      if (event.timestamp < pool.firstAcquiredAt) pool.firstAcquiredAt = event.timestamp
      pools.set(event.asset, pool)
      return null
    }
    if (!lotsByAsset.has(event.asset)) lotsByAsset.set(event.asset, [])
    lotsByAsset.get(event.asset).push(lot)
    return lot
  }

  function orderedLots (asset) {
    const lots = (lotsByAsset.get(asset) || []).filter(lot => lot.remainingQuantity > EPSILON)
    const fifo = (a, b) => a.acquiredAt - b.acquiredAt || a.sequence - b.sequence
    if (methodName === 'fifo') return lots.sort(fifo)
    if (methodName === 'lifo') return lots.sort((a, b) => b.acquiredAt - a.acquiredAt || b.sequence - a.sequence)
    return lots.sort((a, b) => {
      const aCost = a.unitCost
      const bCost = b.unitCost
      if (aCost === null && bCost === null) return fifo(a, b)
      if (aCost === null) return 1
      if (bCost === null) return -1
      if (bCost !== aCost) return bCost - aCost
      return fifo(a, b)
    })
  }

  function consumeLots (event) {
    const quantity = event.quantity
    const matchedLots = []
    let matchedQuantity = 0
    let matchedCost = 0
    let costKnown = true
    let weightedDays = 0
    let weightedQuantity = 0

    if (quantity <= EPSILON) {
      return { matchedLots, matchedQuantity: 0, matchedCost: 0, costKnown: true, weightedDays: 0, weightedQuantity: 0 }
    }

    if (methodName === 'average') {
      const pool = pools.get(event.asset)
      if (!pool || pool.quantity <= EPSILON) {
        return { matchedLots, matchedQuantity: 0, matchedCost: 0, costKnown: true, weightedDays: 0, weightedQuantity: 0 }
      }
      const matched = Math.min(quantity, pool.quantity)
      const known = pool.unknownQuantity <= EPSILON
      const avgUnitCost = known && pool.quantity > 0 ? pool.totalCost / pool.quantity : null
      const costBasisUsd = avgUnitCost === null ? null : matched * avgUnitCost
      const avgAcquiredAt = pool.quantity > 0 ? pool.acquiredMsSum / pool.quantity : event.timestamp
      const holdingDays = Math.max(0, Math.floor((event.timestamp - avgAcquiredAt) / DAY_MS))
      matchedLots.push({
        lotId: 'pool:' + event.asset,
        eventId: null,
        acquiredAt: Math.round(avgAcquiredAt),
        quantity: matched,
        unitCost: avgUnitCost,
        costBasisUsd,
        holdingDays,
        pooled: true
      })
      const ratio = pool.quantity > 0 ? matched / pool.quantity : 1
      pool.totalCost -= pool.totalCost * ratio
      pool.unknownQuantity -= pool.unknownQuantity * ratio
      pool.acquiredMsSum -= pool.acquiredMsSum * ratio
      pool.quantity -= matched
      if (pool.quantity <= EPSILON) {
        pool.quantity = 0
        pool.totalCost = 0
        pool.unknownQuantity = 0
        pool.acquiredMsSum = 0
      }
      return {
        matchedLots,
        matchedQuantity: matched,
        matchedCost: costBasisUsd === null ? 0 : costBasisUsd,
        costKnown: known,
        weightedDays: holdingDays,
        weightedQuantity: matched
      }
    }

    let remaining = quantity
    const candidates = orderedLots(event.asset)
    for (const lot of candidates) {
      if (remaining <= EPSILON) break
      const take = Math.min(lot.remainingQuantity, remaining)
      if (take <= EPSILON) continue
      const lotCost = lot.unitCost === null ? null : take * lot.unitCost
      if (lotCost === null) costKnown = false
      else matchedCost += lotCost
      const holdingDays = Math.max(0, Math.floor((event.timestamp - lot.acquiredAt) / DAY_MS))
      matchedLots.push({
        lotId: lot.id,
        eventId: lot.eventId,
        acquiredAt: lot.acquiredAt,
        quantity: take,
        unitCost: lot.unitCost,
        costBasisUsd: lotCost,
        holdingDays
      })
      weightedDays += holdingDays * take
      weightedQuantity += take
      lot.remainingQuantity = cleanQuantity(lot.remainingQuantity - take)
      if (lot.remainingQuantity <= EPSILON) lot.remainingQuantity = 0
      remaining = cleanQuantity(remaining - take)
      if (remaining <= EPSILON) remaining = 0
      matchedQuantity += take
    }
    return { matchedLots, matchedQuantity, matchedCost, costKnown, weightedDays, weightedQuantity }
  }

  for (const event of uniqueEvents) {
    const summary = assetSummary(event.asset)
    const fee = event.feeUsd > 0 ? event.feeUsd : 0

    if (event.type === 'fee') {
      let feeValue = fee
      if (!(feeValue > 0)) {
        if (event.priceUsd !== null) {
          feeValue = event.quantity * event.priceUsd
        } else {
          noteUnpriced(event, t('costBasis.reason.feeAmountUnknown'))
          summary.missingPriceCount += 1
          feeValue = 0
        }
      }
      if (feeValue > 0) recordFee(event, feeValue)
      else if (event.priceUsd !== null) addWarning(warnings, t('costBasis.warning.feeZeroAmount', { id: event.id }))
      continue
    }

    if (fee > 0) recordFee(event, fee)

    if (event.type === 'opening' || event.type === 'buy' || event.type === 'income' || event.type === 'transfer_in') {
      summary.acquiredQuantity = cleanNumber(summary.acquiredQuantity + event.quantity)
      if (event.type === 'income') {
        summary.incomeCount += 1
        if (event.priceUsd === null) {
          noteUnpriced(event, t('costBasis.reason.incomeValueUnknown'))
          summary.missingPriceCount += 1
        } else {
          const grossIncome = event.quantity * event.priceUsd
          incomeUsd = cleanNumber(incomeUsd + grossIncome)
          summary.incomeUsd = cleanNumber(summary.incomeUsd + grossIncome)
        }
      } else if (event.priceUsd === null) {
        noteUnpriced(event, t('costBasis.reason.lotCostBasisUnknown'))
        summary.missingPriceCount += 1
      }
      const { unitCost, costBasisUsd } = lotUnitCost(event.quantity, event.priceUsd, fee)
      if (event.quantity > 0) addLot(event, unitCost, costBasisUsd)
      continue
    }

    if (event.type === 'sell' || event.type === 'convert' || event.type === 'transfer_out') {
      const taxable = event.type !== 'transfer_out'
      const grossProceeds = taxable
        ? (event.proceedsUsd !== null
            ? event.proceedsUsd
            : (event.priceUsd !== null ? event.quantity * event.priceUsd : null))
        : 0
      let netProceeds = null
      if (taxable) {
        if (grossProceeds === null) {
          noteUnpriced(event, t('costBasis.reason.saleProceedsUnknown'))
          summary.missingPriceCount += 1
        } else {
          netProceeds = grossProceeds - fee
          if (fee > grossProceeds) {
            addWarning(warnings, t('costBasis.warning.feeExceedsProceeds', {
              type: event.type,
              asset: event.asset,
              id: event.id
            }))
          }
        }
      } else {
        netProceeds = 0
      }

      const consumed = consumeLots(event)
      const matchedQuantity = cleanQuantity(consumed.matchedQuantity)
      const unmatchedQuantity = cleanQuantity(Math.max(0, event.quantity - matchedQuantity))
      const costBasisUsd = matchedQuantity > 0 && consumed.costKnown ? cleanNumber(consumed.matchedCost) : (matchedQuantity > 0 ? null : 0)
      const weightedHoldingDays = consumed.weightedQuantity > 0
        ? consumed.weightedDays / consumed.weightedQuantity
        : null
      const holdingDays = weightedHoldingDays === null ? null : Math.round(weightedHoldingDays)

      const proceedsUsd = netProceeds === null
        ? null
        : (event.quantity > 0 ? netProceeds * (matchedQuantity / event.quantity) : 0)
      let realizedGainUsd = null
      if (!taxable) realizedGainUsd = 0
      else if (proceedsUsd !== null && costBasisUsd !== null) {
        realizedGainUsd = cleanNumber(proceedsUsd - costBasisUsd)
      }

      const disposal = {
        eventId: event.id,
        timestamp: event.timestamp,
        type: event.type,
        asset: event.asset,
        quantity: event.quantity,
        matchedQuantity,
        unmatchedQuantity,
        proceedsUsd: proceedsUsd === null ? null : cleanNumber(proceedsUsd),
        costBasisUsd: costBasisUsd === null ? null : cleanNumber(costBasisUsd),
        realizedGainUsd: realizedGainUsd === null ? null : cleanNumber(realizedGainUsd),
        holdingDays,
        matchedLots: consumed.matchedLots,
        taxable,
        feeUsd: fee,
        source: event.source
      }
      disposals.push(disposal)
      coverage.disposalEvents += 1
      summary.disposalCount += 1

      if (matchedQuantity > 0) {
        summary.disposedQuantity = cleanNumber(summary.disposedQuantity + matchedQuantity)
        if (event.type === 'sell') summary.soldQuantity = cleanNumber(summary.soldQuantity + matchedQuantity)
        else if (event.type === 'convert') summary.convertedQuantity = cleanNumber(summary.convertedQuantity + matchedQuantity)
        else if (event.type === 'transfer_out') summary.transferredOutQuantity = cleanNumber(summary.transferredOutQuantity + matchedQuantity)
        if (proceedsUsd !== null) summary.proceedsUsd = cleanNumber(summary.proceedsUsd + proceedsUsd)
        if (costBasisUsd !== null) summary.costBasisUsd = cleanNumber(summary.costBasisUsd + costBasisUsd)
        if (realizedGainUsd !== null) summary.realizedGainUsd = cleanNumber(summary.realizedGainUsd + realizedGainUsd)
      }

      if (matchedQuantity > 0 && !consumed.costKnown) {
        noteUnpriced(event, t('costBasis.reason.matchedLotCostBasisUnknown'))
        summary.missingPriceCount += 1
      }

      if (unmatchedQuantity > EPSILON) {
        coverage.unmatchedEvents += 1
        coverage.unmatchedSells.push({
          eventId: event.id,
          timestamp: event.timestamp,
          type: event.type,
          asset: event.asset,
          quantity: unmatchedQuantity,
          requestedQuantity: event.quantity
        })
        summary.unmatchedQuantity = cleanNumber(summary.unmatchedQuantity + unmatchedQuantity)
        addWarning(warnings, t('costBasis.warning.unmatchedQuantity', {
          type: event.type,
          quantity: unmatchedQuantity,
          asset: event.asset,
          id: event.id
        }))
      } else {
        coverage.matchedEvents += 1
      }
      continue
    }
  }

  // Aggregate remaining lots and pools into the returned lots and asset rows.
  const resultingLots = []
  const allAssets = new Set([
    ...Object.keys(summaryByAsset),
    ...lotsByAsset.keys(),
    ...pools.keys()
  ])

  for (const asset of allAssets) {
    const summary = assetSummary(asset)
    let remainingQuantity = 0
    let remainingCost = 0
    let remainingCostKnown = true

    if (methodName === 'average') {
      const pool = pools.get(asset)
      if (pool && pool.quantity > EPSILON) {
        remainingQuantity = pool.quantity
        const known = pool.unknownQuantity <= EPSILON
        if (!known) remainingCostKnown = false
        else remainingCost = pool.totalCost
        const avgAcquiredAt = pool.quantity > 0 ? pool.acquiredMsSum / pool.quantity : pool.firstAcquiredAt
        const avgUnitCost = known && pool.quantity > 0 ? pool.totalCost / pool.quantity : null
        resultingLots.push({
          id: 'pool:' + asset,
          eventId: null,
          asset,
          acquiredAt: Math.round(avgAcquiredAt),
          timestamp: Math.round(avgAcquiredAt),
          originalQuantity: remainingQuantity,
          quantity: remainingQuantity,
          remainingQuantity,
          unitCost: avgUnitCost,
          priceUsd: avgUnitCost,
          costBasisUsd: known ? pool.totalCost : null,
          feeUsd: 0,
          source: 'average',
          pooled: true
        })
      }
    } else {
      const openLots = (lotsByAsset.get(asset) || [])
        .filter(lot => lot.remainingQuantity > EPSILON)
        .sort((a, b) => a.acquiredAt - b.acquiredAt || a.sequence - b.sequence)
      for (const lot of openLots) {
        remainingQuantity += lot.remainingQuantity
        if (lot.unitCost === null) {
          remainingCostKnown = false
        } else {
          remainingCost += lot.remainingQuantity * lot.unitCost
        }
        resultingLots.push({
          id: lot.id,
          eventId: lot.eventId,
          asset: lot.asset,
          acquiredAt: lot.acquiredAt,
          timestamp: lot.acquiredAt,
          originalQuantity: lot.originalQuantity,
          quantity: lot.remainingQuantity,
          remainingQuantity: lot.remainingQuantity,
          unitCost: lot.unitCost,
          priceUsd: lot.priceUsd,
          costBasisUsd: lot.unitCost === null ? null : lot.remainingQuantity * lot.unitCost,
          feeUsd: lot.feeUsd,
          source: lot.source,
          sequence: lot.sequence
        })
      }
    }

    summary.remainingQuantity = cleanQuantity(remainingQuantity)
    summary.remainingCostBasisUsd = remainingCostKnown ? cleanNumber(remainingCost) : null
  }

  // Recompute remaining totals for assets that only appeared in summary rows.
  const totals = {
    eventCount: uniqueEvents.length,
    disposalCount: disposals.length,
    incomeCount: 0,
    proceedsUsd: 0,
    costBasisUsd: 0,
    realizedGainUsd: 0,
    incomeUsd: cleanNumber(incomeUsd),
    feesUsd: cleanNumber(feesUsd),
    remainingCostBasisUsd: 0,
    remainingCostKnown: true,
    unmatchedQuantity: 0,
    unmatchedEvents: coverage.unmatchedEvents,
    unpricedEvents: coverage.unpricedEvents.length,
    complete: false
  }
  for (const summary of Object.values(summaryByAsset)) {
    totals.incomeCount += summary.incomeCount
    totals.proceedsUsd = cleanNumber(totals.proceedsUsd + summary.proceedsUsd)
    totals.costBasisUsd = cleanNumber(totals.costBasisUsd + summary.costBasisUsd)
    totals.realizedGainUsd = cleanNumber(totals.realizedGainUsd + summary.realizedGainUsd)
    totals.unmatchedQuantity = cleanNumber(totals.unmatchedQuantity + summary.unmatchedQuantity)
    if (summary.remainingCostBasisUsd === null) totals.remainingCostKnown = false
    else totals.remainingCostBasisUsd = cleanNumber(totals.remainingCostBasisUsd + summary.remainingCostBasisUsd)
  }
  if (!totals.remainingCostKnown) totals.remainingCostBasisUsd = null
  totals.complete = coverage.unmatchedSells.length === 0 && coverage.unpricedEvents.length === 0 &&
    coverage.unknownOps.length === 0 && coverage.invalidEvents === 0

  resultingLots.sort((a, b) => String(a.asset).localeCompare(String(b.asset)) ||
    a.acquiredAt - b.acquiredAt || String(a.id).localeCompare(String(b.id)))

  return {
    method: methodName,
    lots: resultingLots,
    disposals,
    incomeUsd: cleanNumber(incomeUsd),
    feesUsd: cleanNumber(feesUsd),
    summaryByAsset,
    totals,
    coverage,
    warnings
  }
}

function formatNumber (value, digits = 8) {
  if (value === null || value === undefined || value === '') return ''
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return ''
  const rounded = Number(number.toFixed(digits))
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

function isoString (timestamp) {
  if (timestamp === null || timestamp === undefined) return ''
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp)
  return Number.isFinite(date.getTime()) ? date.toISOString() : ''
}

function escapeCsv (value) {
  return csvCell(value, { quote: false })
}

function csvRow (values) {
  return values.map(escapeCsv).join(',')
}

/** Parse delimited CSV records, respecting quoted fields and embedded newlines. */
function parseCsvRecords (text) {
  const records = []
  let cells = []
  let cell = ''
  let quoted = false
  let line = 1
  let recordLine = 1
  let i = 0
  const input = String(text).replace(/^\uFEFF/, '')
  while (i < input.length) {
    const char = input[i]
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        quoted = false
        i += 1
        continue
      }
      if (char === '\n') line += 1
      cell += char
      i += 1
      continue
    }
    if (char === '"' && cell === '') {
      quoted = true
      i += 1
      continue
    }
    if (char === ',') {
      cells.push(cell)
      cell = ''
      i += 1
      continue
    }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && input[i + 1] === '\n') i += 2
      else i += 1
      cells.push(cell)
      records.push({ cells, line: recordLine })
      cells = []
      cell = ''
      line += 1
      recordLine = line
      continue
    }
    cell += char
    i += 1
  }
  if (quoted) {
    return { records, error: t('costBasis.error.unterminatedQuote', { line: recordLine }) }
  }
  if (cell !== '' || cells.length > 0) {
    cells.push(cell)
    records.push({ cells, line: recordLine })
  }
  return { records, error: '' }
}

function isBlankRecord (record) {
  return record.cells.every(cell => !String(cell).trim())
}

/**
 * Parse the documented event CSV into normalized events.
 *
 * Header: timestamp,type,asset,quantity,price_usd,fee_usd,counterparty,tx_id,note
 * Returns `{ events, errors }`; invalid rows are reported and skipped.
 */
export function parseCostBasisCsv (text) {
  const errors = []
  const events = []
  const rawText = typeof text === 'string' ? text : String(text ?? '')
  if (rawText.length > MAX_COST_BASIS_CSV_CHARS) {
    return {
      events: [],
      errors: [{ row: 0, line: 1, field: 'csv', message: t('costBasis.error.csvTooLarge') }]
    }
  }
  const parsed = parseCsvRecords(rawText)
  if (parsed.error) {
    errors.push({ row: 0, line: 1, field: 'csv', message: parsed.error })
    return { events, errors }
  }
  const nonBlank = parsed.records.filter(record => !isBlankRecord(record))
  if (!nonBlank.length) {
    errors.push({
      row: 0,
      line: 1,
      field: 'header',
      message: t('costBasis.error.csvEmpty', { header: COST_BASIS_CSV_HEADER })
    })
    return { events, errors }
  }

  const headerRecord = nonBlank[0]
  const headerCells = headerRecord.cells.map(cell => String(cell).trim().toLowerCase())
  while (headerCells.length && headerCells[headerCells.length - 1] === '') headerCells.pop()
  const headerIndex = new Map()
  const duplicateHeader = []
  headerCells.forEach((cell, index) => {
    if (!cell) return
    if (headerIndex.has(cell)) duplicateHeader.push(cell)
    else headerIndex.set(cell, index)
  })
  const missingColumns = COST_BASIS_CSV_COLUMNS.filter(column => !headerIndex.has(column))
  const extraColumns = headerCells.filter(cell => cell && !COST_BASIS_CSV_COLUMNS.includes(cell))
  if (duplicateHeader.length) {
    errors.push({
      row: 0,
      line: headerRecord.line,
      field: 'header',
      message: t('costBasis.error.csvDuplicateColumns', { columns: [...new Set(duplicateHeader)].join(', ') })
    })
  }
  if (missingColumns.length) {
    errors.push({
      row: 0,
      line: headerRecord.line,
      field: 'header',
      message: t('costBasis.error.csvMissingColumns', {
        columns: missingColumns.join(', '),
        header: COST_BASIS_CSV_HEADER
      })
    })
  }
  if (extraColumns.length) {
    errors.push({
      row: 0,
      line: headerRecord.line,
      field: 'header',
      message: t('costBasis.error.csvUnexpectedColumns', {
        columns: extraColumns.join(', '),
        header: COST_BASIS_CSV_HEADER
      })
    })
  }
  if (errors.length) return { events, errors }

  const dataRecords = nonBlank.slice(1)
  if (dataRecords.length > MAX_COST_BASIS_IMPORT_ROWS) {
    errors.push({
      row: 0,
      line: dataRecords[MAX_COST_BASIS_IMPORT_ROWS].line,
      field: 'csv',
      message: t('costBasis.error.csvRowsExceeded', { max: MAX_COST_BASIS_IMPORT_ROWS })
    })
  }

  const rowLimit = Math.min(dataRecords.length, MAX_COST_BASIS_IMPORT_ROWS)
  for (let index = 0; index < rowLimit; index++) {
    const record = dataRecords[index]
    const rowNumber = index + 1
    if (record.cells.length !== COST_BASIS_CSV_COLUMNS.length) {
      errors.push({
        row: rowNumber,
        line: record.line,
        field: 'columns',
        message: t('costBasis.error.csvColumnCount', {
          expected: COST_BASIS_CSV_COLUMNS.length,
          actual: record.cells.length
        })
      })
      continue
    }
    const valueFor = column => {
      const cell = record.cells[headerIndex.get(column)]
      return cell === undefined ? '' : String(cell).trim()
    }
    const timestampText = valueFor('timestamp')
    const typeText = valueFor('type')
    const assetText = valueFor('asset')
    const quantityText = valueFor('quantity')
    const priceText = valueFor('price_usd')
    const feeText = valueFor('fee_usd')
    const txId = valueFor('tx_id')
    const note = valueFor('note')
    const derivedId = 'csv-' + rowNumber + '-' + (txId || (timestampText + '-' + typeText + '-' + assetText + '-' + quantityText))
      .replace(/[^A-Za-z0-9._:@=-]+/g, '-')
      .slice(0, 60)
    const rawEvent = {
      id: derivedId,
      timestamp: timestampText,
      type: typeText,
      asset: assetText,
      quantity: quantityText,
      priceUsd: priceText,
      feeUsd: feeText,
      counterparty: valueFor('counterparty'),
      txId,
      memo: note,
      source: 'csv'
    }
    const { event, errors: rowErrors } = validateCostBasisEvent(rawEvent, { source: 'csv' })
    if (rowErrors.length) {
      errors.push({
        row: rowNumber,
        line: record.line,
        field: rowErrors[0].field,
        fields: rowErrors.map(item => item.field),
        message: rowErrors.map(item => item.field + ' ' + item.message).join(' ')
      })
      continue
    }
    events.push(event)
  }

  return { events, errors }
}

/** Serialize normalized events back to the documented event CSV header. */
export function eventsToCostBasisCsv (events = []) {
  const lines = [COST_BASIS_CSV_COLUMNS.join(',')]
  for (const raw of Array.isArray(events) ? events : []) {
    const event = normalizeCostBasisEvent(raw, { source: raw?.source || 'manual' })
    if (!event) continue
    lines.push(csvRow([
      isoString(event.timestamp),
      event.type,
      event.asset,
      formatNumber(event.quantity),
      event.priceUsd === null ? '' : formatNumber(event.priceUsd),
      formatNumber(event.feeUsd),
      event.counterparty,
      event.txId,
      event.memo
    ]))
  }
  return lines.join('\n')
}

function matchedLotsText (matchedLots) {
  return matchedLots.map(lot => {
    const unit = lot.unitCost === null ? '?' : formatNumber(lot.unitCost)
    const cost = lot.costBasisUsd === null ? '?' : formatNumber(lot.costBasisUsd)
    return lot.lotId + ':' + formatNumber(lot.quantity) + '@' + unit + '=' + cost
  }).join('; ')
}

/**
 * Format a computed ledger result as a tax CSV with disposal rows and a
 * summary section. Numbers are left blank when unknown; nothing is invented.
 */
export function resultToTaxCsv (result) {
  if (!result || typeof result !== 'object') return ''
  const lines = [COST_BASIS_TAX_COLUMNS.join(',')]
  const disposals = Array.isArray(result.disposals) ? result.disposals : []
  for (const disposal of disposals) {
    const unmatchedQuantity = Number(disposal.unmatchedQuantity) || 0
    lines.push(csvRow([
      disposal.eventId,
      isoString(disposal.timestamp),
      disposal.type,
      disposal.asset,
      formatNumber(disposal.quantity),
      formatNumber(disposal.matchedQuantity),
      formatNumber(unmatchedQuantity),
      formatNumber(disposal.proceedsUsd),
      formatNumber(disposal.costBasisUsd),
      formatNumber(disposal.realizedGainUsd),
      disposal.holdingDays === null || disposal.holdingDays === undefined ? '' : String(disposal.holdingDays),
      disposal.taxable === false ? 'false' : 'true',
      formatNumber(disposal.feeUsd),
      matchedLotsText(Array.isArray(disposal.matchedLots) ? disposal.matchedLots : []),
      unmatchedQuantity > EPSILON ? 'true' : 'false'
    ]))
  }

  lines.push('')
  lines.push(COST_BASIS_TAX_SUMMARY_COLUMNS.join(','))
  const totals = result.totals || {}
  const coverage = result.coverage || {}
  const summaryRows = [
    ['method', '', result.method || ''],
    ['realized_gain_usd', '', formatNumber(totals.realizedGainUsd)],
    ['proceeds_usd', '', formatNumber(totals.proceedsUsd)],
    ['cost_basis_usd', '', formatNumber(totals.costBasisUsd)],
    ['income_usd', '', formatNumber(totals.incomeUsd ?? result.incomeUsd)],
    ['fees_usd', '', formatNumber(totals.feesUsd ?? result.feesUsd)],
    ['remaining_cost_basis_usd', '', formatNumber(totals.remainingCostBasisUsd)],
    ['disposal_count', '', String(totals.disposalCount ?? disposals.length)],
    ['income_count', '', String(totals.incomeCount ?? 0)],
    ['unmatched_events', '', String(coverage.unmatchedEvents ?? 0)],
    ['unpriced_events', '', String(Array.isArray(coverage.unpricedEvents) ? coverage.unpricedEvents.length : 0)],
    ['complete', '', totals.complete === true ? 'true' : 'false']
  ]
  const summaryByAsset = result.summaryByAsset || {}
  for (const asset of Object.keys(summaryByAsset).sort()) {
    const row = summaryByAsset[asset] || {}
    summaryRows.push(
      ['asset_acquired_quantity', asset, formatNumber(row.acquiredQuantity)],
      ['asset_disposed_quantity', asset, formatNumber(row.disposedQuantity)],
      ['asset_remaining_quantity', asset, formatNumber(row.remainingQuantity)],
      ['asset_proceeds_usd', asset, formatNumber(row.proceedsUsd)],
      ['asset_cost_basis_usd', asset, formatNumber(row.costBasisUsd)],
      ['asset_realized_gain_usd', asset, formatNumber(row.realizedGainUsd)],
      ['asset_income_usd', asset, formatNumber(row.incomeUsd)],
      ['asset_fees_usd', asset, formatNumber(row.feesUsd)],
      ['asset_remaining_cost_basis_usd', asset, formatNumber(row.remainingCostBasisUsd)],
      ['asset_unmatched_quantity', asset, formatNumber(row.unmatchedQuantity)]
    )
  }
  for (const row of summaryRows) lines.push(csvRow(row))
  return lines.join('\n')
}

/** Compute a ledger result from events and return it as a tax CSV. */
export function toTaxCsv ({ events = [], method = 'fifo', unknownOps = [] } = {}) {
  return resultToTaxCsv(computeCostBasis({ events, method, unknownOps }))
}

export function taxCsvName (account, date = new Date()) {
  const day = date instanceof Date && Number.isFinite(date.getTime())
    ? date.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10)
  const name = normalizeAccountName(account) || 'local'
  return 'hive-cost-basis-' + name + '-' + day + '.csv'
}

function lookupProvidedPrice (prices, event) {
  if (!prices) return null
  let raw
  try {
    if (typeof prices === 'function') raw = prices(event)
    else if (prices instanceof Map) raw = prices.get(event.asset)
    else if (typeof prices === 'object') {
      raw = prices[event.asset]
      if (raw === undefined && prices.prices && typeof prices.prices === 'object') raw = prices.prices[event.asset]
    }
  } catch {
    return null
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    raw = raw.priceUsd !== undefined ? raw.priceUsd : raw.price
  }
  const number = typeof raw === 'number'
    ? raw
    : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN)
  return Number.isFinite(number) && number >= 0 && number <= MAX_USD ? number : null
}

/**
 * Attach prices to events that have no `priceUsd`, using only supplied prices.
 * Any missing/unusable lookup leaves `priceUsd` as null; no fallback market
 * price, zero, or last-known value is fabricated.
 */
export function attachMissingPrices (events = [], prices = null) {
  const result = []
  const list = Array.isArray(events) ? events : []
  for (const raw of list) {
    const event = normalizeCostBasisEvent(raw, { source: raw?.source || 'manual' })
    if (!event) continue
    if (event.priceUsd === null) {
      const supplied = lookupProvidedPrice(prices, event)
      if (supplied !== null) {
        event.priceUsd = supplied
        if (event.source === 'hive-history' && typeof event.memo === 'string') {
          event.memo = event.memo.replace(
            t('costBasis.memo.usdPriceNotSupplied'),
            t('costBasis.memo.historicalPriceAttached')
          )
        }
      }
    }
    result.push(event)
  }
  return result
}

function parseHiveAmount (value) {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s+([A-Za-z0-9._:]+)$/.exec(text)
  if (!match) return null
  const quantity = Number(match[1].replace(/,/g, ''))
  const asset = normalizeCostBasisAsset(match[2])
  if (!asset || !Number.isFinite(quantity) || quantity < 0 || quantity > MAX_QUANTITY) return null
  return { quantity, asset }
}

function historyRowParts (row, index) {
  let rowIndex = index
  let tx = row
  if (Array.isArray(row) && row.length >= 2 && row[1] && typeof row[1] === 'object') {
    const parsedIndex = Number(row[0])
    rowIndex = Number.isFinite(parsedIndex) ? parsedIndex : index
    tx = row[1]
  }
  if (!tx || typeof tx !== 'object') return null
  const rawOp = tx.op !== undefined ? tx.op : tx.operation
  if (Array.isArray(rawOp)) {
    return {
      index: rowIndex,
      tx,
      type: String(rawOp[0] || ''),
      data: rawOp[1] && typeof rawOp[1] === 'object' ? rawOp[1] : {}
    }
  }
  if (rawOp && typeof rawOp === 'object' && typeof rawOp.type === 'string') {
    return {
      index: rowIndex,
      tx,
      type: rawOp.type,
      data: rawOp.value && typeof rawOp.value === 'object' ? rawOp.value : {}
    }
  }
  return null
}

/** Finance-related Hive operation ids fetched by the ledger history scan. */
export const HIVE_HISTORY_OPERATIONS = Object.freeze([
  2, // transfer
  3, // transfer_to_vesting
  4, // withdraw_vesting
  5, // limit_order_create
  6, // limit_order_cancel
  8, // convert
  21, // limit_order_create2
  32, // transfer_to_savings
  33, // transfer_from_savings
  34, // cancel_transfer_from_savings
  39, // claim_reward_balance
  40, // delegate_vesting_shares
  48, // collateralized_convert
  49, // recurrent_transfer
  50, // fill_convert_request
  51, // author_reward
  52, // curation_reward
  54, // liquidity_reward
  55, // interest
  56, // fill_vesting_withdraw
  57, // fill_order
  59, // fill_transfer_from_savings
  62, // return_vesting_delegation
  63, // comment_benefactor_reward
  64, // producer_reward
  81, // fill_collateralized_convert_request
  83, // fill_recurrent_transfer
  84, // failed_recurrent_transfer
  85 // limit_order_cancelled
])

function parseVestsField (value) {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  const match = /^([+-]?(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+))\s+VESTS$/i.exec(text)
  if (!match) return null
  const quantity = Number(match[1].replace(/,/g, ''))
  return Number.isFinite(quantity) && quantity >= 0 ? quantity : null
}

function vestsToHpFromProps (vests, globalProps) {
  if (!globalProps || typeof globalProps !== 'object' || globalProps.empty) return null
  const shares = parseVestsField(globalProps.total_vesting_shares)
  const fund = parseHiveAmount(globalProps.total_vesting_fund_hive)
  if (!shares || !fund || fund.asset !== 'HIVE' || !(fund.quantity > 0)) return null
  const hp = (vests / shares) * fund.quantity
  return Number.isFinite(hp) && hp > 0 ? hp : null
}

/**
 * Conservatively map public Hive account-history rows into ledger events.
 *
 * Supported operations: transfer / fill_recurrent_transfer (to/from account),
 * author/curation/benefactor/producer/liquidity/savings-interest rewards (as
 * income; VESTS converted to HP when global properties are supplied, aggregated
 * per UTC day to keep witness histories within the event cap), convert and
 * collateralized_convert requests (or their fill ops when present), and
 * fill_order (as an outgoing sell leg and incoming buy leg). claim_reward_balance
 * is skipped because it moves rewards already recorded when earned. No USD
 * prices are invented: every generated event has priceUsd null and
 * proceedsUsd null. Unsupported operation types are returned in `unmapped` for
 * manual review.
 */
export function normalizeHiveHistoryOps (ops = [], account = '', options = {}) {
  const warnings = []
  const events = []
  const unmapped = []
  const owner = normalizeAccountName(account)
  const rows = Array.isArray(ops) ? ops : []
  const globalProps = options && typeof options === 'object' ? options.globalProps : null
  const producerTotals = options && Array.isArray(options.producerRewardTotals)
    ? options.producerRewardTotals
    : null
  if (!owner) {
    addWarning(warnings, t('costBasis.warning.accountRequired'))
    for (let index = 0; index < rows.length; index++) {
      const parts = historyRowParts(rows[index], index)
      unmapped.push({
        index: parts?.index ?? index,
        type: parts?.type || 'unknown',
        timestamp: parts?.tx?.timestamp || '',
        txId: parts?.tx?.trx_id || '',
        reason: t('costBasis.reason.accountMissing')
      })
    }
    return { events, unmapped, warnings }
  }

  const partsList = rows.map((row, index) => historyRowParts(row, index))
  const fillRequests = new Set()
  for (const parts of partsList) {
    if (!parts) continue
    if (parts.type === 'fill_convert_request' || parts.type === 'fill_collateralized_convert_request') {
      const fillOwner = normalizeAccountName(parts.data.owner)
      if (parts.data.requestid !== undefined && parts.data.requestid !== null) {
        fillRequests.add((fillOwner || owner) + ':' + String(parts.data.requestid))
      }
    }
  }

  const seenIds = new Set()
  function pushEvent ({ baseId, leg, timestamp, type, asset, quantity, counterparty = '', memo = '', txId = '' }) {
    if (!type || !asset || !(quantity > 0)) return null
    const id = (baseId + '-' + leg + '-' + type + '-' + asset).replace(/[^A-Za-z0-9._:@=-]+/g, '-').slice(0, MAX_EVENT_ID_LENGTH)
    if (seenIds.has(id)) {
      addWarning(warnings, t('costBasis.warning.duplicateHiveEvent', { id }))
      return null
    }
    seenIds.add(id)
    const event = normalizeCostBasisEvent({
      id,
      timestamp,
      type,
      asset,
      quantity,
      priceUsd: null,
      proceedsUsd: null,
      feeUsd: 0,
      counterparty,
      memo: cleanText(memo, MAX_MEMO_LENGTH),
      txId,
      source: 'hive-history'
    }, { source: 'hive-history' })
    if (!event) {
      addWarning(warnings, t('costBasis.warning.normalizeHiveEventFailed', { type, asset, txId }))
      return null
    }
    events.push(event)
    return event
  }

  let skippedClaims = 0
  const skippedRequests = new Map()
  let skippedSelfSavings = 0
  const rewardBuckets = new Map()

  function recordSkippedRequest (type) {
    skippedRequests.set(type, (skippedRequests.get(type) || 0) + 1)
  }

  function addDailyReward ({ timestamp, category, asset, quantity, label, count = 1 }) {
    if (!(quantity > 0)) return
    const day = new Date(timestamp).toISOString().slice(0, 10)
    const key = day + '|' + category + '|' + asset
    const bucket = rewardBuckets.get(key)
    if (bucket) {
      bucket.quantity += quantity
      bucket.count += count
      if (timestamp > bucket.timestamp) bucket.timestamp = timestamp
    } else {
      rewardBuckets.set(key, { day, category, asset, quantity, count, timestamp, label })
    }
  }

  function ownerMismatch (raw) {
    const name = normalizeAccountName(raw)
    return Boolean(name && name !== owner)
  }

  function addLiquidReward ({ parts, timestamp, rawAmount, category, label }) {
    if (rawAmount === undefined || rawAmount === null || String(rawAmount).trim() === '') return
    const amount = parseHiveAmount(rawAmount)
    if (!amount) {
      addWarning(warnings, t('costBasis.warning.unrecognizedRewardAmount', {
        type: parts.type,
        index: parts.index
      }))
      addUnmapped(parts, parts.index, t('costBasis.reason.unrecognizedRewardAmount'))
      return
    }
    if (amount.quantity <= 0) return
    addDailyReward({ timestamp, category, asset: amount.asset, quantity: amount.quantity, label })
  }

  function addVestsReward ({ parts, timestamp, rawVests, category, label }) {
    if (rawVests === undefined || rawVests === null || String(rawVests).trim() === '') return
    const vests = parseVestsField(rawVests)
    if (vests === null) {
      addWarning(warnings, t('costBasis.warning.unrecognizedVestsAmount', {
        type: parts.type,
        index: parts.index
      }))
      addUnmapped(parts, parts.index, t('costBasis.reason.unrecognizedVestsRewardAmount'))
      return
    }
    if (vests <= 0) return
    const hp = vestsToHpFromProps(vests, globalProps)
    if (hp === null) {
      addWarning(warnings, t('costBasis.warning.convertVestsFailed', {
        vests: String(rawVests).trim(),
        type: parts.type,
        index: parts.index
      }))
      addUnmapped(parts, parts.index, t('costBasis.reason.vestsRewardConversionFailed'))
      return
    }
    addDailyReward({ timestamp, category, asset: 'HP', quantity: hp, label })
  }

  function addUnmapped (parts, index, reason) {
    unmapped.push({
      index: parts?.index ?? index,
      type: parts?.type || 'unknown',
      timestamp: parts?.tx?.timestamp || '',
      txId: parts?.tx?.trx_id || '',
      reason
    })
  }

  if (producerTotals) {
    let conversionFailed = false
    for (const total of producerTotals) {
      const timestamp = parseCostBasisTimestamp(total && (total.timestamp || total.day))
      const vests = Number(total && total.vests)
      const count = Math.max(1, Math.floor(Number(total && total.count) || 1))
      if (timestamp === null || !Number.isFinite(vests) || vests <= 0) {
        addWarning(warnings, t('costBasis.warning.invalidAggregatedProducerReward'))
        continue
      }
      const hp = vestsToHpFromProps(vests, globalProps)
      if (hp === null) {
        if (!conversionFailed) {
          addWarning(warnings, t('costBasis.warning.convertAggregatedProducerRewardFailed', {
            count: producerTotals.length
          }))
          unmapped.push({
            index: null,
            type: 'producer_reward',
            timestamp: '',
            txId: '',
            reason: t('costBasis.reason.producerRewardTotalsConversionFailed')
          })
          conversionFailed = true
        }
        continue
      }
      addDailyReward({
        timestamp,
        category: 'producer-reward',
        asset: 'HP',
        quantity: hp,
        label: t('costBasis.label.witnessProducerReward'),
        count
      })
    }
  }

  for (let index = 0; index < partsList.length; index++) {
    const parts = partsList[index]
    if (!parts) {
      addUnmapped(null, index, t('costBasis.reason.historyRowUnreadable'))
      continue
    }
    const { tx, type, data } = parts
    const timestamp = parseCostBasisTimestamp(tx.timestamp)
    const txId = cleanText(tx.trx_id || tx.trxId || '', MAX_TX_ID_LENGTH)
    const baseId = 'hive-' + (txId ? txId.slice(0, 40) : 'idx' + parts.index)
    if (timestamp === null) {
      addWarning(warnings, t('costBasis.warning.invalidHiveTimestamp', { type, index: parts.index }))
      addUnmapped(parts, index, t('costBasis.reason.invalidTimestamp'))
      continue
    }

    if (type === 'transfer' || type === 'fill_recurrent_transfer') {
      const from = normalizeAccountName(data.from)
      const to = normalizeAccountName(data.to)
      const amount = parseHiveAmount(data.amount)
      if (!amount) {
        addWarning(warnings, t('costBasis.warning.skippedHiveOperationUnrecognizedAmount', {
          type,
          index: parts.index
        }))
        addUnmapped(parts, index, t('costBasis.reason.unrecognizedAmount'))
        continue
      }
      if (from === to) {
        addWarning(warnings, t('costBasis.warning.ignoredSelfTransfer', {
          amount: data.amount,
          index: parts.index
        }))
        continue
      }
      if (to !== owner && from !== owner) {
        addWarning(warnings, t('costBasis.warning.ignoredHiveOperationNotInvolvingOwner', {
          type,
          owner,
          index: parts.index
        }))
        continue
      }
      const incoming = to === owner
      pushEvent({
        baseId,
        leg: 'op' + parts.index + (incoming ? 'in' : 'out'),
        timestamp,
        type: incoming ? 'transfer_in' : 'transfer_out',
        asset: amount.asset,
        quantity: amount.quantity,
        counterparty: incoming ? from : to,
        memo: data.memo || '',
        txId
      })
      continue
    }

    if (type === 'claim_reward_balance') {
      const rewardOwner = normalizeAccountName(data.account)
      if (rewardOwner && rewardOwner !== owner) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationForAccount', {
          type,
          account: rewardOwner,
          index: parts.index
        }))
        continue
      }
      skippedClaims += 1
      continue
    }

    if (type === 'comment_reward') {
      continue
    }

    if (type === 'producer_reward') {
      if (producerTotals) continue
      if (ownerMismatch(data.producer)) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationForAccount', {
          type,
          account: normalizeAccountName(data.producer),
          index: parts.index
        }))
        continue
      }
      addVestsReward({
        parts,
        timestamp,
        rawVests: data.vesting_shares,
        category: 'producer-reward',
        label: t('costBasis.label.witnessProducerReward')
      })
      continue
    }

    if (type === 'curation_reward') {
      if (ownerMismatch(data.curator)) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationForAccount', {
          type,
          account: normalizeAccountName(data.curator),
          index: parts.index
        }))
        continue
      }
      addVestsReward({
        parts,
        timestamp,
        rawVests: data.reward,
        category: 'curation-reward',
        label: t('wallet.op.curationReward')
      })
      continue
    }

    if (type === 'author_reward' || type === 'comment_benefactor_reward') {
      const ownerField = type === 'author_reward' ? 'author' : 'benefactor'
      if (ownerMismatch(data[ownerField])) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationForAccount', {
          type,
          account: normalizeAccountName(data[ownerField]),
          index: parts.index
        }))
        continue
      }
      const prefix = type === 'author_reward' ? 'author-reward' : 'benefactor-reward'
      const label = type === 'author_reward'
        ? t('wallet.op.authorReward')
        : t('costBasis.label.commentBenefactorReward')
      addLiquidReward({
        parts,
        timestamp,
        rawAmount: data.hive_payout,
        category: prefix + '-hive',
        label
      })
      addLiquidReward({
        parts,
        timestamp,
        rawAmount: data.hbd_payout,
        category: prefix + '-hbd',
        label
      })
      addVestsReward({
        parts,
        timestamp,
        rawVests: data.vesting_payout,
        category: prefix + '-hp',
        label
      })
      continue
    }

    if (type === 'liquidity_reward' || type === 'interest') {
      if (ownerMismatch(data.owner)) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationForAccount', {
          type,
          account: normalizeAccountName(data.owner),
          index: parts.index
        }))
        continue
      }
      addLiquidReward({
        parts,
        timestamp,
        rawAmount: type === 'liquidity_reward' ? data.payout : data.interest,
        category: type === 'liquidity_reward' ? 'liquidity-reward' : 'savings-interest',
        label: type === 'liquidity_reward' ? t('wallet.op.liquidityReward') : t('wallet.op.savingsInterest')
      })
      continue
    }

    if (type === 'convert' || type === 'collateralized_convert') {
      const convertOwner = normalizeAccountName(data.owner || data.account)
      if (convertOwner && convertOwner !== owner) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationForAccount', {
          type,
          account: convertOwner,
          index: parts.index
        }))
        continue
      }
      const requestId = data.requestid !== undefined ? data.requestid : data.request_id
      if (requestId !== undefined && requestId !== null &&
        fillRequests.has(owner + ':' + String(requestId))) {
        addWarning(warnings, t('costBasis.warning.skippedConversionRequest', { requestId }))
        continue
      }
      const amount = parseHiveAmount(data.amount)
      if (!amount) {
        addWarning(warnings, t('costBasis.warning.skippedOperationUnrecognizedAmount', {
          type,
          index: parts.index
        }))
        addUnmapped(parts, index, t('costBasis.reason.unrecognizedAmount'))
        continue
      }
      pushEvent({
        baseId,
        leg: 'op' + parts.index + '-convert',
        timestamp,
        type: 'convert',
        asset: amount.asset,
        quantity: amount.quantity,
        memo: t('costBasis.memo.conversionRequest'),
        txId
      })
      continue
    }

    if (type === 'fill_convert_request' || type === 'fill_collateralized_convert_request') {
      const fillOwner = normalizeAccountName(data.owner)
      if (fillOwner && fillOwner !== owner) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationForAccount', {
          type,
          account: fillOwner,
          index: parts.index
        }))
        continue
      }
      const amountIn = parseHiveAmount(data.amount_in)
      const amountOut = parseHiveAmount(data.amount_out)
      let pushed = 0
      if (amountIn && amountIn.quantity > 0) {
        const event = pushEvent({
          baseId,
          leg: 'op' + parts.index + '-convert-out',
          timestamp,
          type: 'convert',
          asset: amountIn.asset,
          quantity: amountIn.quantity,
          memo: t('costBasis.memo.conversionFillOutgoing'),
          txId
        })
        if (event) pushed += 1
      }
      if (amountOut && amountOut.quantity > 0) {
        const event = pushEvent({
          baseId,
          leg: 'op' + parts.index + '-convert-in',
          timestamp,
          type: 'transfer_in',
          asset: amountOut.asset,
          quantity: amountOut.quantity,
          memo: t('costBasis.memo.conversionFillIncoming'),
          txId
        })
        if (event) pushed += 1
      }
      if (!pushed) addUnmapped(parts, index, t('costBasis.reason.conversionFillNoAmounts'))
      continue
    }

    if (type === 'fill_order') {
      const openOwner = normalizeAccountName(data.open_owner)
      const currentOwner = normalizeAccountName(data.current_owner)
      const openPays = parseHiveAmount(data.open_pays)
      const currentPays = parseHiveAmount(data.current_pays)
      if (!openPays || !currentPays) {
        addWarning(warnings, t('costBasis.warning.skippedFillOrderUnrecognizedAmounts', { index: parts.index }))
        addUnmapped(parts, index, t('costBasis.reason.orderFillUnrecognizedAmounts'))
        continue
      }
      const isOpenOwner = openOwner === owner
      const isCurrentOwner = currentOwner === owner
      if (!isOpenOwner && !isCurrentOwner) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationNotInvolvingAccount', {
          type,
          account: owner,
          index: parts.index
        }))
        continue
      }
      const outgoing = isOpenOwner ? openPays : currentPays
      const incoming = isOpenOwner ? currentPays : openPays
      const counterparty = isOpenOwner ? currentOwner : openOwner
      let pushed = 0
      if (outgoing.quantity > 0) {
        const event = pushEvent({
          baseId,
          leg: 'op' + parts.index + '-out',
          timestamp,
          type: 'sell',
          asset: outgoing.asset,
          quantity: outgoing.quantity,
          counterparty,
          memo: t('costBasis.memo.limitOrderFillOutgoing'),
          txId
        })
        if (event) pushed += 1
      }
      if (incoming.quantity > 0) {
        const event = pushEvent({
          baseId,
          leg: 'op' + parts.index + '-in',
          timestamp,
          type: 'buy',
          asset: incoming.asset,
          quantity: incoming.quantity,
          counterparty,
          memo: t('costBasis.memo.limitOrderFillIncoming'),
          txId
        })
        if (event) pushed += 1
      }
      if (!pushed) addUnmapped(parts, index, t('costBasis.reason.orderFillNoPositiveLegs'))
      continue
    }

    if (type === 'transfer_to_savings') {
      const from = normalizeAccountName(data.from)
      const to = normalizeAccountName(data.to)
      const amount = parseHiveAmount(data.amount)
      if (!amount) {
        addWarning(warnings, t('costBasis.warning.skippedOperationUnrecognizedAmount', {
          type,
          index: parts.index
        }))
        addUnmapped(parts, index, t('costBasis.reason.unrecognizedAmount'))
        continue
      }
      if (from !== owner && to !== owner) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationNotInvolvingAccount', {
          type,
          account: owner,
          index: parts.index
        }))
        continue
      }
      if (from === owner && to === owner) {
        skippedSelfSavings += 1
        continue
      }
      const incoming = to === owner
      pushEvent({
        baseId,
        leg: 'op' + parts.index + (incoming ? '-savings-in' : '-savings-out'),
        timestamp,
        type: incoming ? 'transfer_in' : 'transfer_out',
        asset: amount.asset,
        quantity: amount.quantity,
        counterparty: incoming ? from : to,
        memo: data.memo || (incoming
          ? t('costBasis.memo.savingsDepositIncoming')
          : t('costBasis.memo.savingsDepositOutgoing')),
        txId
      })
      continue
    }

    if (type === 'fill_transfer_from_savings') {
      const from = normalizeAccountName(data.from)
      const to = normalizeAccountName(data.to)
      const amount = parseHiveAmount(data.amount)
      if (!amount) {
        addWarning(warnings, t('costBasis.warning.skippedOperationUnrecognizedAmount', {
          type,
          index: parts.index
        }))
        addUnmapped(parts, index, t('costBasis.reason.unrecognizedAmount'))
        continue
      }
      if (from !== owner && to !== owner) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationNotInvolvingAccount', {
          type,
          account: owner,
          index: parts.index
        }))
        continue
      }
      if (from === owner && to === owner) {
        skippedSelfSavings += 1
        continue
      }
      const incoming = to === owner
      pushEvent({
        baseId,
        leg: 'op' + parts.index + (incoming ? '-savingsfill-in' : '-savingsfill-out'),
        timestamp,
        type: incoming ? 'transfer_in' : 'transfer_out',
        asset: amount.asset,
        quantity: amount.quantity,
        counterparty: incoming ? from : to,
        memo: data.memo || (incoming
          ? t('costBasis.memo.savingsWithdrawalReceived')
          : t('costBasis.memo.savingsWithdrawalSent')),
        txId
      })
      continue
    }

    if (type === 'fill_vesting_withdraw') {
      const from = normalizeAccountName(data.from_account)
      const to = normalizeAccountName(data.to_account)
      const isFromOwner = from === owner
      const isToOwner = to === owner
      if (!isFromOwner && !isToOwner) {
        addWarning(warnings, t('costBasis.warning.ignoredOperationNotInvolvingAccount', {
          type,
          account: owner,
          index: parts.index
        }))
        continue
      }
      if (isFromOwner) {
        const vests = parseVestsField(data.withdrawn)
        const hp = vests === null ? null : vestsToHpFromProps(vests, globalProps)
        if (hp === null) {
          addWarning(warnings, t('costBasis.warning.convertPowerDownVestsFailed', { index: parts.index }))
          addUnmapped(parts, index, t('costBasis.reason.powerDownConversionFailed'))
        } else {
          pushEvent({
            baseId,
            leg: 'op' + parts.index + '-powerdown-out',
            timestamp,
            type: 'convert',
            asset: 'HP',
            quantity: hp,
            counterparty: isToOwner ? '' : to,
            memo: t('costBasis.memo.powerDownOutgoing'),
            txId
          })
        }
      }
      if (isToOwner) {
        const deposited = parseHiveAmount(data.deposited)
        if (!deposited || !(deposited.quantity > 0)) {
          addWarning(warnings, t('costBasis.warning.skippedPowerDownPayout', { index: parts.index }))
          addUnmapped(parts, index, t('costBasis.reason.powerDownUnrecognizedDeposit'))
        } else {
          pushEvent({
            baseId,
            leg: 'op' + parts.index + '-powerdown-in',
            timestamp,
            type: 'transfer_in',
            asset: deposited.asset,
            quantity: deposited.quantity,
            counterparty: isFromOwner ? '' : from,
            memo: t('costBasis.memo.powerDownIncoming'),
            txId
          })
        }
      }
      continue
    }

    if (type === 'transfer_from_savings' || type === 'cancel_transfer_from_savings' ||
      type === 'withdraw_vesting' || type === 'delegate_vesting_shares' ||
      type === 'return_vesting_delegation' || type === 'limit_order_create' ||
      type === 'limit_order_create2' || type === 'limit_order_cancel' ||
      type === 'limit_order_cancelled' || type === 'recurrent_transfer' ||
      type === 'failed_recurrent_transfer') {
      // These are requests, cancellations, delegation bookkeeping or
      // order-locking operations. Actual value movement is recorded by their
      // corresponding fill operations (or is non-taxable for delegations).
      recordSkippedRequest(type)
      continue
    }

    addUnmapped(parts, index, t('costBasis.reason.unsupportedOperation'))
  }

  for (const bucket of rewardBuckets.values()) {
    const note = bucket.asset === 'HP'
      ? ' ' + t('walletTaxPack.note.vestsConverted')
      : ''
    const memoKey = bucket.count === 1
      ? 'costBasis.memo.rewardAggregateOne'
      : 'costBasis.memo.rewardAggregateOther'
    pushEvent({
      baseId: 'hive-day-' + bucket.day,
      leg: 'reward-' + bucket.category,
      timestamp: bucket.timestamp,
      type: 'income',
      asset: bucket.asset,
      quantity: bucket.quantity,
      memo: t(memoKey, {
        label: bucket.label,
        count: bucket.count,
        note
      })
    })
  }

  if (skippedClaims) {
    addWarning(warnings, t('costBasis.warning.skippedClaimRewardBalanceOperations', {
      count: skippedClaims
    }))
  }
  if (skippedRequests.size) {
    const skippedTotal = [...skippedRequests.values()].reduce((sum, count) => sum + count, 0)
    const detail = [...skippedRequests.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([operationType, count]) => count + ' ' + operationType)
      .join(', ')
    addWarning(warnings, t('costBasis.warning.skippedRequestOperations', {
      count: skippedTotal,
      detail
    }))
  }
  if (skippedSelfSavings) {
    addWarning(warnings, t('costBasis.warning.skippedSelfSavingsTransfers', {
      count: skippedSelfSavings
    }))
  }
  if (unmapped.length) {
    addWarning(warnings, t('costBasis.warning.unmappedOperations', { count: unmapped.length }))
  }
  return { events, unmapped, warnings }
}

const LEGACY_CLAIM_INCOME_RE = /^Claim reward balance \((?:reward_hive|reward_hbd)\); USD value not supplied\.$/

function isPristineLegacyClaimIncome (event) {
  if (!event || event.source !== 'hive-history' || event.manualEdited === true) return false
  if (event.type !== 'income' || (event.asset !== 'HIVE' && event.asset !== 'HBD')) return false
  if (event.priceUsd !== null || event.proceedsUsd !== null || event.feeUsd !== 0) return false
  if (event.counterparty) return false
  if (!LEGACY_CLAIM_INCOME_RE.test(String(event.memo || ''))) return false
  return new RegExp('-(?:hive|hbd)-income-' + event.asset + '$').test(String(event.id || ''))
}

/**
 * Merge freshly normalized Hive history into stored ledger events.
 *
 * Manual edits always win: `manualEdited` events are left untouched. Untouched
 * daily reward aggregates may grow when another scan covers more history, but
 * their fiat/USD fields are preserved. Pristine reward-claim income rows
 * produced by older versions are removed because reward operations now record
 * that income at earn time and keeping both would double count.
 */
export function mergeHiveHistoryEvents (existingEvents = [], incomingEvents = []) {
  const existingList = Array.isArray(existingEvents) ? existingEvents : []
  const incoming = Array.isArray(incomingEvents) ? incomingEvents : []
  const events = []
  let removedLegacy = 0
  for (const event of existingList) {
    if (isPristineLegacyClaimIncome(event)) {
      removedLegacy += 1
      continue
    }
    events.push(event)
  }
  const indexById = new Map(events.map((event, index) => [event.id, index]))
  let added = 0
  let updated = 0
  for (const incomingEvent of incoming) {
    if (!incomingEvent || !incomingEvent.id) continue
    const existingIndex = indexById.get(incomingEvent.id)
    if (existingIndex === undefined) {
      indexById.set(incomingEvent.id, events.length)
      events.push(incomingEvent)
      added += 1
      continue
    }
    const existing = events[existingIndex]
    if (existing.manualEdited === true) continue
    if (incomingEvent.id.startsWith('hive-day-') && existing.source === 'hive-history' &&
      incomingEvent.source === 'hive-history' && incomingEvent.quantity > existing.quantity) {
      events[existingIndex] = {
        ...existing,
        quantity: incomingEvent.quantity,
        timestamp: Math.max(existing.timestamp, incomingEvent.timestamp),
        memo: incomingEvent.memo,
        priceUsd: existing.priceUsd,
        proceedsUsd: existing.proceedsUsd,
        feeUsd: existing.feeUsd,
        counterparty: existing.counterparty,
        txId: existing.txId
      }
      updated += 1
    }
  }
  return { events, added, updated, removedLegacy }
}

function storageOrNull (storage) {
  if (storage !== undefined) return storage
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage
  } catch {
    return null
  }
}

function storageAccountKey (account) {
  const name = normalizeAccountName(account)
  return name || 'local'
}

function readStorageState (target) {
  if (!target) return { version: 1, accounts: {} }
  try {
    const raw = target.getItem(COST_BASIS_STORAGE_KEY)
    if (!raw) return { version: 1, accounts: {} }
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    const accounts = parsed && typeof parsed === 'object' && parsed.accounts && typeof parsed.accounts === 'object'
      ? parsed.accounts
      : {}
    return { version: 1, accounts: { ...accounts } }
  } catch {
    return { version: 1, accounts: {} }
  }
}

function writeStorageState (target, state) {
  if (!target) return false
  try {
    target.setItem(COST_BASIS_STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

function sortAndBoundEvents (events) {
  const seen = new Set()
  const normalized = []
  for (const raw of Array.isArray(events) ? events : []) {
    const event = normalizeCostBasisEvent(raw, { source: raw?.source || 'manual' })
    if (!event || seen.has(event.id)) continue
    seen.add(event.id)
    normalized.push(event)
  }
  normalized.sort((a, b) => a.timestamp - b.timestamp || String(a.id).localeCompare(String(b.id)))
  return normalized.length > MAX_COST_BASIS_EVENTS
    ? normalized.slice(-MAX_COST_BASIS_EVENTS)
    : normalized
}

/** Load bounded cost-basis events for one account scope from localStorage. */
export function loadCostBasisEvents (account, storage = undefined) {
  const key = storageAccountKey(account)
  const state = readStorageState(storageOrNull(storage))
  const row = state.accounts[key]
  const rawEvents = Array.isArray(row) ? row : (Array.isArray(row?.events) ? row.events : [])
  return sortAndBoundEvents(rawEvents)
}

/**
 * Persist bounded cost-basis events for one account scope. Returns the
 * normalized events that were saved (or would be saved without storage).
 */
export function saveCostBasisEvents (account, events, storage = undefined, { now = Date.now() } = {}) {
  const key = storageAccountKey(account)
  const target = storageOrNull(storage)
  const bounded = sortAndBoundEvents(events)
  const state = readStorageState(target)
  const timestamp = Number.isFinite(Number(now)) && Number(now) > 0 ? Number(now) : Date.now()
  state.accounts[key] = { events: bounded, updatedAt: timestamp }

  const names = Object.keys(state.accounts)
  if (names.length > MAX_COST_BASIS_ACCOUNTS) {
    const ranked = names.sort((a, b) => {
      if (a === key) return 1
      if (b === key) return -1
      const aTime = Number(state.accounts[a]?.updatedAt) || 0
      const bTime = Number(state.accounts[b]?.updatedAt) || 0
      return aTime - bTime
    })
    for (const name of ranked.slice(0, names.length - MAX_COST_BASIS_ACCOUNTS)) {
      if (name !== key) delete state.accounts[name]
    }
  }
  writeStorageState(target, state)
  return bounded
}

/** Remove one account's stored events. */
export function clearCostBasisEvents (account, storage = undefined) {
  const key = storageAccountKey(account)
  const target = storageOrNull(storage)
  if (!target) return false
  const state = readStorageState(target)
  if (!state.accounts[key]) return false
  delete state.accounts[key]
  return writeStorageState(target, state)
}
