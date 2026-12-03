// Producer-reward and witness economics helpers.
//
// A scheduled witness receives one `producer_reward` virtual operation per
// block it signs. The amount is paid in VESTS and converts to HP with the
// chain's total vesting fund/shares. History rows are large (roughly 1,440 per
// day for a top-20 witness), so callers should label longer windows as
// estimates or use an indexer.

import { parseAmount, vestsToHp } from './witnesses'

const DAY_MS = 24 * 60 * 60 * 1000

function toTimestamp (value) {
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

function rowRecord (entry) {
  return Array.isArray(entry) ? entry[1] : entry
}

function rowTimestamp (entry) {
  return toTimestamp(rowRecord(entry)?.timestamp)
}

function amountValue (value) {
  if (typeof value === 'string') return parseFloat(value.split(' ')[0]) || 0
  return parseAmount(value)
}

/** Normalise history entries into producer-reward events. */
export function producerRewardEvents (rows) {
  return (Array.isArray(rows) ? rows : [])
    .map(entry => {
      const record = rowRecord(entry)
      const op = Array.isArray(record?.op) ? record.op : null
      if (!op || op[0] !== 'producer_reward') return null
      const at = rowTimestamp(entry)
      const vests = amountValue(op[1]?.vesting_shares)
      if (!Number.isFinite(at) || at <= 0 || !Number.isFinite(vests) || vests <= 0) return null
      return {
        at,
        timestamp: record.timestamp || '',
        block: Number(record.block) || null,
        trxId: record.trx_id || '',
        vests
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.at - b.at)
}

function dayKey (at) {
  return new Date(at).toISOString().slice(0, 10)
}

function daysBetween (firstAt, lastAt) {
  if (!firstAt || !lastAt || lastAt <= firstAt) return 1
  return Math.max(1, (lastAt - firstAt) / DAY_MS)
}

/**
 * Summarise producer rewards inside a window.
 *
 * `windowDays` only filters rows the caller already supplied; it does not fetch
 * more history. `observedDays` is the actual covered span, which is useful when
 * the history page is shorter than the requested window.
 */
export function summarizeProducerRewards (rows, globalProps, {
  windowDays = 7,
  priceUsd = 0,
  now = Date.now()
} = {}) {
  const window = Math.max(0, Number(windowDays) || 7)
  const cutoff = Number(now) - window * DAY_MS
  const events = producerRewardEvents(rows).filter(event => event.at >= cutoff)
  const firstAt = events[0]?.at || 0
  const lastAt = events[events.length - 1]?.at || 0
  const observedDays = daysBetween(firstAt, lastAt)
  const vests = events.reduce((sum, event) => sum + event.vests, 0)
  const hp = vestsToHp(vests, globalProps)
  const hive = hp
  const usd = hive * (Number(priceUsd) || 0)
  const perDay = {
    hp: hp / observedDays,
    hive: hive / observedDays,
    usd: usd / observedDays
  }

  const buckets = new Map()
  for (const event of events) {
    const key = dayKey(event.at)
    if (!buckets.has(key)) buckets.set(key, { date: key, count: 0, vests: 0, hp: 0 })
    const bucket = buckets.get(key)
    bucket.count += 1
    bucket.vests += event.vests
  }

  const daily = [...buckets.values()]
    .map(bucket => ({
      ...bucket,
      hp: vestsToHp(bucket.vests, globalProps),
      usd: vestsToHp(bucket.vests, globalProps) * (Number(priceUsd) || 0)
    }))
    .sort((a, b) => a.date.localeCompare(b.date))

  return {
    events,
    count: events.length,
    vests,
    hp,
    hive,
    usd,
    windowDays: window,
    observedDays,
    firstAt,
    lastAt,
    perDay,
    monthly: {
      hp: perDay.hp * 30,
      hive: perDay.hive * 30,
      usd: perDay.usd * 30
    },
    daily,
    priceUsd: Number(priceUsd) || 0
  }
}

/**
 * Compare monthly revenue with a locally entered server cost.
 * `runwayMonths` is null when there is no cost or revenue covers it.
 */
export function earningsNet (summary, monthlyCostUsd = 0) {
  const revenue = Number(summary?.monthly?.usd) || 0
  const cost = Math.max(0, Number(monthlyCostUsd) || 0)
  const net = revenue - cost
  return {
    monthlyRevenueUsd: revenue,
    monthlyCostUsd: cost,
    netUsd: net,
    profitable: net >= 0,
    runwayMonths: cost > 0 && net < 0 ? revenue / cost : null
  }
}

export function producerRewardsCsv (summary, globalProps, priceUsd = 0) {
  const header = 'timestamp,block,trx_id,vests,hp,hive_equivalent,usd'
  const rows = (summary?.events || []).map(event => {
    const hp = vestsToHp(event.vests, globalProps)
    const usd = hp * (Number(priceUsd) || 0)
    return [
      event.timestamp || new Date(event.at).toISOString(),
      event.block || '',
      event.trxId || '',
      event.vests.toFixed(6),
      hp.toFixed(6),
      hp.toFixed(6),
      usd.toFixed(6)
    ].map(value => {
      const text = String(value)
      return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
    }).join(',')
  })
  return [header, ...rows].join('\n')
}
