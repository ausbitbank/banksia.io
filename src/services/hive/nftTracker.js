// Read-only client for the Hive NFT tracker API.
//
// The tracker (https://github.com/openhive-network/nft_tracker) indexes the
// native `custom_json` id "NFT" protocol and exposes a public REST API under
// `<node>/nft-tracker-api/`. Only some API nodes run it, so hosts are selected
// from the beacon feature `nft_tracker_api` with a static fallback list.
//
// Requests never throw: every call resolves to `{ ok, data, host }` or
// `{ ok: false, error }`. Successful GETs are cached briefly and identical
// in-flight requests are deduplicated so a page with several cards does not
// hammer a tracker node. Pass `force: true` to bypass the read cache or
// `signal` to abort (aborted requests are never shared or cached).

import { fetchBeaconNodes } from '../beacon'
import { BEACON_API_BASE } from './hiveNodes'
import { isValidNftTrxId } from './nftProtocol'

export const NFT_TRACKER_PATH = '/nft-tracker-api'
export const NFT_TRACKER_TIMEOUT_MS = 8000

// Hosts known to expose the tracker, ordered by observed availability. Used
// when the beacon list is unavailable.
export const NFT_TRACKER_HOSTS = [
  'https://hive.atexhoras.com:2096',
  'https://rpc.ausbit.dev'
]

export const NFT_TRACKER_TTL = {
  types: 5 * 60 * 1000,
  instances: 20 * 1000,
  trxInstances: 2 * 60 * 1000,
  trxResults: 2 * 60 * 1000,
  sync: 15 * 1000,
  version: 60 * 60 * 1000
}

export function nftTrackerHostsFromBeacon (beaconMap) {
  const advertised = Object.values(beaconMap || {})
    .filter(entry => Array.isArray(entry?.features) && entry.features.includes('nft_tracker_api'))
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .map(entry => entry.endpoint)
    .filter(Boolean)
  const ordered = [...new Set([...advertised, ...NFT_TRACKER_HOSTS])]
  return ordered.length ? ordered : [...NFT_TRACKER_HOSTS]
}

function clampCount (value, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(1, Math.min(1000, Math.floor(number)))
}

function withQuery (path, params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const query = search.toString()
  return query ? path + '?' + query : path
}

/**
 * Encode a tag filter for the `/nfts/:creator/:symbol/:tags` path. Commas mean
 * AND and pipes mean OR; tags are case-sensitive and must not be re-ordered.
 * Unknown tags simply return an empty list from the tracker.
 */
export function encodeNftTagFilter (tags) {
  const raw = Array.isArray(tags) ? tags.join(',') : String(tags ?? '').trim()
  if (!raw) return ''
  const parts = raw.split(/([,|])/).map(part => {
    if (part === ',' || part === '|') return part
    const tag = part.trim()
    return tag ? encodeURIComponent(tag) : ''
  })
  return parts.join('').replace(/[,|]+$/, '').replace(/^[,|]+/, '')
}

function isObjectArray (value) {
  return Array.isArray(value) && value.every(row => row && typeof row === 'object' && !Array.isArray(row))
}

function isObject (value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

let hostCache = null
const responseCache = new Map()
const inflight = new Map()

/** Resolve tracker hosts from beacon once per session, then cache. */
export async function resolveNftTrackerHosts ({ force = false, fetchImpl, timeoutMs } = {}) {
  if (hostCache && !force) return hostCache
  try {
    const beacon = await fetchBeaconNodes({ baseUrl: BEACON_API_BASE, fetchImpl, timeoutMs })
    hostCache = nftTrackerHostsFromBeacon(beacon.nodes)
  } catch {
    hostCache = [...NFT_TRACKER_HOSTS]
  }
  return hostCache
}

async function getJson (url, { timeoutMs = NFT_TRACKER_TIMEOUT_MS, fetchImpl = typeof fetch === 'function' ? fetch : null, signal } = {}) {
  if (!fetchImpl) return { ok: false, error: 'Fetch unavailable' }
  if (signal?.aborted) return { ok: false, error: 'Aborted', aborted: true }
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const onAbort = () => controller.abort()
  if (signal) signal.addEventListener('abort', onAbort, { once: true })
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })
    if (!response.ok) return { ok: false, error: 'HTTP ' + response.status }
    const data = await response.json()
    return { ok: true, data }
  } catch (error) {
    if (signal?.aborted) return { ok: false, error: 'Aborted', aborted: true }
    const message = timedOut || error?.name === 'AbortError' ? 'Timed out' : (error?.message || 'Unreachable')
    return { ok: false, error: message }
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }
}

async function requestAcrossHosts (buildPath, { hosts, timeoutMs, fetchImpl = typeof fetch === 'function' ? fetch : null, signal, validate } = {}) {
  if (!fetchImpl) return { ok: false, error: 'Fetch unavailable' }
  const candidates = Array.isArray(hosts) && hosts.length ? hosts : NFT_TRACKER_HOSTS
  let lastError = ''
  for (const host of candidates) {
    if (signal?.aborted) return { ok: false, error: 'Aborted', aborted: true }
    const base = String(host).replace(/\/+$/, '')
    const result = await getJson(base + NFT_TRACKER_PATH + buildPath, { timeoutMs, fetchImpl, signal })
    if (result.ok) {
      if (typeof validate === 'function' && !validate(result.data)) {
        lastError = 'Unexpected response'
        continue
      }
      return { ok: true, data: result.data, host: base }
    }
    if (result.aborted) return result
    lastError = result.error
  }
  return { ok: false, error: lastError || 'Unreachable' }
}

function cacheGet (key, force) {
  if (force) return null
  const entry = responseCache.get(key)
  if (!entry) return null
  if (entry.expires <= Date.now()) {
    responseCache.delete(key)
    return null
  }
  return entry.result
}

function cacheSet (key, ttl, result) {
  if (!result?.ok) return
  responseCache.set(key, { expires: Date.now() + ttl, result })
}

async function cachedRequest (buildPath, ttl, {
  force = false,
  cache = true,
  ...options
} = {}) {
  const key = buildPath
  if (cache) {
    const hit = cacheGet(key, force)
    if (hit) return hit
    if (!force && !options.signal && inflight.has(key)) return inflight.get(key)
  }
  const work = (async () => {
    const hosts = options.hosts || await resolveNftTrackerHosts({ fetchImpl: options.fetchImpl, timeoutMs: options.timeoutMs })
    const result = await requestAcrossHosts(buildPath, { ...options, hosts })
    if (cache) cacheSet(key, ttl, result)
    return result
  })()
  if (cache && !options.signal) {
    inflight.set(key, work)
    work.then(() => {
      if (inflight.get(key) === work) inflight.delete(key)
    })
  }
  return work
}

/** GET /nfts — registered NFT collection types (`id` is the type id). */
export async function fetchNftTypes ({ count = 1000, lastId, ...options } = {}) {
  const path = withQuery('/nfts', { count: clampCount(count, 1000), last_id: lastId })
  return cachedRequest(path, NFT_TRACKER_TTL.types, {
    ...options,
    validate: isObjectArray
  })
}

/** GET /nfts/:creator/:symbol — instances held by an account. */
export async function fetchNftInstances (creator, symbol, { count = 100, lastId, holder, tags, ...options } = {}) {
  if (!creator || !symbol) return { ok: false, error: 'Missing collection' }
  const tagPath = encodeNftTagFilter(tags)
  const path = withQuery(
    '/nfts/' + encodeURIComponent(creator) + '/' + encodeURIComponent(symbol) + (tagPath ? '/' + tagPath : ''),
    {
      count: clampCount(count, 100),
      last_id: lastId,
      holder
    }
  )
  return cachedRequest(path, NFT_TRACKER_TTL.instances, {
    ...options,
    validate: isObjectArray
  })
}

/** GET /nfts/by-trx/:txid — instances touched by one transaction. */
export async function fetchNftInstancesByTrx (trxId, options = {}) {
  if (!isValidNftTrxId(trxId)) return { ok: false, error: 'Invalid transaction ID' }
  return cachedRequest('/nfts/by-trx/' + trxId.toLowerCase(), NFT_TRACKER_TTL.trxInstances, {
    ...options,
    validate: isObjectArray
  })
}

/** GET /trx/:txid/results — per-operation indexing results for a transaction. */
export async function fetchNftTrxResults (trxId, options = {}) {
  if (!isValidNftTrxId(trxId)) return { ok: false, error: 'Invalid transaction ID' }
  return cachedRequest('/trx/' + trxId.toLowerCase() + '/results', NFT_TRACKER_TTL.trxResults, {
    ...options,
    validate: isObjectArray
  })
}

/** GET /version — tracker build identifier. */
export async function fetchNftVersion (options = {}) {
  return cachedRequest('/version', NFT_TRACKER_TTL.version, {
    ...options,
    validate: value => typeof value === 'string' || typeof value === 'number'
  })
}

/** GET /sync-status — last block indexed by the tracker. */
export async function fetchNftSyncStatus (options = {}) {
  return cachedRequest('/sync-status', NFT_TRACKER_TTL.sync, {
    ...options,
    validate: value => isObject(value) && Number.isFinite(Number(value.last_block_num))
  })
}

/**
 * Clear cached responses and host resolution. Also resets the older
 * single-value caches; tests use this between cases.
 */
export function resetNftTrackerCache () {
  responseCache.clear()
  inflight.clear()
}

export function resetNftTrackerHosts () {
  hostCache = null
}
