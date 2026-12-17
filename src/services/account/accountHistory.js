// Paginated account-history reads for Vault.
//
// `get_account_history` returns at most 1,000 rows per call. A busy account can
// push a payment past that window, so grant issuance and the reader manager walk
// backwards until they reach the requested time window, run out of rows, or hit
// a page cap. The helper is injectable so it can be tested without a Hive node.

import { normalizeAccountName, parseTimestampMs } from 'src/utils/primitives'

const DEFAULT_PAGE_LIMIT = 1000
const DEFAULT_PAGES = 10
// A safety valve, not a product limit: the scan still stops at `since`, the end
// of history, or this cap. 500 pages is 500,000 rows per pass.
const MAX_PAGES = 500

/**
 * Hive operation bitmask for Vault payments and plans:
 * transfer (2), recurrent_transfer (49), fill_recurrent_transfer (83),
 * failed_recurrent_transfer (84). Operation ids below 64 live in the low half.
 */
export const VAULT_HISTORY_FILTER = Object.freeze({
  low: 2 ** 2 + 2 ** 49,
  high: 2 ** 19 + 2 ** 20
})

function rowIndex (row) {
  const index = Number(Array.isArray(row) ? row[0] : NaN)
  return Number.isInteger(index) ? index : null
}

function rowTime (row) {
  return Array.isArray(row) && row[1] ? parseTimestampMs(row[1].timestamp) : 0
}

/**
 * Walk account history backwards.
 *
 * `fetchPage(account, { from, limit, force })` must return rows shaped
 * `[index, { op, timestamp, trx_id }]`. `since` may be epoch ms, a Date or an
 * ISO string; older rows stop the scan. `from` continues an older scan from a
 * previous result's `oldestIndex` minus one. `pages` is the safety cap.
 *
 * @returns {Promise<{ rows: object[], pages: number, scanned: number,
 *   complete: boolean, truncated: boolean, oldestIndex: number|null,
 *   newestIndex: number|null }>}
 */
export async function collectAccountHistory ({
  account,
  fetchPage,
  pages = DEFAULT_PAGES,
  limit = DEFAULT_PAGE_LIMIT,
  since = 0,
  from = -1,
  force = true
} = {}) {
  const name = normalizeAccountName(account)
  const pageCount = Math.max(1, Math.min(MAX_PAGES, Number(pages) || DEFAULT_PAGES))
  const pageSize = Math.max(1, Math.min(1000, Number(limit) || DEFAULT_PAGE_LIMIT))
  const sinceMs = since instanceof Date
    ? since.getTime()
    : (typeof since === 'number' ? since : parseTimestampMs(since))
  if (!name || typeof fetchPage !== 'function') {
    return { rows: [], pages: 0, scanned: 0, complete: true, truncated: false, oldestIndex: null, newestIndex: null }
  }

  const start = Number(from)
  let cursor = Number.isFinite(start) ? Math.trunc(start) : -1
  let scanned = 0
  let usedPages = 0
  let complete = false
  const byIndex = new Map()

  while (usedPages < pageCount) {
    // Hive rejects a page whose `start` is below `limit - 1`, so a short
    // remaining history must ask for only the rows it can reach.
    const requestLimit = cursor >= 0 ? Math.max(1, Math.min(pageSize, cursor + 1)) : pageSize
    const batch = await fetchPage(name, { from: cursor, limit: requestLimit, force })
    usedPages++
    if (!Array.isArray(batch) || batch.length === 0) {
      complete = true
      break
    }
    for (const row of batch) {
      const index = rowIndex(row)
      if (index === null || byIndex.has(index)) continue
      byIndex.set(index, row)
    }
    scanned += batch.length

    const oldest = batch[0]
    const oldestTime = rowTime(oldest)
    const oldestIndex = rowIndex(oldest)
    if (sinceMs && oldestTime && oldestTime <= sinceMs) {
      complete = true
      break
    }
    if (batch.length < requestLimit) {
      complete = true
      break
    }
    if (oldestIndex === null || oldestIndex <= 0) {
      complete = true
      break
    }
    cursor = oldestIndex - 1
  }

  const rows = [...byIndex.values()].sort((a, b) => (rowIndex(a) || 0) - (rowIndex(b) || 0))
  return {
    rows,
    pages: usedPages,
    scanned,
    complete,
    truncated: !complete,
    oldestIndex: rows.length ? rowIndex(rows[0]) : null,
    newestIndex: rows.length ? rowIndex(rows[rows.length - 1]) : null
  }
}

/** Default 400-day window: covers annual grants plus grace. */
export function vaultHistorySince (now = Date.now(), days = 400) {
  return now - Math.max(1, days) * 24 * 60 * 60 * 1000
}

/**
 * Fetch only history rows newer than `afterIndex`.
 *
 * The dashboard already holds a full history scan. Auto-issue needs to see a
 * payment that arrives while the tab is open, so it reads the newest page(s)
 * and stops as soon as it reaches a row it already has. The page cap keeps a
 * burst from turning into a full re-scan. Rows are returned oldest first, the
 * same contract as `collectAccountHistory`.
 */
export async function collectHistorySinceIndex ({
  account,
  fetchPage,
  afterIndex = 0,
  pages = 3,
  limit = 100,
  force = true
} = {}) {
  const name = normalizeAccountName(account)
  const after = Number.isFinite(Number(afterIndex)) ? Number(afterIndex) : 0
  const pageCount = Math.max(1, Math.min(10, Number(pages) || 3))
  const pageSize = Math.max(1, Math.min(1000, Number(limit) || 100))
  if (!name || typeof fetchPage !== 'function') {
    return { rows: [], pages: 0, scanned: 0, complete: true }
  }

  const byIndex = new Map()
  let from = -1
  let usedPages = 0
  let scanned = 0
  let complete = false

  while (usedPages < pageCount) {
    // Hive rejects a page whose `start` is below `limit - 1`, so a scan
    // continuing near the oldest operation can only ask for reachable rows.
    const requestLimit = from >= 0 ? Math.min(pageSize, from + 1) : pageSize
    const batch = await fetchPage(name, { from, limit: requestLimit, force })
    usedPages++
    if (!Array.isArray(batch) || batch.length === 0) {
      complete = true
      break
    }
    scanned += batch.length
    let oldest = null
    for (const row of batch) {
      const index = rowIndex(row)
      if (index === null) continue
      if (oldest === null || index < oldest) oldest = index
      if (index > after) byIndex.set(index, row)
    }
    if (oldest !== null && oldest <= after) {
      complete = true
      break
    }
    if (batch.length < requestLimit) {
      complete = true
      break
    }
    if (oldest === null || oldest <= 0) {
      complete = true
      break
    }
    from = oldest - 1
  }

  return {
    rows: [...byIndex.values()].sort((a, b) => (rowIndex(a) || 0) - (rowIndex(b) || 0)),
    pages: usedPages,
    scanned,
    complete
  }
}
