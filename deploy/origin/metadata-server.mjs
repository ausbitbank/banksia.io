// Origin HTTP wrapper for the chain-aware metadata core.
//
// nginx proxies the metadata routes here over 127.0.0.1. The process is
// deliberately small: it reads the built SPA shell from disk, asks the Hive
// APIs for post/account/blog data, and returns rewritten HTML, RSS, sitemap or
// robots.txt. It never signs, stores keys or writes user data.

import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { configureHiveRpcs, createMemoryCache, handle, handleCspReport } from './metadata-core.mjs'
import { createHostResolver } from '../custom-domains/store.mjs'

const PORT = Number(process.env.PORT || 8790)
const HOST = process.env.HOST || '127.0.0.1'
const APP_ROOT = process.env.APP_ROOT || '/var/www/banksia.io'
const SHELL_PATH = join(APP_ROOT, 'index.html')
const CSP_LIMIT = 8192
const HIVE_RPC_URLS = configureHiveRpcs(process.env.HIVE_RPC_URLS || '')
const CUSTOM_DOMAIN_STORE = process.env.CUSTOM_DOMAIN_STORE || '/var/lib/banksia-custom-domains/domains.json'
const resolveCustomHost = createHostResolver({
  file: CUSTOM_DOMAIN_STORE,
  graceHours: Number(process.env.CUSTOM_DOMAIN_GRACE_HOURS || 24),
  cutoffDays: Number(process.env.CUSTOM_DOMAIN_CUTOFF_DAYS || 7),
  retainDays: Number(process.env.CUSTOM_DOMAIN_RETAIN_DAYS || 30)
})

const cache = createMemoryCache({
  max: Number(process.env.CACHE_MAX || 2000),
  // Bound by bytes as well as entry count. A crawler walking unknown paths can
  // fill the cache with ~47 KB shells long before 2000 entries; the previous
  // entry-only limit let the heap reach the V8 ceiling and OOM the process.
  maxBytes: Number(process.env.CACHE_MAX_BYTES || 32 * 1024 * 1024),
  ttlMs: Number(process.env.CACHE_TTL_MS || 300_000)
})

let shellState = { mtimeMs: -1, size: -1, text: '' }

/**
 * Read the deployed SPA shell. nginx replaces index.html atomically on deploy,
 * so a stat + mtime check is enough; the previous text stays available if a
 * read races the deploy.
 */
async function readShell () {
  try {
    const info = await stat(SHELL_PATH)
    if (info.mtimeMs !== shellState.mtimeMs || info.size !== shellState.size) {
      shellState = {
        mtimeMs: info.mtimeMs,
        size: info.size,
        text: await readFile(SHELL_PATH, 'utf8')
      }
    }
    return shellState.text
  } catch (error) {
    if (shellState.text) return shellState.text
    throw error
  }
}

function requestHeaders (req) {
  const headers = new Headers()
  // The core only inspects the Accept and User-Agent headers. Keeping the
  // allow-list avoids passing connection-level headers through the Fetch API.
  for (const key of ['accept', 'user-agent', 'content-type', 'referer', 'x-banksia-custom-domain']) {
    const value = req.headers[key]
    if (Array.isArray(value)) headers.set(key, value.join(', '))
    else if (value !== undefined) headers.set(key, value)
  }
  return headers
}

function requestUrl (req) {
  const host = String(req.headers.host || 'banksia.io').split(':')[0].toLowerCase()
  const proto = String(req.headers['x-forwarded-proto'] || 'https')
  return new URL(req.url || '/', `${proto}://${host}`)
}

async function readBody (req, limit) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > limit) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function send (res, response, { head = false } = {}) {
  res.statusCode = response.status
  if (response.statusText) res.statusMessage = response.statusText
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== 'content-length') res.setHeader(key, value)
  })
  if (head || response.status === 204 || response.status === 304) {
    res.end()
    return
  }
  response.arrayBuffer().then((buffer) => {
    const body = Buffer.from(buffer)
    res.setHeader('content-length', String(body.length))
    res.end(body)
  }).catch((error) => {
    console.error(JSON.stringify({ type: 'metadata-send-error', message: error.message }))
    if (!res.headersSent) res.statusCode = 500
    res.end()
  })
}

function shellResponse (shell, tag = 'pass') {
  return new Response(shell, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
      'x-hive-meta': tag
    }
  })
}

async function onRequest (req, res) {
  const started = Date.now()
  const head = req.method === 'HEAD'
  let url
  try {
    url = requestUrl(req)
  } catch {
    res.statusCode = 400
    res.end('Bad request')
    return
  }

  if (url.pathname === '/health') {
    const body = JSON.stringify({ ok: true, uptime: Math.round(process.uptime()), cache: cache.size, cacheBytes: cache.bytes })
    res.statusCode = 200
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.setHeader('content-length', String(Buffer.byteLength(body)))
    res.end(body)
    return
  }

  try {
    let response
    if (url.pathname === '/csp-report' || url.pathname.startsWith('/csp-report/')) {
      const body = await readBody(req, CSP_LIMIT)
      if (body === null) {
        response = new Response(null, { status: 413 })
      } else {
        const headers = new Headers()
        const contentType = req.headers['content-type']
        if (contentType) headers.set('content-type', contentType)
        response = await handleCspReport(new Request(url, {
          method: req.method,
          headers,
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body
        }))
      }
    } else {
      const shell = await readShell()
      const request = new Request(url, {
        method: req.method,
        headers: requestHeaders(req)
      })
      response = await handle(request, { shell, cache, resolveCustomHost: resolveCustomHost.resolve })
      if (!response) response = shellResponse(shell)
    }

    send(res, response, { head })
    const tag = response.headers.get('x-hive-meta') || ''
    console.log(JSON.stringify({
      type: 'metadata',
      host: url.host,
      path: url.pathname,
      status: response.status,
      tag,
      ms: Date.now() - started
    }))
  } catch (error) {
    console.error(JSON.stringify({
      type: 'metadata-error',
      host: url.host,
      path: url.pathname,
      message: error.message,
      ms: Date.now() - started
    }))
    try {
      const shell = await readShell()
      send(res, shellResponse(shell, 'error'), { head })
    } catch {
      if (!res.headersSent) {
        res.statusCode = 503
        res.end('Metadata service unavailable')
      } else {
        res.end()
      }
    }
  }
}

const server = http.createServer((req, res) => {
  onRequest(req, res).catch((error) => {
    console.error(JSON.stringify({ type: 'metadata-unhandled', message: error.message }))
    if (!res.headersSent) res.statusCode = 500
    res.end()
  })
})
server.keepAliveTimeout = 5000
server.headersTimeout = 10_000

server.listen(PORT, HOST, () => {
  console.log(JSON.stringify({ type: 'metadata-start', host: HOST, port: PORT, shell: SHELL_PATH, hiveRpcs: HIVE_RPC_URLS.length }))
})

function shutdown (signal) {
  console.log(JSON.stringify({ type: 'metadata-stop', signal }))
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 5000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

export { server }
