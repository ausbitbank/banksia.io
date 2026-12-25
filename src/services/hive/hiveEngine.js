import { DEFAULT_HIVE_ENGINE_NODE, HIVE_ENGINE_NODES } from './hiveNodes'
import { loadNodePrefs } from '../nodeHistory'
import { readStoredSettings } from '../userSettings'
import { pickFastestHealthy } from '../network'
import { hiveEngineOperation, parseAssetAmount } from '../signingInputs'

let client = null
let clientUrl = null
let nodeOverride = ''

export const HIVE_ENGINE_PROBE_TIMEOUT_MS = 4000

// Hive-Engine's HIVE peg: main-chain HIVE is sent to the pegged account with a
// Hive-Engine memo, and SWAP.HIVE is returned by custom_json against the
// `hivepegged` contract. The contract charges 0.75% (minimum 0.001) in both
// directions and rejects withdrawals below 0.002.
export const HIVE_PEGGED_ACCOUNT = 'honey-swap'
export const HIVE_PEGGED_CONTRACT = 'hivepegged'
export const HIVE_PEGGED_MIN_AMOUNT = 0.002
export const HIVE_PEGGED_FEE_RATE = 0.0075
export const HIVE_PEGGED_MIN_FEE = 0.001
const HIVE_PEGGED_DECIMALS = 3

// The contract currently responds to `buy` with "deposits paused". Keep the
// quote maths for display, but never build a wrap transfer while paused.
// Unwraps remain available.
export const HIVE_PEGGED_DEPOSITS_PAUSED = true

function formatHivePegMills (mills) {
  return (mills / 1000).toFixed(HIVE_PEGGED_DECIMALS)
}

function hivePegFeeMills (mills) {
  // Mirror the contract's BigNumber.toFixed(3) fee with the 0.001 minimum.
  return Math.max(Math.round(HIVE_PEGGED_MIN_FEE * 1000), Math.round(mills * HIVE_PEGGED_FEE_RATE))
}

/**
 * Quote a HIVE -> SWAP.HIVE wrap or SWAP.HIVE -> HIVE unwrap. All amounts are
 * fixed to 3 decimals because the Hive-Engine contract rejects finer precision.
 */
export function hivePegQuote ({ direction = 'wrap', amount, balance = null } = {}) {
  const side = direction === 'unwrap' ? 'unwrap' : 'wrap'
  const text = String(amount ?? '').trim()
  const max = balance === null || balance === undefined || balance === ''
    ? null
    : Number(balance)
  if (!/^\d+(\.\d+)?$/.test(text) || !(Number(text) > 0)) {
    return { valid: false, reason: 'invalid', direction: side, amount: '', fee: '', receive: '' }
  }
  const fixed = parseAssetAmount(text, { precision: HIVE_PEGGED_DECIMALS })
  const mills = fixed ? Math.round(Number(fixed) * 1000) : 0
  if (!fixed || mills < HIVE_PEGGED_MIN_AMOUNT * 1000) {
    return { valid: false, reason: 'minimum', direction: side, amount: fixed || '', fee: '', receive: '' }
  }
  // parseAssetAmount floors to the requested precision; a peg operation must
  // not silently wrap/unwrap less than the amount the user typed.
  if (Number(text) > Number(fixed) + 1e-12) {
    return { valid: false, reason: 'precision', direction: side, amount: fixed, fee: '', receive: '' }
  }
  if (Number.isFinite(max) && Number(fixed) > max + 1e-9) {
    return { valid: false, reason: 'insufficient', direction: side, amount: fixed, fee: '', receive: '' }
  }
  const feeMills = hivePegFeeMills(mills)
  const receiveMills = Math.max(0, mills - feeMills)
  const valid = receiveMills > 0
  return {
    valid,
    reason: valid ? '' : 'minimum',
    direction: side,
    amount: fixed,
    fee: formatHivePegMills(feeMills),
    receive: formatHivePegMills(receiveMills),
    amountNumber: Number(fixed),
    feeNumber: feeMills / 1000,
    receiveNumber: receiveMills / 1000
  }
}

export function hiveWrapMemo () {
  return JSON.stringify({
    id: 'ssc-mainnet-hive',
    json: {
      contractName: HIVE_PEGGED_CONTRACT,
      contractAction: 'buy',
      contractPayload: {}
    }
  })
}

/** Native Hive `transfer` to honey-swap, signed with the active key. */
export function buildHiveWrapOperation (account, amount, { balance = null } = {}) {
  if (HIVE_PEGGED_DEPOSITS_PAUSED) return null
  const quote = hivePegQuote({ direction: 'wrap', amount, balance })
  if (!quote.valid || !account) return null
  return ['transfer', {
    from: String(account),
    to: HIVE_PEGGED_ACCOUNT,
    amount: quote.amount + ' HIVE',
    memo: hiveWrapMemo()
  }]
}

/** Hive-Engine `hivepegged` withdraw custom_json, signed with the active key. */
export function buildHiveUnwrapOperation (account, amount, { balance = null } = {}) {
  const quote = hivePegQuote({ direction: 'unwrap', amount, balance })
  if (!quote.valid || !account) return null
  return hiveEngineOperation(account, HIVE_PEGGED_CONTRACT, 'withdraw', { quantity: quote.amount })
}

// Hive-Engine rate-limits bursts with responses that lack CORS headers, which
// browsers surface as CORS errors. Keep request concurrency low and retry
// against the shared public roster unless the user disabled auto-failover.
const REQUEST_TIMEOUT_MS = 15000

function normalizeBase (url) {
  return String(url).replace(/\/+$/, '')
}

function createTransport (baseUrl) {
  const primary = normalizeBase(baseUrl)
  const roster = [...new Set([primary, ...HIVE_ENGINE_NODES.map(normalizeBase)])]
  const queue = []
  let active = 0
  let stickyHost = null
  const MAX_CONCURRENT = 2

  function pump () {
    while (active < MAX_CONCURRENT && queue.length > 0) {
      const job = queue.shift()
      active++
      job().finally(() => {
        active--
        pump()
      })
    }
  }

  function schedule (job) {
    return new Promise((resolve, reject) => {
      queue.push(() => job().then(resolve, reject))
      pump()
    })
  }

  function attempts () {
    // Auto-failover is opt-out: a configured node going down must not make the
    // app look offline unless the user disabled it in node preferences.
    if (loadNodePrefs().autoFailover === false) return [primary]
    // Pin requests to the last host that worked so a view does not read from
    // different nodes while failing over.
    if (stickyHost && roster.includes(stickyHost)) {
      return [stickyHost, ...roster.filter(host => host !== stickyHost)]
    }
    return roster
  }

  async function post (endpoint, body) {
    const path = String(endpoint).replace(/^\/+/, '')
    return schedule(async () => {
      const bases = attempts()
      let lastError
      for (let attempt = 0; attempt < bases.length; attempt++) {
        const base = bases[attempt]
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
        try {
          const res = await fetch(`${base}/${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal
          })
          if (!res.ok) throw new Error(`Hive-Engine HTTP ${res.status}`)
          const json = await res.json()
          if (json && json.error) {
            const error = new Error(json.error.message || 'Hive-Engine request failed')
            // JSON-RPC errors are deterministic (bad query/contract); retrying
            // another node can only hide the real error.
            error.rpc = true
            throw error
          }
          stickyHost = base
          return json
        } catch (error) {
          lastError = error
          if (error?.rpc) throw error
          if (attempt < bases.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)))
          }
        } finally {
          clearTimeout(timer)
        }
      }
      throw lastError
    })
  }

  return { post }
}

function createClient (baseUrl) {
  const transport = createTransport(baseUrl)
  let id = 1

  return {
    find (contract, table, query, limit = 1000, offset = 0, indexes = []) {
      const request = {
        jsonrpc: '2.0',
        id: id++,
        method: 'find',
        params: {
          contract,
          table,
          query,
          limit,
          offset,
          indexes
        }
      }

      return transport.post('contracts', request).then(json => {
        const result = json && json.result
        return Array.isArray(result) ? result : []
      })
    }
  }
}

function probeErrorMessage (error) {
  return error?.name === 'AbortError' ? 'Timed out' : (error?.message || 'Unreachable')
}

/**
 * Hive-Engine exposes a small status document at the root of every RPC host.
 * It is much cheaper than a contract query and includes both the sidechain head
 * and the Hive block the node has parsed.
 */
export async function probeHiveEngineNode (url, timeoutMs = HIVE_ENGINE_PROBE_TIMEOUT_MS) {
  const base = String(url || '').trim().replace(/\/+$/, '')
  if (!base) return { url, ok: false, latency: Infinity, error: 'No node URL' }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const started = Date.now()

  try {
    const response = await fetch(base + '/', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })
    const latency = Date.now() - started
    if (!response.ok) return { url: base, ok: false, latency, error: 'HTTP ' + response.status }

    const data = await response.json()
    const head = Number(data?.lastBlockNumber)
    if (!Number.isFinite(head) || head <= 0) {
      return { url: base, ok: false, answered: true, latency, error: 'Invalid status response' }
    }

    return {
      url: base,
      ok: true,
      latency,
      head,
      hiveHead: Number(data?.lastBlockRefHiveBlockNumber) || null,
      lastParsedHiveBlock: Number(data?.lastParsedHiveBlockNumber) || null,
      version: data?.SSCnodeVersion || null,
      chainId: data?.chainId || null,
      lightNode: Boolean(data?.lightNode),
      disabledMethods: data?.disabledMethods || null,
      lastVerifiedBlock: Number(data?.lastVerifiedBlockNumber) || null
    }
  } catch (error) {
    return {
      url: base,
      ok: false,
      latency: Date.now() - started,
      error: probeErrorMessage(error)
    }
  } finally {
    clearTimeout(timer)
  }
}

export const HIVE_ENGINE_MIN_VERSION = '1.1.6'

export function parseHiveEngineVersion (version) {
  const match = String(version || '').match(/(\d+)\.(\d+)\.(\d+)/)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function isHiveEngineVersionCurrent (version, minimum = HIVE_ENGINE_MIN_VERSION) {
  const current = parseHiveEngineVersion(version)
  const floor = parseHiveEngineVersion(minimum)
  if (!current || !floor) return false
  for (let index = 0; index < 3; index++) {
    if (current[index] !== floor[index]) return current[index] > floor[index]
  }
  return true
}

export function isHiveEngineProbeUsable (probe, { minimumVersion = HIVE_ENGINE_MIN_VERSION } = {}) {
  return Boolean(probe?.ok) &&
    probe.chainId === 'mainnet-hive' &&
    probe.lightNode !== true &&
    isHiveEngineVersionCurrent(probe.version, minimumVersion)
}

/** Add head lag relative to the best node in the same probe batch. */
export function withHiveEngineHeadLag (probes) {
  const list = Array.isArray(probes) ? probes : []
  const bestHead = list.reduce((best, probe) => {
    return probe?.ok ? Math.max(best, Number(probe.head) || 0) : best
  }, 0)
  const bestHiveHead = list.reduce((best, probe) => {
    return probe?.ok ? Math.max(best, Number(probe.hiveHead) || 0) : best
  }, 0)
  return list.map(probe => {
    if (!probe?.ok) return { ...probe, lag: null }
    const head = Number(probe.head) || 0
    const hiveHead = Number(probe.hiveHead) || 0
    return {
      ...probe,
      lag: Math.max(
        bestHead > 0 ? Math.max(0, bestHead - head) : 0,
        bestHiveHead > 0 && hiveHead > 0 ? Math.max(0, bestHiveHead - hiveHead) : 0
      )
    }
  })
}

function fastestUsableHiveEngineNode (probes) {
  return pickFastestHealthy(withHiveEngineHeadLag(probes).filter(isHiveEngineProbeUsable))
}

/**
 * Pick a usable Hive-Engine primary node. The configured node wins when it is
 * on mainnet, not a light node, current and healthy; otherwise the fastest
 * healthy candidate is returned. All probes run in parallel.
 */
export async function selectHiveEngineNode (configuredUrl, timeoutMs = HIVE_ENGINE_PROBE_TIMEOUT_MS) {
  const configured = configuredUrl || DEFAULT_HIVE_ENGINE_NODE
  const candidates = [...new Set([configured, ...HIVE_ENGINE_NODES].filter(Boolean))]
  const probes = await Promise.all(candidates.map(url => probeHiveEngineNode(url, timeoutMs)))
  const configuredProbe = probes.find(probe => probe.url === configured.replace(/\/+$/, ''))
  if (isHiveEngineProbeUsable(configuredProbe)) return configuredProbe.url
  return fastestUsableHiveEngineNode(probes)?.url || configured
}

/** Probe a list of nodes and return the fastest usable one, or null. */
export async function pickFastestHiveEngineNode (urls = HIVE_ENGINE_NODES, timeoutMs = HIVE_ENGINE_PROBE_TIMEOUT_MS) {
  const candidates = [...new Set((Array.isArray(urls) ? urls : []).filter(Boolean))]
  if (!candidates.length) return null
  const probes = await Promise.all(candidates.map(url => probeHiveEngineNode(url, timeoutMs)))
  return fastestUsableHiveEngineNode(probes)?.url || null
}

/** Runtime-only node override; cleared so stored settings can win again. */
export function setHiveEngineNode (url) {
  nodeOverride = String(url || '').trim().replace(/\/+$/, '')
}

export function getHiveEngine () {
  const url = nodeOverride || readStoredSettings()?.heApiNode || DEFAULT_HIVE_ENGINE_NODE
  if (!client || clientUrl !== url) {
    client = createClient(url)
    clientUrl = url
  }
  return client
}

export const HIVE_ENGINE_HISTORY_HOSTS = [
  'https://history.hive-engine.com'
]
export const HIVE_ENGINE_HISTORY_TIMEOUT_MS = 15000

/**
 * Fetch an account's Hive-Engine history. The history service is separate from
 * the RPC hosts and can stall, so keep its own timeout and encode the account.
 */
export async function fetchHiveEngineHistory (account, { limit = 250, timeoutMs = HIVE_ENGINE_HISTORY_TIMEOUT_MS } = {}) {
  const user = String(account || '').trim()
  if (!user) return []
  const query = [
    'account=' + encodeURIComponent(user),
    'limit=' + encodeURIComponent(String(limit)),
    'offset=0',
    'type=user'
  ].join('&')
  let lastError
  for (const host of HIVE_ENGINE_HISTORY_HOSTS) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(host.replace(/\/+$/, '') + '/accountHistory?' + query, { signal: controller.signal })
      if (!response.ok) throw new Error('Hive-Engine history HTTP ' + response.status)
      const data = await response.json()
      return Array.isArray(data) ? data : []
    } catch (error) {
      lastError = error
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError || new Error('Hive-Engine history unavailable')
}
