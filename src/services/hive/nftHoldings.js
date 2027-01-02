// Bounded aggregation helpers for the NFT tracker.
//
// The tracker has no "all tokens held by an account" endpoint: an account's
// holdings are found by listing the registered collections and asking each one
// for `holder=<account>`. These helpers do that with a small worker pool, bounded
// pages, abort support and deterministic ordering so pages and cards stay
// responsive and never crawl an unbounded number of requests.

import { t } from '../../i18n'
import { fetchNftInstances, fetchNftTypes } from './nftTracker'

export const NFT_TYPE_PAGE_SIZE = 1000
export const NFT_TYPE_MAX_PAGES = 5
export const NFT_HOLDINGS_CONCURRENCY = 4
export const NFT_HOLDINGS_MAX_PAGES_PER_TYPE = 5

/**
 * Page through `/nfts` until a short page or a page cap. Returns every type
 * collected plus whether the tracker might have more.
 */
export async function fetchAllNftTypes ({
  maxPages = NFT_TYPE_MAX_PAGES,
  pageSize = NFT_TYPE_PAGE_SIZE,
  force = false,
  ...options
} = {}) {
  const types = []
  let lastId
  let pages = 0
  let complete = false
  while (pages < maxPages) {
    if (options.signal?.aborted) return { ok: false, error: t('nftHoldings.error.aborted'), aborted: true, types, complete: false }
    const result = await fetchNftTypes({ count: pageSize, lastId, force: force && pages === 0, ...options })
    if (!result.ok) {
      if (!types.length) return { ok: false, error: result.error, aborted: result.aborted, types: [], complete: false }
      return { ok: true, types, complete: false, error: result.error, host: result.host }
    }
    pages += 1
    const page = result.data
    types.push(...page)
    if (page.length < pageSize) {
      complete = true
      break
    }
    const nextLastId = page[page.length - 1]?.id
    if (nextLastId === undefined || nextLastId === null || String(nextLastId) === String(lastId)) break
    lastId = nextLastId
    if (pages >= maxPages) break
  }
  return { ok: true, types, complete }
}

function matchesHolder (instance, account) {
  return instance && String(instance.holder ?? '') === account
}

async function scanCollection (type, account, {
  limitPerType,
  maxPagesPerType,
  signal,
  ...options
}) {
  const instances = []
  let lastId
  let hasMore = false
  let failed = false
  for (let page = 0; page < maxPagesPerType; page += 1) {
    const result = await fetchNftInstances(type.creator, type.symbol, {
      holder: account,
      count: limitPerType,
      lastId,
      signal,
      ...options
    })
    if (!result.ok) {
      if (result.aborted) return { aborted: true, instances: [] }
      failed = true
      break
    }
    const rows = result.data.filter(row => matchesHolder(row, account))
    instances.push(...rows)
    if (result.data.length < limitPerType) break
    const nextLastId = result.data[result.data.length - 1]?.id
    if (nextLastId === undefined || nextLastId === null || String(nextLastId) === String(lastId)) {
      hasMore = true
      break
    }
    lastId = nextLastId
    if (page === maxPagesPerType - 1) {
      hasMore = true
      break
    }
  }
  return { instances, hasMore, failed }
}

/**
 * Collect an account's indexed tokens across every registered collection.
 * Burned rows are never returned by the tracker's `holder` filter and are
 * additionally filtered out here. Partial collection failures are reported via
 * `failed` instead of failing the whole scan.
 */
export async function collectNftHoldings (account, {
  limitPerType = 20,
  maxPagesPerType = NFT_HOLDINGS_MAX_PAGES_PER_TYPE,
  concurrency = NFT_HOLDINGS_CONCURRENCY,
  signal,
  onProgress,
  force = false,
  ...options
} = {}) {
  const username = String(account ?? '').trim()
  if (!username) return { ok: false, error: t('nftHoldings.error.missingAccount'), collections: [] }
  if (signal?.aborted) return { ok: false, error: t('nftHoldings.error.aborted'), aborted: true, collections: [] }

  const typesResult = await fetchAllNftTypes({ force, signal, ...options })
  if (!typesResult.ok) {
    return {
      ok: false,
      error: typesResult.error || t('nodesPage.unreachable'),
      aborted: Boolean(typesResult.aborted),
      collections: []
    }
  }
  const types = typesResult.types
  const typedResults = new Array(types.length).fill(null)
  let nextIndex = 0
  let checked = 0
  let failed = 0
  let aborted = false
  const total = types.length

  async function worker () {
    while (true) {
      if (signal?.aborted) { aborted = true; return }
      const index = nextIndex
      nextIndex += 1
      if (index >= total) return
      const type = types[index]
      const scan = await scanCollection(type, username, {
        limitPerType,
        maxPagesPerType,
        signal,
        ...options
      })
      if (scan.aborted) { aborted = true; return }
      if (scan.failed) failed += 1
      checked += 1
      if (scan.instances.length) {
        typedResults[index] = { type, instances: scan.instances, hasMore: Boolean(scan.hasMore) }
      }
      if (typeof onProgress === 'function') {
        onProgress({ checked, total, collection: typedResults[index] || null })
      }
    }
  }

  const workerCount = Math.max(1, Math.min(Number(concurrency) || NFT_HOLDINGS_CONCURRENCY, total || 1))
  await Promise.all(Array.from({ length: workerCount }, worker))

  const collections = typedResults.filter(Boolean)
  const tokenCount = collections.reduce((sum, entry) => sum + entry.instances.length, 0)
  if (aborted || signal?.aborted) {
    return {
      ok: false,
      error: t('nftHoldings.error.aborted'),
      aborted: true,
      collections,
      checked,
      total,
      failed,
      tokenCount
    }
  }
  return {
    ok: true,
    collections,
    tokenCount,
    checked,
    total,
    failed,
    typesComplete: typesResult.complete
  }
}
