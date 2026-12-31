#!/usr/bin/env node
//
// Post-deploy gate: assert the security headers are live and that a memo-style
// inline event handler cannot run. Runs against the edge, then falls back to
// the origin when Cloudflare challenges the headless browser.
//
//   node scripts/verify-deploy.mjs
//   VERIFY_URL=... VERIFY_ORIGIN_IP=... node scripts/verify-deploy.mjs
//   VERIFY_SKIP=1 node scripts/verify-deploy.mjs
//
import { pathToFileURL } from 'node:url'

import { BRAND } from '../src/config/brand.js'
import { PRERENDER_ROUTES } from './lib/prerender-meta.mjs'

const DEFAULT_URL = BRAND.url + '/'
const REQUIRED = [
  [/default-src\s+'self'/, "default-src 'self'"],
  [/script-src-attr\s+'none'/, "script-src-attr 'none'"],
  [/'wasm-unsafe-eval'/, "script-src 'wasm-unsafe-eval'"],
  [/object-src\s+'none'/, "object-src 'none'"],
  [/base-uri\s+'self'/, "base-uri 'self'"],
  [/frame-ancestors\s+'none'/, "frame-ancestors 'none'"]
]

export function checkCspHeader (value) {
  if (!value) return ['missing Content-Security-Policy header']
  const problems = []
  for (const [pattern, label] of REQUIRED) {
    if (!pattern.test(value)) problems.push('missing ' + label)
  }
  return problems
}

function warn (message) {
  console.warn('verify: ' + message)
}

async function edgeHeaders (url) {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: {
      accept: 'text/html',
      'user-agent': 'Mozilla/5.0 (compatible; hive-ausbit-deploy-check)'
    },
    signal: AbortSignal.timeout(15000)
  })
  return {
    status: response.status,
    csp: response.headers.get('content-security-policy'),
    challenge: response.headers.get('cf-mitigated')
  }
}

/**
 * Every prerendered route must resolve without a redirect loop. A docroot
 * directory whose name matches a route (join/, create/, …) makes nginx answer
 * /path with 301 /path/, which the no-trailing-slash rule sends straight back;
 * the browser then shows "page isn't redirecting properly". The nginx vhost
 * needs an explicit location for each of those directories, and a stale vhost
 * is otherwise invisible to the rest of this check.
 */
async function routeCheck (baseUrl) {
  const problems = []
  const routes = [
    ...PRERENDER_ROUTES.filter(route => route !== '/404'),
    // Client-only recovery subroutes are not prerendered one file per account,
    // but the vhost must still answer them with a 200 noindex shell.
    '/recovery/@hive.blog',
    '/settings/recovery',
    // Token symbols are uppercase in app links. The vhost regex must accept
    // that or these return a real 404 while /token/leo works.
    '/token/LEO',
    '/@hive.blog/wallet/LEO',
    // W224–W229 product surfaces. Most are client-only pages served from the
    // shared metadata shell; the apex catch-all returns 404 unless the vhost
    // has an explicit location for each one.
    '/guard',
    '/security/approvals',
    '/devices',
    '/kit',
    '/drafts/rooms',
    '/studio/media',
    '/portfolio/ledger',
    '/treasury',
    '/payout-studio',
    '/wire',
    '/recipes',
    '/actions/review',
    '/developers/actions',
    '/developers/embed',
    '/developers/query',
    // Server-rendered embed card and its oEmbed wrapper. Both are proxied to
    // the embed sidecar; a stale vhost or stopped container returns 404/502.
    '/embed/v1/account/ausbitbank?theme=light&compact=1',
    '/oembed?url=' + encodeURIComponent('https://banksia.io/embed/v1/account/ausbitbank'),
    '/@hive.blog/till',
    '/margin-notes',
    '/@hive.blog/smoke-test/notes',
    // Native Hive NFT tracker surfaces. The directory is prerendered; the
    // dynamic collection and account inventory need explicit vhost locations.
    '/nfts/omgomg/HERO',
    '/@hive.blog/nfts',
    // Discovery alias: the vhost redirects it to the front page.
    '/discover',
    // Static long-form article. It is plain HTML, not a Vue route, and the
    // vhost maps the clean URL to the .html file.
    '/articles/serverless-paywall'
  ]
  for (const route of routes) {
    const target = new URL(route, baseUrl).toString()
    try {
      const response = await fetch(target, {
        redirect: 'follow',
        headers: {
          accept: 'text/html',
          'user-agent': 'Mozilla/5.0 (compatible; hive-ausbit-deploy-check)'
        },
        signal: AbortSignal.timeout(15000)
      })
      await response.body?.cancel()
      if (response.status === 403 || response.status === 503) {
        if (response.headers.get('cf-mitigated')) {
          warn('edge challenged the route check; skipping remaining routes')
          return problems
        }
      }
      if (response.status >= 400) {
        const hint = response.status === 404
          ? ' (the live nginx vhost may be stale; run scripts/apply-nginx-vhost-remote.sh)'
          : ''
        problems.push(route + ' returned HTTP ' + response.status + hint)
      }
    } catch (error) {
      const message = String(error?.message || error)
      const cause = String(error?.cause?.message || '')
      if (/redirect/i.test(message + ' ' + cause)) {
        problems.push(route + ' is a redirect loop (check the nginx vhost)')
      } else {
        problems.push(route + ': ' + message)
      }
    }
  }
  return problems
}

/**
 * Account and post pages must be rewritten by the origin metadata service.
 * `x-hive-meta` is added only by that sidecar, so its absence means nginx is
 * still serving the static shell (stale vhost or a missing snippet) even when
 * the rest of the app looks healthy. Link previews and crawlers regress first.
 */
async function metadataCheck (baseUrl) {
  const target = new URL('/@hive.blog', baseUrl).toString()
  try {
    const response = await fetch(target, {
      redirect: 'follow',
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      signal: AbortSignal.timeout(15000)
    })
    await response.body?.cancel()
    if ((response.status === 403 || response.status === 503) && response.headers.get('cf-mitigated')) {
      warn('edge challenged the metadata check; skipping')
      return []
    }
    if (!response.headers.get('x-hive-meta')) {
      return ['/@hive.blog returned HTTP ' + response.status + ' without an x-hive-meta header (metadata proxy not reachable)']
    }
    return []
  } catch (error) {
    return ['/@hive.blog metadata check failed: ' + String(error?.message || error)]
  }
}

/**
 * The query gateway is optional for the SPA, but when /api/v1 is deployed it
 * must answer through nginx with its own health payload rather than the SPA
 * 404 or a Cloudflare challenge page.
 */
export async function queryGatewayCheck (baseUrl) {
  const path = '/api/v1/health'
  try {
    const response = await fetch(new URL(path, baseUrl), {
      headers: { accept: 'application/json', 'user-agent': 'banksia-verify-deploy' },
      signal: AbortSignal.timeout(15000)
    })
    const body = await response.text()
    if ((response.status === 403 || response.status === 503) && response.headers.get('cf-mitigated')) {
      warn(`${path} was challenged by Cloudflare (${response.status}); re-run outside that network to probe it.`)
      return []
    }
    if (response.status !== 200) {
      return [`${path} returned HTTP ${response.status} (query gateway or nginx proxy missing)`]
    }
    const type = response.headers.get('content-type') || ''
    if (!type.includes('application/json')) {
      return [`${path} has content-type ${type} (expected application/json)`]
    }
    let payload
    try {
      payload = JSON.parse(body)
    } catch {
      return [`${path} returned invalid JSON`]
    }
    if (payload.service !== 'banksia-query-gateway' || payload.readOnly !== true) {
      return [`${path} did not return the query gateway health payload`]
    }
    return []
  } catch (error) {
    return [`${path} check failed: ${error && error.message ? error.message : error}`]
  }
}

/**
 * Embed cards must be served by the embed sidecar through nginx: HTML with
 * `frame-ancestors *` and no X-Frame-Options, plus oEmbed JSON. The apex SPA
 * CSP denies framing, so a missing proxy location shows up as a 404 or as a
 * framed-blocked page even when the builder itself loads.
 */
export async function embedsCheck (baseUrl) {
  const problems = []
  const embedPath = '/embed/v1/account/ausbitbank?theme=light&compact=1'
  const oembedPath = '/oembed?url=' + encodeURIComponent('https://banksia.io/embed/v1/account/ausbitbank')
  const headers = { 'user-agent': 'Banksia deploy check' }

  try {
    const response = await fetch(new URL(embedPath, baseUrl), {
      headers: { ...headers, accept: 'text/html' },
      signal: AbortSignal.timeout(15000)
    })
    await response.body?.cancel()
    if ((response.status === 403 || response.status === 503) && response.headers.get('cf-mitigated')) {
      warn('edge challenged the embed check; skipping')
      return []
    }
    if (response.status !== 200) {
      problems.push(embedPath + ' returned HTTP ' + response.status + ' (embed sidecar or nginx proxy missing)')
    } else {
      const type = response.headers.get('content-type') || ''
      const csp = response.headers.get('content-security-policy') || ''
      if (!type.startsWith('text/html')) problems.push(embedPath + ' has content-type ' + type + ' (expected text/html)')
      if (!/frame-ancestors\s+\*/.test(csp)) problems.push(embedPath + ' CSP is missing frame-ancestors *')
      if (response.headers.get('x-frame-options')) problems.push(embedPath + ' still sends X-Frame-Options')
    }
  } catch (error) {
    problems.push(embedPath + ' check failed: ' + String(error?.message || error))
  }

  try {
    const response = await fetch(new URL(oembedPath, baseUrl), {
      headers: { ...headers, accept: 'application/json' },
      signal: AbortSignal.timeout(15000)
    })
    const body = await response.text()
    if ((response.status === 403 || response.status === 503) && response.headers.get('cf-mitigated')) {
      warn('edge challenged the oEmbed check; skipping')
      return problems
    }
    if (response.status !== 200) {
      problems.push(oembedPath + ' returned HTTP ' + response.status)
    } else {
      const type = response.headers.get('content-type') || ''
      if (!type.includes('application/json')) problems.push('oEmbed has content-type ' + type + ' (expected application/json)')
      if (response.headers.get('access-control-allow-origin') !== '*') problems.push('oEmbed is missing Access-Control-Allow-Origin: *')
      try {
        const payload = JSON.parse(body)
        if (payload.type !== 'rich' || !String(payload.html || '').includes('<iframe')) {
          problems.push('oEmbed response is not rich iframe JSON')
        }
      } catch {
        problems.push('oEmbed response is not valid JSON')
      }
    }
  } catch (error) {
    problems.push(oembedPath + ' check failed: ' + String(error?.message || error))
  }

  return problems
}

async function browserCheck ({ url, originIp }) {
  const { chromium } = await import('@playwright/test')
  const host = new URL(url).hostname
  const args = ['--no-sandbox']
  if (originIp) args.push('--host-resolver-rules=MAP ' + host + ' ' + originIp)

  const browser = await chromium.launch({ headless: true, args })
  try {
    const context = await browser.newContext({
      ignoreHTTPSErrors: Boolean(originIp),
      viewport: { width: 1280, height: 900 }
    })
    const page = await context.newPage()
    const pageErrors = []
    const consoleErrors = []
    page.on('pageerror', error => pageErrors.push(String(error)))
    page.on('console', message => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })

    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
    if (!response) throw new Error('no response')

    const headers = response.headers()
    if (response.status() >= 400) {
      const error = new Error('HTTP ' + response.status())
      error.challenge = Boolean(headers['cf-mitigated'])
      throw error
    }

    await page.waitForFunction(
      () => (document.querySelector('#q-app')?.children.length || 0) > 0,
      null,
      { timeout: 25000 }
    )

    const executed = await page.evaluate(async () => {
      window.__cspProbe = 0
      const img = document.createElement('img')
      img.setAttribute('onerror', 'window.__cspProbe += 1')
      img.src = '/__deploy_check_missing__'
      document.body.appendChild(img)
      await new Promise(resolve => setTimeout(resolve, 600))
      return window.__cspProbe
    })

    return {
      status: response.status(),
      cspProblems: checkCspHeader(headers['content-security-policy'] || ''),
      executed,
      pageErrors,
      cspViolations: consoleErrors.filter(message =>
        /Content Security Policy/i.test(message) &&
        !/Executing inline event handler violates/i.test(message)
      ),
      otherErrors: consoleErrors.filter(message =>
        !/Executing inline event handler violates|Failed to load resource|net::ERR_ABORTED/i.test(message)
      )
    }
  } finally {
    await browser.close()
  }
}


async function runtimeCheck (baseUrl) {
  const problems = []
  const checks = [
    ['/statics/ort/ort-wasm-simd-threaded.mjs', 'text/javascript'],
    ['/statics/ort/ort-wasm-simd-threaded.wasm', 'application/wasm'],
    ['/statics/ort/ort-wasm-simd-threaded.jsep.mjs', 'text/javascript'],
    ['/statics/ort/ort-wasm-simd-threaded.jsep.wasm', 'application/wasm']
  ]
  for (const [path, expected] of checks) {
    try {
      const response = await fetch(new URL(path, baseUrl), {
        headers: { 'user-agent': 'Banksia deploy check' },
        signal: AbortSignal.timeout(15000)
      })
      await response.body?.cancel()
      const type = response.headers.get('content-type') || ''
      if (response.status !== 200) problems.push(path + ' returned HTTP ' + response.status)
      else if (!type.startsWith(expected)) problems.push(path + ' has content-type ' + type + ' (expected ' + expected + ')')
    } catch (error) {
      problems.push(path + ': ' + String(error?.message || error))
    }
  }
  return problems
}

async function main () {
  if (process.env.VERIFY_SKIP === '1') {
    warn('skipped by VERIFY_SKIP=1')
    return
  }

  const url = process.env.VERIFY_URL || DEFAULT_URL
  const originIp = process.env.VERIFY_ORIGIN_IP || ''
  const failures = []

  // The legacy subdomain must keep working. A 200 means the app is still
  // served there; 301/308 is accepted if the host is later redirected.
  try {
    const legacy = await fetch(BRAND.legacyUrl + '/', {
      redirect: 'manual',
      headers: { 'user-agent': 'Banksia deploy check' }
    })
    if (![200, 301, 302, 307, 308].includes(legacy.status)) {
      failures.push('legacy host ' + BRAND.legacyHost + ' returned HTTP ' + legacy.status)
    }
  } catch (error) {
    warn('legacy host check failed: ' + error.message)
  }

  try {
    const edge = await edgeHeaders(url)
    if (edge.status >= 500) {
      failures.push('edge returned HTTP ' + edge.status)
    } else if (edge.challenge) {
      warn('edge returned a Cloudflare challenge; edge header check skipped')
    } else {
      const problems = checkCspHeader(edge.csp || '')
      if (problems.length) failures.push('edge CSP: ' + problems.join(', '))
    }
  } catch (error) {
    warn('edge fetch failed: ' + error.message)
  }

  try {
    for (const problem of await runtimeCheck(url)) failures.push(problem)
  } catch (error) {
    warn('runtime check failed: ' + error.message)
  }

  try {
    for (const problem of await routeCheck(url)) failures.push(problem)
  } catch (error) {
    warn('route check failed: ' + error.message)
  }

  try {
    for (const problem of await metadataCheck(url)) failures.push(problem)
  } catch (error) {
    warn('metadata check failed: ' + error.message)
  }

  try {
    for (const problem of await embedsCheck(url)) failures.push(problem)
  } catch (error) {
    warn('embeds check failed: ' + error.message)
  }

  try {
    for (const problem of await queryGatewayCheck(url)) failures.push(problem)
  } catch (error) {
    warn('query gateway check failed: ' + error.message)
  }

  let result
  let mode = 'edge'
  try {
    result = await browserCheck({ url })
  } catch (error) {
    if (!originIp) throw error
    warn('edge browser check failed (' + error.message + '), retrying origin ' + originIp)
    mode = 'origin'
    result = await browserCheck({ url, originIp })
  }

  if (result.cspProblems.length) failures.push(mode + ' CSP: ' + result.cspProblems.join(', '))
  if (result.executed > 0) failures.push('inline event handler executed (' + result.executed + ')')
  if (result.pageErrors.length) failures.push('page errors: ' + result.pageErrors.slice(0, 3).join(' | '))
  if (result.cspViolations.length) failures.push('unexpected CSP violations: ' + result.cspViolations.slice(0, 2).join(' | '))

  if (result.otherErrors.length) {
    warn(result.otherErrors.length + ' non-CSP console error(s), first: ' + result.otherErrors[0])
  }

  if (failures.length) {
    console.error('Deploy verification FAILED (' + mode + ')')
    for (const failure of failures) console.error('  - ' + failure)
    process.exitCode = 1
    return
  }

  console.log('Deploy verification passed (' + mode + ')')
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  main().catch((error) => {
    console.error('Deploy verification error:', error)
    process.exitCode = 1
  })
}
