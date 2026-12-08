#!/usr/bin/env node
// Banksia custom-domain control plane.
//
// Public API (127.0.0.1:8784, proxied by nginx at /api/domains):
//   GET  /api/domains/config
//   GET  /api/domains/status?host=blog.example.com
//   GET  /api/domains/list?account=alice
//   POST /api/domains/claim      { host, account }
//   POST /api/domains/verify     { host }
//
// Admin API:
//   POST /api/domains/release    { host, reason? }
//   POST /api/domains/tick
//
// Caddy on-demand TLS asks a separate loopback-only listener (:8785/ask), so
// the question "may I issue a certificate?" is never exposed through nginx.

import http from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { createConfig } from './config.mjs'
import { createStore } from './store.mjs'
import { createHiveClient } from './hive.mjs'
import { createEntitlementsClient } from './entitlements.mjs'
import {
  createCustomDomainService,
  CustomDomainServiceError
} from './service.mjs'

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
    if (current.count <= max) return true
    return false
  }
}

function readBody (req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', chunk => {
      total += chunk.length
      if (total > limit) {
        reject(new CustomDomainServiceError(413, 'body_too_large', 'Request body is too large.'))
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
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object')
    }
    return parsed
  } catch {
    throw new CustomDomainServiceError(400, 'invalid_json', 'Send a JSON object.')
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

function sendText (res, status, text) {
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  })
  res.end(text)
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

function createApiServer ({ config, service, logger }) {
  const allow = createRateLimiter()
  return http.createServer(async (req, res) => {
    const started = Date.now()
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    let status = 200
    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, { ok: true, service: 'banksia-custom-domains' })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/domains/config') {
        sendJson(res, 200, service.config())
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/domains/status') {
        const claim = await service.status({ host: url.searchParams.get('host') || '' })
        sendJson(res, 200, { ok: true, claim })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/domains/list') {
        const claims = await service.list({ account: url.searchParams.get('account') || '' })
        sendJson(res, 200, { ok: true, claims })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/domains/claim') {
        if (!allow(clientIp(req))) {
          throw new CustomDomainServiceError(429, 'rate_limited', 'Too many requests. Try again shortly.')
        }
        const body = await readJson(req)
        const claim = await service.claim({ host: body.host, account: body.account })
        sendJson(res, 200, { ok: true, claim })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/domains/verify') {
        if (!allow(clientIp(req))) {
          throw new CustomDomainServiceError(429, 'rate_limited', 'Too many requests. Try again shortly.')
        }
        const body = await readJson(req)
        const claim = await service.verify({ host: body.host })
        sendJson(res, 200, { ok: true, claim })
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/domains/shadow') {
        if (!isAdmin(req, config.adminToken)) {
          throw new CustomDomainServiceError(403, 'forbidden', 'Admin token required.')
        }
        const report = await service.shadowReport()
        sendJson(res, 200, { ok: true, report })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/domains/release') {
        if (!isAdmin(req, config.adminToken)) {
          throw new CustomDomainServiceError(403, 'forbidden', 'Admin token required.')
        }
        const body = await readJson(req)
        const claim = await service.release({ host: body.host, reason: body.reason || 'operator' })
        sendJson(res, 200, { ok: true, claim })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/domains/tick') {
        if (!isAdmin(req, config.adminToken)) {
          throw new CustomDomainServiceError(403, 'forbidden', 'Admin token required.')
        }
        const result = await service.tick()
        sendJson(res, 200, { ok: true, result })
        return
      }

      throw new CustomDomainServiceError(404, 'not_found', 'Not found.')
    } catch (error) {
      status = error instanceof CustomDomainServiceError ? error.status : 500
      if (status >= 500) {
        logger.error({
          message: 'custom-domain API error',
          path: url.pathname,
          error: error && error.message
        })
      }
      sendJson(res, status, {
        ok: false,
        code: error instanceof CustomDomainServiceError ? error.code : 'internal',
        error: error instanceof CustomDomainServiceError
          ? error.message
          : 'The custom-domain service could not complete that request.'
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

function createAskServer ({ service, logger }) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method !== 'GET' || url.pathname !== '/ask') {
      sendText(res, 404, 'not found')
      return
    }
    const host = url.searchParams.get('domain') || url.searchParams.get('host') || ''
    try {
      const allowed = await service.ask({ host })
      sendText(res, allowed ? 200 : 403, allowed ? 'ok' : 'denied')
    } catch (error) {
      logger.warn({ message: 'ask failed', error: error && error.message, host })
      sendText(res, 403, 'denied')
    }
  })
}

async function main () {
  const config = createConfig(process.env)
  const logger = {
    debug: line => config.logLevel === 'debug' && console.log(JSON.stringify({ type: 'custom-domain-debug', ...line })),
    info: line => console.log(JSON.stringify({ type: 'custom-domain', at: new Date().toISOString(), ...line })),
    warn: line => console.warn(JSON.stringify({ type: 'custom-domain-warn', at: new Date().toISOString(), ...line })),
    error: line => console.error(JSON.stringify({ type: 'custom-domain-error', at: new Date().toISOString(), ...line }))
  }

  const store = createStore({ file: config.dataFile })
  const hive = createHiveClient({ rpcs: config.hiveRpcs, timeoutMs: config.hiveTimeoutMs })
  const entitlements = config.entitlementsMode === 'off'
    ? null
    : createEntitlementsClient({
        baseUrl: config.entitlementsUrl,
        token: config.entitlementsToken,
        timeoutMs: config.entitlementsTimeoutMs
      })
  const service = createCustomDomainService({ store, hive, config, logger, entitlements })
  const api = createApiServer({ config, service, logger })
  const ask = createAskServer({ service, logger })

  await new Promise((resolve, reject) => {
    api.once('error', reject)
    api.listen(config.port, config.host, resolve)
  })
  await new Promise((resolve, reject) => {
    ask.once('error', reject)
    ask.listen(config.askPort, config.host, resolve)
  })

  logger.info({
    message: 'custom-domain control plane listening',
    api: config.host + ':' + config.port,
    ask: config.host + ':' + config.askPort,
    seller: config.seller,
    product: config.productRef,
    ingressIpv4: config.ingressIpv4.length,
    ingressIpv6: config.ingressIpv6.length,
    poller: config.enablePoller,
    entitlements: config.entitlementsMode
  })

  if (!config.adminToken) {
    logger.warn({ message: 'CUSTOM_DOMAIN_ADMIN_TOKEN is empty; admin endpoints are disabled' })
  }
  if (!config.ingressIpv4.length && !config.ingressIpv6.length) {
    logger.warn({ message: 'No ingress A/AAAA addresses configured; apex verification will rely on CNAME only' })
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
    ask.close()
    setTimeout(() => process.exit(0), 2000).unref()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

main().catch(error => {
  console.error(JSON.stringify({
    type: 'custom-domain-fatal',
    error: error && error.message,
    stack: error && error.stack
  }))
  process.exit(1)
})
