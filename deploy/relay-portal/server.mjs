// Tokenised upload portal for the managed Banksia Vault relay.
//
// The portal only accepts an existing, unexpired token. It validates the
// encrypted bundle envelope and writes a request for the worker. It never sees
// the relay posting WIF and never writes relay config directly.

import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createTokenRecord,
  findRelayPayment,
  isAccount,
  isContainer,
  isPlainObject,
  isProduct,
  isToken,
  isV2BundleEnvelope,
  normalizeAccount,
  parseCompBlogs,
  estimateCapacity,
  openRelayBundle,
  readTenantStates,
  validateBundleEnvelope,
  writeFileAtomic
} from './lib.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const MAX_BODY = 1024 * 1024
const RATE_WINDOW_MS = 60 * 1000
const RATE_MAX = 30
const INDEX_PATH = join(ROOT, 'public', 'index.html')

function json (response, status, payload) {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY'
  })
  response.end(body)
}

function fail (response, status, message) {
  json(response, status, { ok: false, error: message })
}

function tokenPath (dataDir, token) {
  return join(dataDir, 'tokens', token + '.json')
}

async function loadToken (dataDir, token) {
  if (!isToken(token)) return null
  try {
    const raw = await readFile(tokenPath(dataDir, token), 'utf8')
    const record = JSON.parse(raw)
    if (!isPlainObject(record)) return null
    return record
  } catch {
    return null
  }
}

function tokenState (record) {
  if (!record) return 'missing'
  if (record.usedAt) return 'used'
  const expires = Date.parse(record.expiresAt || '')
  if (!Number.isFinite(expires) || expires <= Date.now()) return 'expired'
  return 'valid'
}

async function readBody (request) {
  const type = String(request.headers['content-type'] || '')
  if (!type.toLowerCase().includes('application/json')) throw new Error('Use application/json.')
  const declared = Number(request.headers['content-length'] || 0)
  if (declared > MAX_BODY) throw new Error('The upload is too large.')
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY) throw new Error('The upload is too large.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Error('The request body is not valid JSON.')
  }
}

function rateLimit (state, ip) {
  const now = Date.now()
  // Drop IDs with no hits inside the window so a long-lived portal process
  // does not retain every address it has ever seen.
  if (state.size > 10_000) {
    for (const [key, times] of state) {
      if (!times.some(time => now - time < RATE_WINDOW_MS)) state.delete(key)
    }
  }
  const hits = (state.get(ip) || []).filter(time => now - time < RATE_WINDOW_MS)
  if (hits.length >= RATE_MAX) return false
  hits.push(now)
  state.set(ip, hits)
  return true
}

function clientIp (request) {
  // nginx is the only peer that can reach the loopback-published portal and it
  // overwrites X-Real-IP with the socket address (after Cloudflare real-IP
  // restoration in the vhost). Never read CF-Connecting-IP here: a client that
  // reaches the origin directly can set that header and rotate it to evade the
  // rate limit. A missing X-Real-IP means a local/loopback test.
  const real = String(request.headers['x-real-ip'] || '').trim()
  if (real) return real
  return String(request.socket && request.socket.remoteAddress || '').replace(/^::ffff:/, '')
}

async function defaultFetchRelayHealth (url) {
  const health = await fetch(url + '/health', { signal: AbortSignal.timeout(2500) })
  const body = await health.json().catch(() => null)
  if (!body || typeof body !== 'object') return null
  return {
    ok: body.ok === true,
    version: String(body.version || ''),
    uptimeSeconds: Number(body.uptimeSeconds) || 0,
    relays: Array.isArray(body.relays) ? body.relays.length : (body.relayId ? 1 : 0),
    warnings: Array.isArray(body.warnings) ? body.warnings.slice(0, 8) : []
  }
}

async function defaultFetchCapacity (node, account) {
  const call = async (method, params) => {
    const response = await fetch(node, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) throw new Error('Hive returned HTTP ' + response.status)
    const body = await response.json()
    if (body?.error) throw new Error(body.error.message || 'Hive request failed')
    return body?.result
  }
  const [globals, accounts, rcRows, stats] = await Promise.all([
    call('condenser_api.get_dynamic_global_properties', []),
    call('condenser_api.get_accounts', [[account]]),
    call('rc_api.find_rc_accounts', { accounts: [account] }),
    call('rc_api.get_rc_stats', {})
  ])
  const row = (Array.isArray(accounts) && accounts[0]) || {}
  const owned = Number(String(row.vesting_shares || '').split(' ')[0]) || 0
  const received = Number(String(row.received_vesting_shares || '').split(' ')[0]) || 0
  const delegated = Number(String(row.delegated_vesting_shares || '').split(' ')[0]) || 0
  const vests = Math.max(0, owned + received - delegated)
  const fund = Number(String(globals?.total_vesting_fund_hive || '').split(' ')[0]) || 0
  const shares = Number(String(globals?.total_vesting_shares || '').split(' ')[0]) || 0
  const hp = vests && fund && shares ? vests * (fund / shares) : 0
  const rcList = Array.isArray(rcRows) ? rcRows : (Array.isArray(rcRows?.rc_accounts) ? rcRows.rc_accounts : [])
  const maxRc = Number((rcList[0] && rcList[0].max_rc) || 0)
  const commentCost = Number(stats?.rc_stats?.comment) || 0
  return {
    ...estimateCapacity({ maxRc, commentCost }),
    hp: Math.round(hp * 10) / 10
  }
}

async function defaultFetchAccount (node, account) {
  const response = await fetch(node, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'condenser_api.get_accounts',
      params: [[account]]
    }),
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error('Hive account lookup returned HTTP ' + response.status)
  const body = await response.json()
  if (body?.error) throw new Error(body.error.message || 'Hive account lookup failed')
  return Array.isArray(body?.result) ? body.result[0] || null : null
}

async function defaultFetchHistory (node, account, limit = 1000, start = -1) {
  const response = await fetch(node, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'condenser_api.get_account_history',
      params: [account, start, limit]
    }),
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error('Hive history returned HTTP ' + response.status)
  const body = await response.json()
  if (body?.error) throw new Error(body.error.message || 'Hive history failed')
  return Array.isArray(body?.result) ? body.result : []
}

export function createPortalServer ({
  dataDir = process.env.PORTAL_DATA_DIR || join(ROOT, 'data'),
  relayAccount = process.env.PORTAL_ACCOUNT || 'ausbit-relay',
  providerAccount = process.env.PORTAL_PROVIDER || 'ausbitbank',
  product = process.env.PORTAL_PRODUCT || 'ausbitbank/relay-service',
  minAmount = Number(process.env.PORTAL_MIN_AMOUNT) || 0,
  compBlogs = parseCompBlogs(process.env.PORTAL_COMP_BLOGS),
  historyPages = Number(process.env.PORTAL_HISTORY_PAGES) || 5,
  hiveNode = process.env.PORTAL_HIVE_NODE || 'https://api.hive.blog',
  origin = process.env.PORTAL_ORIGIN || 'https://relay.ausbit.dev',
  relayAdminUrl = process.env.PORTAL_RELAY_ADMIN_URL || 'http://relay:8789',
  maxTenants = Number(process.env.PORTAL_MAX_TENANTS) || 0,
  version = process.env.PORTAL_VERSION || '0.1.0',
  allowedOrigins = (process.env.PORTAL_ALLOWED_ORIGINS ||
    'https://banksia.io,https://www.banksia.io,http://localhost:8080,http://127.0.0.1:8080')
    .split(',').map(value => value.trim()).filter(Boolean),
  logger = console,
  fetchRelayHealth = defaultFetchRelayHealth,
  fetchCapacity = defaultFetchCapacity,
  fetchAccount = defaultFetchAccount,
  fetchHistory = defaultFetchHistory
} = {}) {
  const root = resolve(dataDir)
  const limits = new Map()
  const startedAt = Date.now()
  let statusCache = { at: 0, body: null }
  let capacityCache = { at: 0, account: '', body: null }

  const capacityFor = async () => {
    if (capacityCache.body && Date.now() - capacityCache.at < 60_000 && capacityCache.account === relayAccount) {
      return capacityCache.body
    }
    let capacity
    try {
      capacity = await fetchCapacity(hiveNode, relayAccount)
    } catch {
      capacity = null
    }
    const body = capacity || { maxTenants: 0, maxRc: 0, rcPerDay: 0, bulletinCost: 0 }
    if (maxTenants > 0) body.maxTenants = Math.min(body.maxTenants, maxTenants)
    capacityCache = { at: Date.now(), account: relayAccount, body }
    return body
  }

  return createServer(async (request, response) => {
    const ip = clientIp(request)
    try {
      const method = String(request.method || '').toUpperCase()
      const requestOrigin = String(request.headers.origin || '')
      if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
        // The Banksia app uploads bundles directly so a creator never has to
        // download a file and paste it back in. Tokens are the only credential.
        response.setHeader('access-control-allow-origin', requestOrigin)
        response.setHeader('vary', 'Origin')
        response.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS')
        response.setHeader('access-control-allow-headers', 'content-type')
        response.setHeader('access-control-max-age', '600')
      }
      if (method === 'OPTIONS') {
        response.writeHead(204)
        response.end()
        return
      }
      if (!rateLimit(limits, ip)) return fail(response, 429, 'Too many requests. Try again in a minute.')
      const url = new URL(request.url || '/', origin)

      if (method === 'GET' && (url.pathname === '/' || url.pathname.startsWith('/u/'))) {
        const html = await readFile(INDEX_PATH, 'utf8')
        response.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
          'x-frame-options': 'DENY',
          'strict-transport-security': 'max-age=31536000; includeSubDomains'
        })
        response.end(html)
        return
      }

      if (method === 'GET' && url.pathname === '/api/status') {
        if (Date.now() - statusCache.at < 10_000 && statusCache.body) {
          return json(response, 200, statusCache.body)
        }
        const states = await readTenantStates(root)
        const active = states.filter(state => state.status !== 'suspended').length
        const overdue = states.filter(state => state.status === 'overdue').length
        const suspended = states.filter(state => state.status === 'suspended').length
        const capacity = await capacityFor()
        let relay = null
        try {
          relay = await fetchRelayHealth(relayAdminUrl)
        } catch {
          // A status page must still answer when the relay is down.
        }
        const body = {
          ok: true,
          service: 'banksia-vault-relay-portal',
          version,
          provider: providerAccount,
          relayAccount,
          uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
          tenants: { total: states.length, active, overdue, suspended },
          capacity: {
            max: Math.max(0, capacity.maxTenants),
            used: active,
            hp: capacity.hp || 0,
            maxRc: capacity.maxRc || 0,
            rcPerDay: capacity.rcPerDay || 0,
            bulletinCost: capacity.bulletinCost || 0
          },
          relay,
          product,
          price: minAmount > 0 ? minAmount.toFixed(3) + ' HBD' : '',
          recurrenceHours: Number(process.env.PORTAL_RECURRENCE_HOURS) || 730,
          updatedAt: new Date().toISOString()
        }
        statusCache = { at: Date.now(), body }
        return json(response, 200, body)
      }

      if (method === 'GET' && url.pathname === '/api/health') {
        return json(response, 200, {
          ok: true,
          service: 'banksia-relay-portal',
          relayAccount,
          origin
        })
      }

      if (method === 'GET' && url.pathname.startsWith('/api/token/')) {
        const token = url.pathname.slice('/api/token/'.length)
        const record = await loadToken(root, token)
        const state = tokenState(record)
        if (state !== 'valid') return fail(response, state === 'used' ? 409 : 404, 'This upload link is ' + state + '.')
        return json(response, 200, {
          ok: true,
          blog: record.blog,
          product: record.product,
          expiresAt: record.expiresAt
        })
      }

      if (method === 'POST' && url.pathname === '/api/claim') {
        const body = await readBody(request)
        const blog = normalizeAccount(body && body.blog)
        if (!isAccount(blog)) return fail(response, 400, 'Enter your Hive account.')
        let payment = null
        if (Array.isArray(compBlogs) && compBlogs.includes(blog)) {
          payment = {
            txid: 'comp-' + blog,
            amount: 0,
            amountLabel: 'comped',
            timestamp: new Date().toISOString()
          }
        } else {
          let start = -1
          try {
            for (let page = 0; page < historyPages && !payment; page++) {
              const rows = await fetchHistory(hiveNode, providerAccount, 1000, start)
              if (!Array.isArray(rows) || !rows.length) break
              payment = findRelayPayment(rows, {
                provider: providerAccount,
                blog,
                product,
                minAmount
              })
              const first = Array.isArray(rows[0]) ? rows[0][0] : null
              if (!Number.isInteger(first) || first <= 0) break
              start = first - 1
            }
          } catch (error) {
            logger.error('relay portal claim history failed', { message: error?.message || 'history-failed' })
            return fail(response, 502, 'Could not check payments right now. Try again in a minute.')
          }
          if (!payment) return fail(response, 404, 'No relay payment found yet. If you just paid, wait a minute and try again.')
          if (!payment.txid) return fail(response, 502, 'The payment could not be identified. Contact your provider.')
        }
        let account
        try {
          account = await fetchAccount(hiveNode, blog)
        } catch {
          return fail(response, 502, 'Could not read your blog settings. Try again in a minute.')
        }
        let blogVault = null
        try {
          const meta = JSON.parse(account?.posting_json_metadata || '{}')
          blogVault = meta && meta['banksia.io'] && meta['banksia.io'].blog
            ? meta['banksia.io'].blog.vault
            : null
        } catch {
          blogVault = null
        }
        const blogProduct = blogVault && typeof blogVault.product === 'string'
          ? String(blogVault.product).trim().toLowerCase()
          : ''
        if (!blogVault || blogVault.enabled !== true || !isProduct(blogProduct)) {
          return fail(response, 409, 'Enable Vault and publish a membership product for your blog first.')
        }
        // The creator may use a custom hidden container. The relay must receive
        // it or it would publish bulletins where readers never look.
        const blogContainer = blogVault && isContainer(blogVault.container)
          ? String(blogVault.container).trim().toLowerCase()
          : 'banksia-vault'
        const capacity = await capacityFor()
        if (capacity.maxTenants > 0) {
          const states = await readTenantStates(root)
          const active = states.filter(state => state.status !== 'suspended').length
          const already = states.some(state => normalizeAccount(state.blog) === blog)
          if (!already && active >= capacity.maxTenants) {
            return fail(response, 409, 'This relay is at capacity right now. Try again after it adds resources.')
          }
        }
        const claimPath = join(root, 'claims', payment.txid + '.json')
        try {
          const existing = JSON.parse(await readFile(claimPath, 'utf8'))
          const record = existing && existing.token ? await loadToken(root, existing.token) : null
          if (record && tokenState(record) === 'valid') {
            // Reopening the page or retrying the request must not burn the link.
            return json(response, 200, {
              ok: true,
              blog,
              token: record.token,
              uploadUrl: origin + '/u/' + record.token,
              expiresAt: record.expiresAt
            })
          }
        } catch {
          // No claim yet.
        }
        const record = createTokenRecord({
          blog,
          product: blogProduct,
          relayAccount,
          container: blogContainer,
          hours: 24,
          claimTxid: payment.txid
        })
        if (!record) return fail(response, 400, 'The relay product is not configured.')
        await writeFileAtomic(tokenPath(root, record.token), JSON.stringify(record, null, 2), 0o600)
        await writeFileAtomic(claimPath, JSON.stringify({
          txid: payment.txid,
          token: record.token,
          blog,
          product: blogProduct,
          container: blogContainer,
          amount: payment.amountLabel,
          claimedAt: new Date().toISOString()
        }, null, 2), 0o600)
        logger.info('relay portal claim accepted', { blog, txid: payment.txid })
        return json(response, 200, {
          ok: true,
          blog,
          token: record.token,
          uploadUrl: origin + '/u/' + record.token,
          expiresAt: record.expiresAt
        })
      }

      if (method === 'POST' && url.pathname === '/api/upload') {
        const body = await readBody(request)
        if (!isPlainObject(body)) return fail(response, 400, 'The upload request is invalid.')
        const token = String(body.token || '')
        const record = await loadToken(root, token)
        const state = tokenState(record)
        if (state !== 'valid') return fail(response, state === 'used' ? 409 : 404, 'This upload link is ' + state + '.')
        if (normalizeAccount(record.relayAccount) !== normalizeAccount(relayAccount)) {
          return fail(response, 409, 'This upload link is for a different relay account.')
        }
        const bundle = body.bundle
        const problem = validateBundleEnvelope(bundle, {
          blog: record.blog,
          relayAccount: record.relayAccount
        })
        if (problem) return fail(response, 400, problem)
        const v2 = isV2BundleEnvelope(bundle)
        let passphrase = ''
        if (!v2) {
          passphrase = String(body.passphrase || '')
          if (passphrase.length < 12 || passphrase.length > 1024 || /[\r\n]/.test(passphrase)) {
            return fail(response, 400, 'Use the bundle passphrase (at least 12 characters).')
          }
          try {
            await openRelayBundle(bundle, passphrase)
          } catch (error) {
            return fail(response, 400, error?.message || 'The passphrase does not open this bundle.')
          }
        }

        const requestId = Date.now() + '-' + record.blog
        const inboxPath = join(root, 'inbox', requestId + '.json')
        await writeFileAtomic(inboxPath, JSON.stringify({
          blog: record.blog,
          product: record.product,
          container: record.container || 'banksia-vault',
          relayAccount: record.relayAccount,
          bundle,
          ...(v2 ? {} : { passphrase }),
          receivedAt: new Date().toISOString()
        }), 0o600)
        await writeFileAtomic(tokenPath(root, token), JSON.stringify({
          ...record,
          usedAt: new Date().toISOString(),
          requestId
        }), 0o600)
        logger.info('relay portal accepted upload', { blog: record.blog, requestId })
        return json(response, 200, { ok: true, blog: record.blog, requestId })
      }

      return fail(response, 404, 'Not found.')
    } catch (error) {
      logger.error('relay portal request failed', { message: error?.message || 'request-failed' })
      return fail(response, 400, error?.message || 'The request could not be processed.')
    }
  })
}

export async function ensurePortalDirs (dataDir) {
  await mkdir(join(dataDir, 'tokens'), { recursive: true, mode: 0o700 })
  await mkdir(join(dataDir, 'claims'), { recursive: true, mode: 0o700 })
  await mkdir(join(dataDir, 'inbox'), { recursive: true, mode: 0o700 })
  await mkdir(join(dataDir, 'inbox', 'failed'), { recursive: true, mode: 0o700 })
  await mkdir(join(dataDir, 'status'), { recursive: true, mode: 0o700 })
  await mkdir(join(dataDir, 'tenants'), { recursive: true, mode: 0o700 })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dataDir = process.env.PORTAL_DATA_DIR || join(ROOT, 'data')
  const port = Number(process.env.PORTAL_PORT || 8792)
  const host = process.env.PORTAL_HOST || '127.0.0.1'
  await ensurePortalDirs(dataDir)
  const server = createPortalServer({ dataDir })
  server.listen(port, host, () => {
    console.log('Banksia relay portal listening on http://' + host + ':' + port)
  })
}
