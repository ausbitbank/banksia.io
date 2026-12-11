#!/usr/bin/env node
// Minimal static server for built dist/spa with history-mode fallback.
// Used by Playwright and the performance baseline; intentionally dependency-free.
// Text assets are compressed with Brotli/gzip when the client supports it so
// local measurements match production transfer sizes more closely.

import { createServer } from 'node:http'
import { createSecureServer } from 'node:http2'
import { readFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib'
import { ignoreError } from '../src/utils/bestEffort.js'

const root = resolve(process.cwd(), 'dist/spa')
const port = Number(process.env.PORT) || 4173
const host = process.env.HOST || '127.0.0.1'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8'
}

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.xml', '.txt', '.svg', '.map'])
const COMPRESSED = new Map()
const MAX_CACHE_ENTRIES = 240

function compress (file, body, encoding, stamp) {
  const key = file + ':' + encoding + ':' + stamp
  const cached = COMPRESSED.get(key)
  if (cached) return cached
  const result = encoding === 'br'
    ? brotliCompressSync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } })
    : gzipSync(body, { level: 6 })
  if (COMPRESSED.size >= MAX_CACHE_ENTRIES) COMPRESSED.clear()
  COMPRESSED.set(key, result)
  return result
}

function accepts (header, encoding) {
  if (!header) return false
  return header.split(',').some(part => {
    const [name, q] = part.trim().split(';q=')
    return name.trim() === encoding && Number(q ?? 1) > 0
  })
}

async function fileFor (pathname) {
  const clean = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '')
  const candidate = join(root, clean)
  try {
    const info = await stat(candidate)
    if (info.isFile()) return candidate
  } catch { ignoreError() }
  try {
    const dirIndex = join(candidate, 'index.html')
    const info = await stat(dirIndex)
    if (info.isFile()) return dirIndex
  } catch { ignoreError() }
  // Match the vhost's clean-URL rule for prerendered and article HTML
  // (try_files $uri $uri.html): /about serves about.html, not the SPA shell.
  try {
    const htmlFile = candidate + '.html'
    const info = await stat(htmlFile)
    if (info.isFile()) return htmlFile
  } catch { ignoreError() }
  // Match the production vhost: a missing static or extension-bearing asset is
  // a real 404, never the SPA shell. Only extensionless routes fall back.
  if (clean.startsWith('/statics/') || extname(clean)) return null
  return join(root, 'index.html')
}

async function handle (request, response) {
  try {
    const url = new URL(request.url || '/', 'http://localhost')
    const file = await fileFor(url.pathname)
    if (!file) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Not found')
      return
    }
    const body = await readFile(file)
    // A rebuilt file can keep the same byte length (asset hashes are the same
    // shape), so stamp the cache with mtime instead of the length.
    const stamp = (await stat(file)).mtimeMs
    const type = MIME[extname(file)] || 'application/octet-stream'
    const encodingHeader = request.headers['accept-encoding'] || ''
    const encoding = COMPRESSIBLE.has(extname(file)) && body.length > 1024
      ? (accepts(encodingHeader, 'br') ? 'br' : accepts(encodingHeader, 'gzip') ? 'gzip' : null)
      : null
    const payload = encoding ? compress(file, body, encoding, stamp) : body
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': payload.length,
      'Cache-Control': file.endsWith('sw.js') ? 'no-store' : 'no-cache',
      'Vary': 'Accept-Encoding',
      ...(encoding ? { 'Content-Encoding': encoding } : {})
    })
    response.end(payload)
  } catch (error) {
    if (response.headersSent || response.writableEnded) return
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Static server error: ' + error.message)
  }
}

const http2 = process.env.SERVE_HTTP2 === '1'
if (http2 && (!process.env.SERVE_TLS_KEY || !process.env.SERVE_TLS_CERT)) {
  throw new Error('SERVE_HTTP2=1 requires SERVE_TLS_KEY and SERVE_TLS_CERT')
}
const server = http2
  ? createSecureServer({
      key: readFileSync(process.env.SERVE_TLS_KEY),
      cert: readFileSync(process.env.SERVE_TLS_CERT),
      allowHTTP1: true
    }, handle)
  : createServer(handle)
if (http2) {
  server.on('sessionError', error => console.error('HTTP/2 session error:', error.message))
  server.on('clientError', (error, socket) => {
    if (socket && !socket.destroyed) socket.destroy()
  })
}

server.listen(port, host, () => {
  const scheme = http2 ? 'https' : 'http'
  console.log('Serving dist/spa at ' + scheme + '://' + host + ':' + port)
})
