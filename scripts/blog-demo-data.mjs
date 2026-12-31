// Shared data and HTTP server for the Wild Index demo.
//
// The demo must work in a normal browser (Firefox, Chrome, Safari), not only
// inside Playwright's request interception. This module serves the built SPA
// and a same-origin JSON-RPC endpoint, then injects the demo node and reader
// settings before the app boots. Any browser opening the printed URL sees the
// real application with the real custom stylesheet.

import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BLOG_MAX_CSS_DECODED } from '../src/config/blog.js'
import { BRAND } from '../src/config/brand.js'
import { encodeBlogCss } from '../src/services/blog/blogCss.js'
import { normalizeBlogSettings, sanitizeBlogCss } from '../src/services/blog/blogSettings.js'
import { ignoreError } from '../src/utils/bestEffort.js'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DEMO = resolve(ROOT, 'demo/blog-banksia-demo')
const DIST = resolve(ROOT, 'dist/spa')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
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

export const GLOBAL_PROPS = {
  head_block_number: 1,
  head_block_id: '0000000000000000000000000000000000000000',
  time: '2026-11-29T00:00:00',
  current_witness: 'banksia-demo',
  total_vesting_fund_hive: '1.000 HIVE',
  total_vesting_shares: '1.000000 VESTS',
  hbd_interest_rate: 0
}

export const DEMO_BOOT = {
  voteWeightPost: 100,
  beneficiary: [{ account: BRAND.beneficiaryAccount, weight: 1000 }],
  apiNode: '/demo-api',
  ahNode: '/demo-api',
  heApiNode: 'https://herpc.dtools.dev',
  magiApiNode: 'https://vsc.techcoderx.com/api/v1/graphql',
  imageProxy: 'direct',
  smartlockSessionMinutes: 15
}

function demoBootScript (boot) {
  const settings = '__q_objt|' + JSON.stringify(boot)
  return `<script>(function(){try{
localStorage.setItem('settings:guest',${JSON.stringify(settings)});
sessionStorage.removeItem('loggedInUser');sessionStorage.removeItem('loginType');
if(navigator.serviceWorker&&navigator.serviceWorker.getRegistrations){navigator.serviceWorker.getRegistrations().then(function(rs){rs.forEach(function(r){r.unregister()})})}
if(window.caches&&caches.keys){caches.keys().then(function(ks){ks.forEach(function(k){caches.delete(k)})})}
}catch(e) { void 0 }})();</script>`
}

function injectBoot (html, boot) {
  return html.replace(/<head[^>]*>/i, match => match + demoBootScript(boot))
}

export async function loadDemo () {
  const blog = JSON.parse(await readFile(resolve(DEMO, 'blog.json'), 'utf8'))
  const css = await readFile(resolve(DEMO, 'custom.css'), 'utf8')
  const data = JSON.parse(await readFile(resolve(DEMO, 'posts.json'), 'utf8'))
  const plainCss = sanitizeBlogCss(css, { max: BLOG_MAX_CSS_DECODED })
  const storedCss = await encodeBlogCss(plainCss)
  const settings = { ...blog, css: storedCss }
  const account = {
    ...data.account,
    posting_json_metadata: JSON.stringify({
      profile: data.profile,
      'banksia.io': { blog: settings }
    })
  }
  const result = normalizeBlogSettings(settings, { account })
  return { settings, plainCss, storedCss, data, account, result }
}

export function mockRpcResult (method, params = [], { account, data }) {
  const posts = data.posts || []
  switch (method) {
    case 'condenser_api.get_accounts':
      return Array.isArray(params[0]) && params[0].includes(account.name) ? [account] : []
    case 'bridge.get_profile':
      return { name: account.name, metadata: { profile: data.profile } }
    case 'bridge.get_account_posts':
    case 'bridge.get_ranked_posts':
      return posts
    case 'bridge.get_post':
      return posts.find(post =>
        post.author === params[0]?.author && post.permlink === params[0]?.permlink
      ) || null
    case 'condenser_api.get_content':
      return posts.find(post =>
        post.author === params[0] && post.permlink === params[1]
      ) || null
    case 'condenser_api.get_dynamic_global_properties':
      return GLOBAL_PROPS
    case 'condenser_api.get_account_history':
    case 'condenser_api.find_recurrent_transfers':
    case 'condenser_api.get_account_votes':
    case 'bridge.get_follow_list':
      return []
    case 'condenser_api.get_follow_count':
    case 'bridge.get_follow_count':
      return { follower_count: 0, following_count: 0 }
    case 'bridge.get_relationship_between_accounts':
      return { follows: false }
    default:
      return null
  }
}

function contentType (file) {
  return MIME[extname(file).toLowerCase()] || 'application/octet-stream'
}

async function fileFor (pathname) {
  const clean = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '')
  const candidate = join(DIST, clean)
  try {
    const info = await stat(candidate)
    if (info.isFile()) return candidate
  } catch { ignoreError() }
  try {
    const index = join(candidate, 'index.html')
    const info = await stat(index)
    if (info.isFile()) return index
  } catch { ignoreError() }
  return join(DIST, 'index.html')
}

async function readJsonBody (request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

export async function createDemoServer ({ account, data, boot = DEMO_BOOT, port = 4180, host = 'banksia-demo.localhost' } = {}) {
  const handler = async (request, response) => {
    try {
      const url = new URL(request.url || '/', 'http://localhost')
      if (url.pathname === '/demo-api') {
        if (request.method === 'OPTIONS') {
          response.writeHead(204, {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'POST, OPTIONS',
            'access-control-allow-headers': 'content-type'
          })
          response.end()
          return
        }
        const body = await readJsonBody(request)
        console.log('demo-api ' + (body.method || 'unknown'))
        const result = mockRpcResult(body.method, body.params || [], { account, data })
        response.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'access-control-allow-origin': '*'
        })
        response.end(JSON.stringify({ jsonrpc: '2.0', id: body.id || 1, result }))
        return
      }

      // Never let a stale PWA cache mask a demo rebuild.
      if (url.pathname === '/sw.js') {
        response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' })
        response.end("self.addEventListener('install',function(){self.skipWaiting()});self.addEventListener('activate',function(e){e.waitUntil(self.registration.unregister())});")
        return
      }

      const file = await fileFor(url.pathname)
      let body = await readFile(file)
      if (file.endsWith('index.html')) body = Buffer.from(injectBoot(body.toString('utf8'), boot))
      response.writeHead(200, {
        'content-type': contentType(file),
        'cache-control': 'no-store'
      })
      response.end(request.method === 'HEAD' ? undefined : body)
    } catch (error) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      response.end('Demo server error: ' + (error?.message || error))
    }
  }

  const listen = (server, options) => new Promise((resolveListen, reject) => {
    const onError = error => reject(error)
    server.once('error', onError)
    server.listen(options, () => {
      server.off('error', onError)
      resolveListen()
    })
  })

  // Bind both loopback families. Firefox resolves *.localhost to ::1 before
  // 127.0.0.1; Chromium often uses 127.0.0.1. Two listeners keep the demo off
  // the LAN while giving both browsers the same origin.
  const servers = []
  const ipv4 = createServer(handler)
  try {
    await listen(ipv4, { port, host: '127.0.0.1' })
    servers.push(ipv4)
  } catch (error) {
    ipv4.close()
    throw error
  }
  const ipv6 = createServer(handler)
  try {
    await listen(ipv6, { port, host: '::1' })
    servers.push(ipv6)
  } catch {
    ipv6.close()
  }

  return {
    servers,
    url: 'http://' + host + ':' + port,
    close: async () => {
      await Promise.all(servers.map(server => new Promise(resolveClose => server.close(resolveClose))))
    }
  }
}
