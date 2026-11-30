// Minimal Hive RPC client for the custom-domain control plane.
//
// The service only needs public reads: account metadata, account history and
// the product post. It never signs, never asks for a key and never writes to
// chain. Keeping the client here avoids pulling the browser API cache into a
// server process.

const DEFAULT_RPCS = [
  'https://api.hive.blog',
  'https://api.openhive.network',
  'https://rpc.mahdiyari.info'
]

// `condenser_api.get_account_history` accepts two operation-filter bitmaps.
// Bit 2 is `transfer`; virtual operation 19 is `fill_recurrent_transfer`.
// Filtering server-side keeps unrelated votes/comments out of every page.
export const PAYMENT_FILTER_LOW = 2 ** 2
export const PAYMENT_FILTER_HIGH = 2 ** 19


function rpcList (value) {
  if (Array.isArray(value) && value.length) return value.filter(Boolean)
  if (typeof value === 'string' && value.trim()) {
    return value.split(',').map(item => item.trim()).filter(Boolean)
  }
  return DEFAULT_RPCS
}

function normaliseAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function parseJson (value, fallback) {
  if (value === undefined || value === null) return fallback
  if (typeof value === 'object') return value
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}

function rowIndex (row) {
  const index = Number(Array.isArray(row) ? row[0] : NaN)
  return Number.isInteger(index) ? index : null
}

export function createHiveClient ({
  rpcs = DEFAULT_RPCS,
  timeoutMs = 3000,
  fetchImpl = globalThis.fetch
} = {}) {
  const endpoints = rpcList(rpcs)
  let preferred = 0

  async function rpc (method, params = []) {
    if (typeof fetchImpl !== 'function') throw new Error('fetch is not available')
    const order = []
    for (let offset = 0; offset < endpoints.length; offset++) {
      order.push(endpoints[(preferred + offset) % endpoints.length])
    }
    let lastError = null
    for (const endpoint of order) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            'user-agent': 'banksia.io custom-domains (+https://banksia.io)'
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          signal: controller ? controller.signal : undefined
        })
        if (!response.ok) {
          lastError = new Error('Hive RPC ' + endpoint + ' returned ' + response.status)
          continue
        }
        const body = await response.json()
        if (body && body.error) {
          lastError = new Error(String(body.error.message || 'Hive RPC error'))
          continue
        }
        if (body && Object.prototype.hasOwnProperty.call(body, 'result')) {
          preferred = endpoints.indexOf(endpoint)
          return body.result
        }
        lastError = new Error('Hive RPC returned no result')
      } catch (error) {
        lastError = error
      } finally {
        if (timer) clearTimeout(timer)
      }
    }
    throw lastError || new Error('All Hive RPC endpoints failed')
  }

  async function fetchAccount (name) {
    const account = normaliseAccount(name)
    if (!account) return null
    const result = await rpc('condenser_api.get_accounts', [[account]])
    return Array.isArray(result) ? result[0] || null : null
  }

  async function fetchAccounts (names) {
    const unique = [...new Set((Array.isArray(names) ? names : []).map(normaliseAccount).filter(Boolean))]
    if (!unique.length) return []
    const result = await rpc('condenser_api.get_accounts', [unique])
    return Array.isArray(result) ? result : []
  }

  async function fetchPost (author, permlink) {
    const name = normaliseAccount(author)
    const slug = String(permlink || '').trim().toLowerCase()
    if (!name || !slug) return null
    const result = await rpc('bridge.get_post', { author: name, permlink: slug, observer: '' })
    return result && result.author ? result : null
  }

  /**
   * Fetch up to `pages * limit` account-history rows, newest first.
   *
   * `condenser_api.get_account_history` returns rows in index order for a
   * page. `from` is an inclusive history index; -1 starts at the newest row.
   * `filterOperations` asks the node to return only `transfer` and
   * `fill_recurrent_transfer`, which keeps a busy seller's votes and comments
   * out of every page.
   */
  async function fetchAccountHistory (account, {
    pages = 2,
    limit = 1000,
    firstLimit = 0,
    from = -1,
    filterOperations = false
  } = {}) {
    const name = normaliseAccount(account)
    if (!name) return []
    const pageCount = Math.max(1, Math.min(10, Number(pages) || 2))
    const fullPageSize = Math.max(1, Math.min(1000, Number(limit) || 1000))
    const firstPageSize = firstLimit
      ? Math.max(1, Math.min(1000, Number(firstLimit) || fullPageSize))
      : fullPageSize
    const rows = []
    const seen = new Set()
    let start = Number.isInteger(from) && from >= -1 ? from : -1
    for (let page = 0; page < pageCount; page++) {
      const pageSize = page === 0 ? firstPageSize : fullPageSize
      const params = filterOperations
        ? [name, start, pageSize, PAYMENT_FILTER_LOW, PAYMENT_FILTER_HIGH]
        : [name, start, pageSize]
      const batch = await rpc('condenser_api.get_account_history', params)
      if (!Array.isArray(batch) || batch.length === 0) break
      let lowest = null
      for (const row of batch) {
        const index = rowIndex(row)
        if (index === null || seen.has(index)) continue
        seen.add(index)
        rows.push(row)
        if (lowest === null || index < lowest) lowest = index
      }
      // Hive rejects a page whose start is smaller than limit-1. Once the
      // lowest returned index is below the page size, clamp the next start to
      // limit-1 so the final page still covers index 0..limit-1.
      if (lowest === null || lowest <= 0) break
      start = Math.max(lowest - 1, pageSize - 1)
    }
    return rows.sort((a, b) => (rowIndex(b) || 0) - (rowIndex(a) || 0))
  }

  /** Current head block, used to require confirmations before applying a payment. */
  async function fetchHeadBlock () {
    const result = await rpc('condenser_api.get_dynamic_global_properties', [])
    const head = Number(result && result.head_block_number)
    return Number.isInteger(head) && head > 0 ? head : 0
  }

  return {
    rpc,
    fetchAccount,
    fetchAccounts,
    fetchPost,
    fetchAccountHistory,
    fetchHeadBlock
  }
}

/** Convert a chain account's posting metadata into an object for readers. */
export function accountPostingMetadata (account) {
  if (!account || typeof account !== 'object') return {}
  return parseJson(account.posting_json_metadata, {})
}
