#!/usr/bin/env node
// Banksia entitlement control plane.
//
// Public API (127.0.0.1:8786, proxied by nginx at /api/entitlements):
//   GET  /api/entitlements/plans
//   GET  /api/entitlements/status?kind=vault_relay&subject=alice
//   GET  /api/entitlements/list?account=alice
//   POST /api/entitlements/claim   { kind, subject, account, product? }
//
// Admin API:
//   POST /api/entitlements/grant     { kind, subject, account, until?, note? }
//   POST /api/entitlements/activate  { kind, subject }
//   POST /api/entitlements/block     { kind, subject, reason? }
//   POST /api/entitlements/revoke    { kind, subject, reason? }
//   POST /api/entitlements/tick
//
// One instance owns one seller account and one JSON store. Consumers read the
// store directly; they never call Hive and never hold a key.

import http from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { createConfig } from './config.mjs'
import { createStore } from './store.mjs'
import { createPlanRegistry } from './plans.mjs'
import { createHiveClient } from '../custom-domains/hive.mjs'
import { createEntitlementService, EntitlementServiceError } from './service.mjs'

const BODY_LIMIT = 16 * 1024
const RATE_LIMIT = { windowMs: 60_000, max: 60 }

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

function readBody (req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', chunk => {
      total += chunk.length
      if (total > limit) {
        reject(new EntitlementServiceError(413, 'body_too_large', 'Request body is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('error', reject)
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

async function readJson (req) {
  const text = await readBody(req)
  if (!text.trim()) return {}
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
    return parsed
  } catch {
    throw new EntitlementServiceError(400, 'invalid_json', 'Send a JSON object.')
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
  const match = header.match(/^Bearer[ \t]+(\S+)$/i)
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
        sendJson(res, 200, { ok: true, service: 'banksia-entitlements', seller: config.seller })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/entitlements/plans') {
        sendJson(res, 200, service.plans())
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/entitlements/status') {
        const entitlement = await service.status({
          kind: url.searchParams.get('kind') || '',
          subject: url.searchParams.get('subject') || ''
        })
        sendJson(res, 200, { ok: true, entitlement })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/entitlements/list') {
        const entitlements = await service.list({ account: url.searchParams.get('account') || '' })
        sendJson(res, 200, { ok: true, entitlements })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/entitlements/claim') {
        if (!allow(clientIp(req))) {
          throw new EntitlementServiceError(429, 'rate_limited', 'Too many requests. Try again shortly.')
        }
        const body = await readJson(req)
        const entitlement = await service.claim({
          kind: body.kind,
          subject: body.subject,
          account: body.account,
          product: body.product
        })
        sendJson(res, 200, { ok: true, entitlement })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/entitlements/grant') {
        if (!isAdmin(req, config.adminToken)) {
          throw new EntitlementServiceError(403, 'forbidden', 'Admin token required.')
        }
        const body = await readJson(req)
        const entitlement = await service.grant({
          kind: body.kind,
          subject: body.subject,
          account: body.account,
          until: body.until,
          note: body.note,
          source: body.source || 'grant'
        })
        sendJson(res, 200, { ok: true, entitlement })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/entitlements/activate') {
        if (!isAdmin(req, config.adminToken)) {
          throw new EntitlementServiceError(403, 'forbidden', 'Admin token required.')
        }
        const body = await readJson(req)
        const entitlement = await service.activate({ kind: body.kind, subject: body.subject })
        sendJson(res, 200, { ok: true, entitlement })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/entitlements/block') {
        if (!isAdmin(req, config.adminToken)) {
          throw new EntitlementServiceError(403, 'forbidden', 'Admin token required.')
        }
        const body = await readJson(req)
        const entitlement = await service.block({
          kind: body.kind,
          subject: body.subject,
          reason: body.reason || 'blocked'
        })
        sendJson(res, 200, { ok: true, entitlement })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/entitlements/revoke') {
        if (!isAdmin(req, config.adminToken)) {
          throw new EntitlementServiceError(403, 'forbidden', 'Admin token required.')
        }
        const body = await readJson(req)
        const entitlement = await service.revoke({
          kind: body.kind,
          subject: body.subject,
          reason: body.reason || 'operator'
        })
        sendJson(res, 200, { ok: true, entitlement })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/entitlements/tick') {
        if (!isAdmin(req, config.adminToken)) {
          throw new EntitlementServiceError(403, 'forbidden', 'Admin token required.')
        }
        const result = await service.tick()
        sendJson(res, 200, { ok: true, result })
        return
      }

      throw new EntitlementServiceError(404, 'not_found', 'Not found.')
    } catch (error) {
      status = error instanceof EntitlementServiceError ? error.status : 500
      if (status >= 500) {
        logger.error({ message: 'entitlement API error', path: url.pathname, error: error && error.message })
      }
      sendJson(res, status, {
        ok: false,
        code: error instanceof EntitlementServiceError ? error.code : 'internal',
        error: error instanceof EntitlementServiceError
          ? error.message
          : 'The entitlement service could not complete that request.'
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
    debug: line => config.logLevel === 'debug' && console.log(JSON.stringify({ type: 'entitlement-debug', ...line })),
    info: line => console.log(JSON.stringify({ type: 'entitlement', at: new Date().toISOString(), ...line })),
    warn: line => console.warn(JSON.stringify({ type: 'entitlement-warn', at: new Date().toISOString(), ...line })),
    error: line => console.error(JSON.stringify({ type: 'entitlement-error', at: new Date().toISOString(), ...line }))
  }

  const registry = createPlanRegistry({
    seller: config.seller,
    enabled: config.enabledPlans.length ? config.enabledPlans : null,
    disabled: config.disabledPlans
  })
  const store = createStore({ file: config.dataFile })
  const hive = createHiveClient({ rpcs: config.hiveRpcs, timeoutMs: config.hiveTimeoutMs })
  const service = createEntitlementService({ store, hive, config, registry, logger })
  const api = createApiServer({ config, service, logger })

  await new Promise((resolve, reject) => {
    api.once('error', reject)
    api.listen(config.port, config.host, resolve)
  })

  logger.info({
    message: 'entitlement control plane listening',
    api: config.host + ':' + config.port,
    seller: config.seller,
    plans: registry.list().map(plan => plan.kind),
    poller: config.enablePoller
  })

  if (!config.adminToken) {
    logger.warn({ message: 'ENTITLEMENTS_ADMIN_TOKEN is empty; admin endpoints are disabled' })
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
      type: 'entitlement-fatal',
      error: error && error.message,
      stack: error && error.stack
    }))
    process.exit(1)
  })
}
