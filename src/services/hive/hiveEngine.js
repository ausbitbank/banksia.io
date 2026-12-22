import { DEFAULT_HIVE_ENGINE_NODE, HIVE_ENGINE_NODES } from './hiveNodes'
import { readStoredSettings } from '../userSettings'
import { pickFastestHealthy } from '../network'
import { hiveEngineOperation, parseAssetAmount } from '../signingInputs'

let client = null
let clientUrl = null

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
// against fallback hosts.
const FALLBACK_HOSTS = [
  'https://api.hive-engine.com/rpc',
  'https://herpc.dtools.dev',
  'https://api.primersion.com',
  'https://enginerpc.com'
]

const REQUEST_TIMEOUT_MS = 15000

function normalizeBase (url) {
  return String(url).replace(/\/+$/, '')
}

function createTransport (baseUrl) {
  const primary = normalizeBase(baseUrl)
  const bases = [primary, ...FALLBACK_HOSTS.filter(host => host !== primary)]
  const queue = []
  let active = 0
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

  async function post (endpoint, body) {
    const path = String(endpoint).replace(/^\/+/, '')
    return schedule(async () => {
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
            throw new Error(json.error.message || 'Hive-Engine request failed')
          }
          return json
        } catch (error) {
          lastError = error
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

/**
 * Pick a usable Hive-Engine primary node. The configured node wins when it is
 * healthy; otherwise the fastest healthy candidate is returned. All probes run
 * in parallel so a dead network delays startup by at most one timeout.
 */
export async function selectHiveEngineNode (configuredUrl, timeoutMs = HIVE_ENGINE_PROBE_TIMEOUT_MS) {
  const configured = configuredUrl || DEFAULT_HIVE_ENGINE_NODE
  const candidates = [...new Set([configured, ...HIVE_ENGINE_NODES].filter(Boolean))]
  const probes = await Promise.all(candidates.map(url => probeHiveEngineNode(url, timeoutMs)))
  const configuredProbe = probes.find(probe => probe.url === configured.replace(/\/+$/, ''))
  if (configuredProbe?.ok) return configuredProbe.url
  const fastest = pickFastestHealthy(probes)
  return fastest?.url || configured
}

export function getHiveEngine () {
  const url = readStoredSettings()?.heApiNode || DEFAULT_HIVE_ENGINE_NODE
  if (!client || clientUrl !== url) {
    client = createClient(url)
    clientUrl = url
  }
  return client
}
