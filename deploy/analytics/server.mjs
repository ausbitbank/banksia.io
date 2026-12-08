#!/usr/bin/env node
// Banksia analytics service.
//
// Public API (127.0.0.1:8787, proxied by nginx at /api/analytics):
//   POST /api/analytics/collect
//   GET  /api/analytics/config
//   GET  /api/analytics/status?account=alice
//   GET  /api/analytics/summary?account=alice&days=30
//
// Admin API:
//   GET  /api/analytics/operator?days=30
//   POST /api/analytics/tick
//
// Client events only arrive after explicit consent. The server also tails the
// nginx JSON access logs as an operator-side baseline. It never stores raw IPs
// or sets a cookie.

import http from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { createConfig } from './config.mjs'
import { openAnalyticsDb } from './db.mjs'
import { createOperatorAuth } from './operatorAuth.mjs'
import { createAnalyticsService, AnalyticsServiceError } from './service.mjs'
import { createHiveClient } from '../custom-domains/hive.mjs'

const RATE_LIMIT = { windowMs: 60_000, max: 120 }

function clientIp (req) {
  const forwarded = String(req.headers['x-real-ip'] || '').trim()
  const address = forwarded || String(req.socket && req.socket.remoteAddress || '')
  return address.replace(/^::ffff:/, '')
}

function createRateLimiter ({ windowMs = RATE_LIMIT.windowMs, max = RATE_LIMIT.max } = {}) {
  const buckets = new Map()
  return function allow (key) {
    const at = Date.now()
    // Drop expired buckets once the map grows; otherwise every IP seen since
    // process start stays in memory forever.
    if (buckets.size > 10_000) {
      for (const [entryKey, entry] of buckets) {
        if (at - entry.start >= windowMs) buckets.delete(entryKey)
      }
    }
    const current = buckets.get(key)
    if (!current || at - current.start >= windowMs) {
      buckets.set(key, { start: at, count: 1 })
      return true
    }
    current.count++
    return current.count <= max
  }
}

function readBody (req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', chunk => {
      total += chunk.length
      if (total > limit) {
        reject(new AnalyticsServiceError(413, 'body_too_large', 'Event batch is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('error', reject)
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

async function readJson (req, limit) {
  const text = await readBody(req, limit)
  if (!text.trim()) return {}
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object')
    }
    return parsed
  } catch {
    throw new AnalyticsServiceError(400, 'invalid_json', 'Send a JSON event batch.')
  }
}

function sendJson (res, status, value) {
  const body = value === undefined ? '' : JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer'
  })
  res.end(body)
}

function safeEqual (actual, expected) {
  const a = Buffer.from(String(actual || ''))
  const b = Buffer.from(String(expected || ''))
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function bearerToken (req) {
  const header = String(req.headers.authorization || '')
  const match = header.match(/^Bearer[ \t]+(\S+)$/i)
  return match ? match[1] : ''
}

function isAdmin (req, token) {
  if (!token) return false
  return safeEqual(bearerToken(req), token)
}

export function createApiServer ({ config, service, logger }) {
  const allow = createRateLimiter()
  const allowCollect = createRateLimiter({ max: config.collectRateLimit || 240 })
  return http.createServer(async (req, res) => {
    const started = Date.now()
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    let status = 200
    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, { ok: true, service: 'banksia-analytics', plan: config.plan })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/analytics/config') {
        sendJson(res, 200, await service.config())
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/analytics/status') {
        if (!allow(clientIp(req))) {
          throw new AnalyticsServiceError(429, 'rate_limited', 'Too many requests. Try again shortly.')
        }
        const result = await service.status({ account: url.searchParams.get('account') || '' })
        sendJson(res, 200, { ok: true, ...result })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/analytics/summary') {
        if (!allow(clientIp(req))) {
          throw new AnalyticsServiceError(429, 'rate_limited', 'Too many requests. Try again shortly.')
        }
        const summary = await service.summary({
          account: url.searchParams.get('account') || '',
          days: url.searchParams.get('days') || ''
        })
        sendJson(res, 200, { ok: true, summary })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/analytics/collect') {
        if (!allowCollect(clientIp(req))) {
          throw new AnalyticsServiceError(429, 'rate_limited', 'Too many events. Try again shortly.')
        }
        const body = await readJson(req, config.collectBodyLimit || 32 * 1024)
        const result = await service.collect({
          body,
          ip: clientIp(req),
          ua: req.headers['user-agent'] || '',
          host: req.headers.host || '',
          country: req.headers['cf-ipcountry'] || ''
        })
        sendJson(res, 202, { ok: true, ...result })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/analytics/operator/challenge') {
        if (!allow(clientIp(req))) {
          throw new AnalyticsServiceError(429, 'rate_limited', 'Too many requests. Try again shortly.')
        }
        const result = service.operatorChallenge({
          account: url.searchParams.get('account') || ''
        })
        sendJson(res, 200, { ok: true, ...result })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/analytics/operator') {
        const token = bearerToken(req)
        const admin = isAdmin(req, config.adminToken)
        const session = admin ? null : service.operatorSession(token)
        if (!admin && !session) {
          throw new AnalyticsServiceError(403, 'forbidden', 'An operator signature or admin token is required.')
        }
        const result = await service.operator({ days: url.searchParams.get('days') || '' })
        sendJson(res, 200, { ok: true, operator: result, session })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/analytics/operator') {
        if (!allow(clientIp(req))) {
          throw new AnalyticsServiceError(429, 'rate_limited', 'Too many requests. Try again shortly.')
        }
        if (isAdmin(req, config.adminToken)) {
          const result = await service.operator({ days: url.searchParams.get('days') || '' })
          sendJson(res, 200, { ok: true, operator: result, session: null })
          return
        }
        const body = await readJson(req, 8 * 1024)
        const session = await service.verifyOperator({
          account: body.account,
          challenge: body.challenge,
          signature: body.signature
        })
        const result = await service.operator({ days: body.days || '' })
        sendJson(res, 200, { ok: true, operator: result, session })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/analytics/tick') {
        if (!isAdmin(req, config.adminToken)) {
          throw new AnalyticsServiceError(403, 'forbidden', 'Admin token required.')
        }
        const result = await service.tick()
        sendJson(res, 200, { ok: true, result })
        return
      }

      throw new AnalyticsServiceError(404, 'not_found', 'Not found.')
    } catch (error) {
      status = error instanceof AnalyticsServiceError ? error.status : 500
      if (status >= 500) {
        logger.error({ message: 'analytics API error', path: url.pathname, error: error && error.message })
      }
      sendJson(res, status, {
        ok: false,
        code: error instanceof AnalyticsServiceError ? error.code : 'internal',
        error: error instanceof AnalyticsServiceError
          ? error.message
          : 'The analytics service could not complete that request.'
      })
    } finally {
      logger.debug({
        message: 'request',
        method: req.method,
        path: url.pathname,
        status,
        ms: Date.now() - started
      })
    }
  })
}

async function main () {
  const config = createConfig(process.env)
  const logger = {
    debug: line => config.logLevel === 'debug' && console.log(JSON.stringify({ type: 'analytics-debug', ...line })),
    info: line => console.log(JSON.stringify({ type: 'analytics', at: new Date().toISOString(), ...line })),
    warn: line => console.warn(JSON.stringify({ type: 'analytics-warn', at: new Date().toISOString(), ...line })),
    error: line => console.error(JSON.stringify({ type: 'analytics-error', at: new Date().toISOString(), ...line }))
  }

  const db = openAnalyticsDb(config.dataFile)
  const hive = createHiveClient({ rpcs: config.hiveRpcs, timeoutMs: config.hiveTimeoutMs })
  const operatorAuth = createOperatorAuth({
    hive,
    accounts: config.operatorAccounts,
    challengeTtlMs: config.operatorChallengeTtlMs,
    sessionTtlMs: config.operatorSessionTtlMs
  })
  const service = createAnalyticsService({ db, config, operatorAuth, logger })
  const api = createApiServer({ config, service, logger })

  await new Promise((resolve, reject) => {
    api.once('error', reject)
    api.listen(config.port, config.host, resolve)
  })

  logger.info({
    message: 'analytics service listening',
    api: config.host + ':' + config.port,
    plan: config.plan,
    db: config.dataFile,
    logs: config.logFiles.length,
    poller: config.enablePoller
  })

  if (!config.adminToken) {
    logger.warn({ message: 'ANALYTICS_ADMIN_TOKEN is empty; admin endpoints are disabled' })
  }

  if (config.enablePoller) {
    const run = () => service.tick().catch(error => {
      logger.error({ message: 'tick failed', error: error && error.message })
    })
    run()
    setInterval(run, config.tickIntervalMs).unref()
  }

  const shutdown = signal => {
    logger.info({ message: 'shutting down', signal })
    api.close()
    try { db.close() } catch {}
    setTimeout(() => process.exit(0), 2000).unref()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

const isMain = Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isMain) {
  main().catch(error => {
    console.error(JSON.stringify({
      type: 'analytics-fatal',
      error: error && error.message,
      stack: error && error.stack
    }))
    process.exit(1)
  })
}
