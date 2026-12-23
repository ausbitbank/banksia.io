// Zero-dependency, read-only HTTP gateway around the Hive Query Studio layer.
//
// The gateway never proxies arbitrary URLs, never accepts writes and never
// reads cookies or request bodies. Query parameters are normalised by
// queryStudio's strict validator before a fixed allowlisted upstream RPC /
// HAFBE request can run.

import http from 'node:http'
import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import { pathToFileURL } from 'node:url'
import {
  DEFAULT_HAFBE_ORIGIN,
  DEFAULT_QUERY_ORIGIN,
  QUERY_DEFAULT_TIMEOUT_MS,
  QUERY_MAX_TIMEOUT_MS,
  QueryValidationError,
  createQueryCache,
  executeQuery as defaultExecuteQuery,
  normalizeQuery
} from '../../src/services/query/queryStudio.js'

const QUERY_PARAM_KEYS = new Set([
  'entity',
  'limit',
  'cursor',
  'author',
  'permlink',
  'tag',
  'community',
  'query',
  'sort',
  'status',
  'name',
  'number'
])
const MAX_RATE_LIMIT_KEYS = 10000
const GATEWAY_CACHE_TTL_MS = 30000
const GATEWAY_CACHE_MAX_ENTRIES = 500
const CACHE_CONTROL_SUCCESS = 'public, max-age=30, stale-while-revalidate=30'
const CACHE_CONTROL_ERROR = 'no-store'

class GatewayHttpError extends Error {
  constructor (status, code, message) {
    super(message)
    this.name = 'GatewayHttpError'
    this.status = status
    this.code = code
  }
}

function isPlainObject (value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function normalizePositiveNumber (value, fallback, name, max = null) {
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive number`)
  }
  const rounded = Math.max(1, Math.round(value))
  return max === null ? rounded : Math.min(rounded, max)
}

function normalizeIp (value) {
  if (typeof value !== 'string') return null
  let normalized = value.trim().toLowerCase()
  if (!normalized || normalized.length > 64) return null
  const zoneIndex = normalized.indexOf('%')
  if (zoneIndex !== -1) normalized = normalized.slice(0, zoneIndex)
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7)
    if (isIP(mapped) === 4) normalized = mapped
  }
  return isIP(normalized) ? normalized : null
}

function normalizeTrustProxy (value) {
  if (value === undefined || value === null || value === false) return null
  if (value === true) return true
  const entries = Array.isArray(value) ? value : (typeof value === 'string' ? value.split(',') : null)
  if (!entries) throw new TypeError('trustProxy must be false, true, or an IP allowlist')
  const allowlist = new Set()
  for (const entry of entries) {
    if (typeof entry !== 'string') throw new TypeError('trustProxy allowlist entries must be strings')
    const trimmed = entry.trim()
    if (!trimmed) continue
    const normalized = normalizeIp(trimmed)
    if (!normalized) throw new RangeError(`trustProxy allowlist contains an invalid IP address: ${trimmed.slice(0, 64)}`)
    allowlist.add(normalized)
  }
  return allowlist.size ? allowlist : null
}

function normalizeConfig (deps) {
  if (!isPlainObject(deps)) throw new TypeError('Gateway dependencies must be an object')
  const execute = deps.executeQuery === undefined ? defaultExecuteQuery : deps.executeQuery
  if (typeof execute !== 'function') throw new TypeError('executeQuery must be a function')
  const now = deps.now === undefined ? () => Date.now() : deps.now
  if (typeof now !== 'function') throw new TypeError('now must be a function')
  const trustProxy = normalizeTrustProxy(deps.trustProxy)
  let rateLimit = null
  if (deps.rateLimit !== false && deps.rateLimit !== null) {
    const input = deps.rateLimit === undefined ? {} : deps.rateLimit
    if (!isPlainObject(input)) throw new TypeError('rateLimit must be an object or false')
    const windowMs = normalizePositiveNumber(input.windowMs, 60000, 'rateLimit.windowMs')
    const max = input.max === undefined ? 60 : input.max
    if (!Number.isInteger(max) || max < 1) throw new RangeError('rateLimit.max must be a positive integer')
    rateLimit = { windowMs, max }
  }
  let cache = deps.cache
  if (cache === undefined) {
    cache = createQueryCache({ ttlMs: GATEWAY_CACHE_TTL_MS, maxEntries: GATEWAY_CACHE_MAX_ENTRIES, now })
  }
  if (cache !== null && (typeof cache !== 'object' || typeof cache.get !== 'function' || typeof cache.set !== 'function')) {
    throw new TypeError('cache must provide get() and set() or be null')
  }
  return {
    executeQuery: execute,
    cache,
    now,
    logger: deps.logger || null,
    origin: deps.origin || DEFAULT_QUERY_ORIGIN,
    hafbeOrigin: deps.hafbeOrigin || DEFAULT_HAFBE_ORIGIN,
    timeoutMs: normalizePositiveNumber(deps.timeoutMs, QUERY_DEFAULT_TIMEOUT_MS, 'timeoutMs', QUERY_MAX_TIMEOUT_MS),
    rateLimit,
    trustProxy
  }
}

function baseHeaders () {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    'access-control-allow-headers': 'If-None-Match, Accept',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer'
  }
}

function sendJson (res, status, payload, { headers = {}, head = false, cacheControl = CACHE_CONTROL_ERROR } = {}) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.writeHead(status, {
    ...baseHeaders(),
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': cacheControl,
    ...headers
  })
  if (head) res.end()
  else res.end(body)
}

function sendJsonText (res, status, body, { headers = {}, head = false, cacheControl = CACHE_CONTROL_ERROR } = {}) {
  const buffer = Buffer.from(body, 'utf8')
  res.writeHead(status, {
    ...baseHeaders(),
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(buffer.length),
    'cache-control': cacheControl,
    ...headers
  })
  if (head) res.end()
  else res.end(buffer)
}

function sendEmpty (res, status, headers = {}) {
  res.writeHead(status, { ...baseHeaders(), ...headers })
  res.end()
}

function errorPayload (code, message) {
  return { error: { code, message } }
}

function clientIp (req, trustProxy) {
  const socketIp = normalizeIp(req?.socket?.remoteAddress) ||
    normalizeIp(req?.connection?.remoteAddress) ||
    'unknown'
  if (!trustProxy) return socketIp
  if (trustProxy !== true && !trustProxy.has(socketIp)) return socketIp
  const header = req?.headers?.['x-real-ip']
  if (Array.isArray(header) ? header.length !== 1 : typeof header !== 'string') return socketIp
  const forwarded = normalizeIp(Array.isArray(header) ? header[0] : header)
  return forwarded || socketIp
}

function createRateLimiter ({ windowMs, max, now }) {
  const buckets = new Map()
  return function check (ip) {
    const at = now()
    if (buckets.size >= MAX_RATE_LIMIT_KEYS) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= at) buckets.delete(key)
      }
      while (buckets.size >= MAX_RATE_LIMIT_KEYS) {
        const oldest = buckets.keys().next().value
        if (oldest === undefined) break
        buckets.delete(oldest)
      }
    }
    let bucket = buckets.get(ip)
    if (!bucket || bucket.resetAt <= at) {
      bucket = { count: 0, resetAt: at + windowMs }
      buckets.set(ip, bucket)
    }
    bucket.count += 1
    if (bucket.count > max) {
      return {
        allowed: false,
        retryAfter: Math.max(1, Math.ceil((bucket.resetAt - at) / 1000)),
        resetAt: bucket.resetAt
      }
    }
    return { allowed: true, remaining: Math.max(0, max - bucket.count), resetAt: bucket.resetAt }
  }
}

function decodeSegment (segment) {
  if (!segment) throw new QueryValidationError('Missing path parameter')
  try {
    return decodeURIComponent(segment)
  } catch {
    throw new QueryValidationError('Invalid URL encoding in path')
  }
}

function matchRoute (pathname) {
  const path = pathname.replace(/\/+$/, '') || '/'
  const fixed = {
    '/api/v1/health': { kind: 'health' },
    '/api/v1/query': { kind: 'query' },
    '/api/v1/posts': { kind: 'entity', entity: 'posts' },
    '/api/v1/accounts': { kind: 'entity', entity: 'accounts' },
    '/api/v1/communities': { kind: 'entity', entity: 'communities' },
    '/api/v1/proposals': { kind: 'entity', entity: 'proposals' },
    '/api/v1/witnesses': { kind: 'entity', entity: 'witnesses' },
    '/api/v1/network': { kind: 'entity', entity: 'network' },
    '/api/v1/block': { kind: 'entity', entity: 'block' }
  }[path]
  if (fixed) return fixed
  const segments = path.split('/').filter((segment, index) => !(index === 0 && segment === ''))
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'v1') {
    const resource = segments[2]
    const rawValue = segments[3]
    if (resource === 'accounts') {
      return { kind: 'path', entity: 'account', field: 'name', value: decodeSegment(rawValue) }
    }
    if (resource === 'communities') {
      return { kind: 'path', entity: 'community', field: 'name', value: decodeSegment(rawValue) }
    }
    if (resource === 'block' || resource === 'blocks') {
      return { kind: 'path', entity: 'block', field: 'number', value: decodeSegment(rawValue) }
    }
  }
  return null
}

function queryFromParams (searchParams, route) {
  const entityOverride = route.kind === 'entity' ? route.entity : (route.kind === 'path' ? route.entity : null)
  const pathField = route.kind === 'path' ? route.field : null
  const filters = {}
  let entity = entityOverride
  let limit
  let cursor
  const seen = new Set()
  for (const [key, value] of searchParams.entries()) {
    if (seen.has(key)) throw new QueryValidationError(`Duplicate query parameter "${key}"`)
    seen.add(key)
    if (!QUERY_PARAM_KEYS.has(key)) throw new QueryValidationError(`Unknown query parameter "${key}"`)
    if (key === 'entity') {
      if (entityOverride) throw new QueryValidationError('Parameter "entity" is not allowed on this route')
      entity = value
      continue
    }
    if (key === 'limit') {
      limit = value
      continue
    }
    if (key === 'cursor') {
      cursor = value
      continue
    }
    if (pathField && key === pathField) {
      throw new QueryValidationError(`Parameter "${key}" conflicts with the path`)
    }
    filters[key] = value
  }
  if (!entity) throw new QueryValidationError('Query parameter "entity" is required')
  if (route.kind === 'path') filters[pathField] = route.value
  const input = { entity, filters }
  if (limit !== undefined) input.limit = limit
  if (cursor !== undefined) input.cursor = cursor
  return normalizeQuery(input)
}

function withDeadline (promise, timeoutMs) {
  let timer = null
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Query gateway deadline exceeded')), timeoutMs)
  })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}

async function runGatewayQuery (config, query) {
  const deadlineMs = Math.min(QUERY_MAX_TIMEOUT_MS, config.timeoutMs * 2)
  let result
  try {
    result = await withDeadline(
      Promise.resolve().then(() => config.executeQuery(query, {
        cache: config.cache,
        timeoutMs: config.timeoutMs,
        origin: config.origin,
        hafbeOrigin: config.hafbeOrigin
      })),
      deadlineMs
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error'
    config.logger?.warn?.(`[query-gateway] upstream query failed: ${message}`)
    throw new GatewayHttpError(502, 'upstream_error', 'Query source unavailable.')
  }
  if (!isPlainObject(result) || !Array.isArray(result.rows)) {
    config.logger?.warn?.('[query-gateway] upstream query returned an invalid result')
    throw new GatewayHttpError(502, 'upstream_error', 'Query source unavailable.')
  }
  return result
}

function normalizeEtag (upstreamEtag, stableRepresentation) {
  if (typeof upstreamEtag === 'string') {
    const trimmed = upstreamEtag.trim()
    if (/^(?:W\/)?"[^"\r\n]{1,128}"$/.test(trimmed)) return trimmed
    if (/^[A-Za-z0-9._-]{1,128}$/.test(trimmed)) return `"${trimmed}"`
  }
  const hash = createHash('sha256')
    .update(JSON.stringify(stableRepresentation))
    .digest('hex')
    .slice(0, 32)
  return `"${hash}"`
}

function opaqueEtag (value) {
  return String(value || '').trim().replace(/^W\//, '').replace(/^"|"$/g, '')
}

function ifNoneMatchMatches (header, etag) {
  if (!header) return false
  const raw = Array.isArray(header) ? header.join(',') : String(header)
  const target = opaqueEtag(etag)
  return raw.split(',').some(candidate => {
    const trimmed = candidate.trim()
    return trimmed === '*' || opaqueEtag(trimmed) === target
  })
}

function buildGatewayPayload (entity, result) {
  const payload = {
    entity,
    rows: result.rows,
    count: result.rows.length,
    cursor: result.cursor || null,
    source: result.source || 'network',
    fetchedAt: typeof result.fetchedAt === 'string' ? result.fetchedAt : new Date().toISOString(),
    degraded: Boolean(result.degraded)
  }
  if (typeof result.warning === 'string' && result.warning) payload.warning = result.warning
  const etag = normalizeEtag(result.etag, {
    entity: payload.entity,
    rows: payload.rows,
    cursor: payload.cursor,
    degraded: payload.degraded,
    warning: payload.warning
  })
  payload.etag = etag
  return { payload, etag }
}

export function createGatewayHandler (deps = {}) {
  const config = normalizeConfig(deps)
  const checkRate = config.rateLimit ? createRateLimiter({ ...config.rateLimit, now: config.now }) : null

  return async function queryGatewayHandler (req, res) {
    const method = String(req?.method || 'GET').toUpperCase()
    const head = method === 'HEAD'
    try {
      if (method === 'OPTIONS') {
        sendEmpty(res, 204, { 'access-control-max-age': '600' })
        return
      }
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, errorPayload('method_not_allowed', 'Only GET, HEAD and OPTIONS are supported.'), {
          headers: { allow: 'GET, HEAD, OPTIONS' },
          head
        })
        return
      }
      if (checkRate) {
        const verdict = checkRate(clientIp(req, config.trustProxy))
        if (!verdict.allowed) {
          sendJson(res, 429, errorPayload('rate_limited', 'Too many requests. Try again later.'), {
            headers: { 'retry-after': String(verdict.retryAfter) },
            head
          })
          return
        }
      }
      let url
      try {
        url = new URL(req?.url || '/', 'http://query-gateway.local')
      } catch {
        throw new QueryValidationError('Invalid request URL')
      }
      const route = matchRoute(url.pathname)
      if (!route) {
        sendJson(res, 404, errorPayload('not_found', 'Unknown API route.'), { head })
        return
      }
      if (route.kind === 'health') {
        if ([...url.searchParams.keys()].length > 0) {
          throw new QueryValidationError('Health endpoint does not accept query parameters')
        }
        sendJson(res, 200, {
          ok: true,
          service: 'banksia-query-gateway',
          readOnly: true,
          check: 'liveness',
          upstream: 'not_checked'
        }, { head })
        return
      }
      const query = queryFromParams(url.searchParams, route)
      const result = await runGatewayQuery(config, query)
      const { payload, etag } = buildGatewayPayload(query.entity, result)
      const headers = {
        etag,
        'cache-control': CACHE_CONTROL_SUCCESS,
        'x-query-source': String(result.source || 'network').slice(0, 32)
      }
      if (result.degraded) headers['x-query-degraded'] = '1'
      if (ifNoneMatchMatches(req?.headers?.['if-none-match'], etag)) {
        sendEmpty(res, 304, {
          etag,
          'cache-control': CACHE_CONTROL_SUCCESS
        })
        return
      }
      sendJsonText(res, 200, JSON.stringify(payload), {
        headers,
        head,
        cacheControl: CACHE_CONTROL_SUCCESS
      })
    } catch (error) {
      if (error instanceof QueryValidationError) {
        sendJson(res, 400, errorPayload('invalid_query', error.message), { head })
        return
      }
      if (error instanceof GatewayHttpError) {
        sendJson(res, error.status, errorPayload(error.code, error.message), { head })
        return
      }
      config.logger?.error?.('[query-gateway] internal error')
      sendJson(res, 500, errorPayload('internal_error', 'Query gateway failed.'), { head })
    }
  }
}

export function startQueryGateway (options = {}) {
  if (!isPlainObject(options)) return Promise.reject(new TypeError('Gateway options must be an object'))
  const {
    port = Number(process.env.QUERY_GATEWAY_PORT || 8788),
    host = process.env.QUERY_GATEWAY_HOST || '127.0.0.1',
    trustProxy = process.env.QUERY_GATEWAY_TRUST_PROXY,
    ...handlerOptions
  } = options
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    return Promise.reject(new RangeError('port must be an integer from 0 to 65535'))
  }
  if (typeof host !== 'string' || !host.trim()) {
    return Promise.reject(new TypeError('host must be a non-empty string'))
  }
  const logger = handlerOptions.logger === undefined ? console : handlerOptions.logger
  return new Promise((resolve, reject) => {
    let handler
    try {
      handler = createGatewayHandler({ ...handlerOptions, trustProxy, logger })
    } catch (error) {
      reject(error)
      return
    }
    const server = http.createServer(handler)
    const onError = error => {
      server.removeListener('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.removeListener('error', onError)
      resolve(server)
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
}

const isMain = Boolean(process.argv[1]) && pathToFileURL(process.argv[1]).href === import.meta.url
if (isMain) {
  startQueryGateway()
    .then(server => {
      const address = server.address()
      const host = address && typeof address === 'object' ? address.address : '127.0.0.1'
      const port = address && typeof address === 'object' ? address.port : ''
      console.log(`Query Gateway listening on http://${host}:${port}`)
    })
    .catch(error => {
      console.error('Query Gateway failed to start:', error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    })
}
