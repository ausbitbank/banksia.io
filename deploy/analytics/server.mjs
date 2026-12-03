#!/usr/bin/env node
// Banksia analytics service.
//
// Public API (127.0.0.1:8787, proxied by nginx at /api/analytics):
//   GET  /api/analytics/config
//   GET  /api/analytics/status?account=alice
//   GET  /api/analytics/summary?account=alice&days=30
//
// Admin API:
//   POST /api/analytics/tick
//
// The collector tails the nginx JSON access logs. Reads are gated by the
// `analytics` entitlement. It never stores raw IPs or sets a cookie.

import http from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { createConfig } from './config.mjs'
import { createStore } from './store.mjs'
import { createAnalyticsService, AnalyticsServiceError } from './service.mjs'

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
    const current = buckets.get(key)
    if (!current || at - current.start >= windowMs) {
      buckets.set(key, { start: at, count: 1 })
      return true
    }
    current.count++
    return current.count <= max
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

function isAdmin (req, token) {
  if (!token) return false
  const header = String(req.headers.authorization || '')
  const match = header.match(/^Bearer\s+(.+)$/i)
  return Boolean(match) && safeEqual(match[1], token)
}

export function createApiServer ({ config, service, logger }) {
  const allow = createRateLimiter()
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

  const store = createStore({ file: config.dataFile })
  const service = createAnalyticsService({ store, config, logger })
  const api = createApiServer({ config, service, logger })

  await new Promise((resolve, reject) => {
    api.once('error', reject)
    api.listen(config.port, config.host, resolve)
  })

  logger.info({
    message: 'analytics service listening',
    api: config.host + ':' + config.port,
    plan: config.plan,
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
