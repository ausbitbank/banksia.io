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
  isPlainObject,
  isToken,
  normalizeAccount,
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
  const hits = (state.get(ip) || []).filter(time => now - time < RATE_WINDOW_MS)
  if (hits.length >= RATE_MAX) return false
  hits.push(now)
  state.set(ip, hits)
  return true
}

export function createPortalServer ({
  dataDir = process.env.PORTAL_DATA_DIR || join(ROOT, 'data'),
  relayAccount = process.env.PORTAL_ACCOUNT || 'ausbit-relay',
  origin = process.env.PORTAL_ORIGIN || 'https://relay.banksia.io',
  logger = console
} = {}) {
  const root = resolve(dataDir)
  const limits = new Map()

  return createServer(async (request, response) => {
    const ip = String(request.headers['cf-connecting-ip'] || request.socket.remoteAddress || '')
    try {
      if (!rateLimit(limits, ip)) return fail(response, 429, 'Too many requests. Try again in a minute.')
      const url = new URL(request.url || '/', origin)
      const method = String(request.method || '').toUpperCase()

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
        const passphrase = String(body.passphrase || '')
        if (passphrase.length < 12 || passphrase.length > 1024 || /[\r\n]/.test(passphrase)) {
          return fail(response, 400, 'Use the bundle passphrase (at least 12 characters).')
        }

        const requestId = Date.now() + '-' + record.blog
        const inboxPath = join(root, 'inbox', requestId + '.json')
        await writeFileAtomic(inboxPath, JSON.stringify({
          blog: record.blog,
          product: record.product,
          relayAccount: record.relayAccount,
          bundle,
          passphrase,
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
  await mkdir(join(dataDir, 'inbox'), { recursive: true, mode: 0o700 })
  await mkdir(join(dataDir, 'inbox', 'failed'), { recursive: true, mode: 0o700 })
  await mkdir(join(dataDir, 'status'), { recursive: true, mode: 0o700 })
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
