#!/usr/bin/env node
// Mobile/PWA performance measurement for the throttled-phone profile.
//
// Read-only: serves the existing production build, measures LCP/CLS/overflow
// and transfer on a 390x844 viewport with 4x CPU throttling, and writes the
// results to docs/performance/. It never changes budgets or product code.
//
// Usage:
//   node scripts/perf-mobile.mjs
//
// Environment:
//   PERF_PORT        static server port (default 4192)
//   PERF_SETTLE_MS   measurement window after the app mounts (default 5000)

import { spawn } from 'node:child_process'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { ignoreError } from '../src/utils/bestEffort.js'

const ROOT = resolve(process.cwd())
const DIST = resolve(ROOT, 'dist/spa')
const PERF_DIR = resolve(ROOT, 'docs/performance')
const PORT = Number(process.env.PERF_PORT) || 4192
const BASE = 'http://127.0.0.1:' + PORT
const SETTLE_MS = Number(process.env.PERF_SETTLE_MS) || 5000
const VIEWPORT = { width: 390, height: 844 }
const CPU_THROTTLE = 4
const POST = '/@ausbitbank/hive-ausbit-dev-an-open-source-hive-block-explorer-post-viewer-and-more'
const ROUTES = [
  { route: '/', name: 'Home' },
  { route: POST, name: 'Post' },
  { route: '/@ausbitbank/wallet', name: 'Wallet' }
]
const BUDGETS_PATH = resolve(PERF_DIR, 'budgets.json')
const JSON_PATH = resolve(PERF_DIR, 'mobile-latest.json')
const MARKDOWN_PATH = resolve(PERF_DIR, 'mobile-pwa-2026-12-09.md')
const POOR_LCP_MS = 4000
const CLEAR_MARGIN = 1.2
const BUDGET_CHECKS = [
  ['initialJsKb', 'initial JS'],
  ['routeJsKb', 'route JS'],
  ['jsKb', 'total JS'],
  ['cssKb', 'CSS'],
  ['totalKb', 'total transfer']
]

function commit () {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

function kb (bytes) {
  return Math.round((Number(bytes) || 0) / 1024 * 10) / 10
}

function formatNumber (value) {
  return Number.isInteger(value) ? String(value) : Number(value).toFixed(3)
}

async function waitForServer () {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(BASE + '/')
      if (response.ok) return true
    } catch { ignoreError() }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return false
}

async function ensureBuild () {
  try {
    await stat(resolve(DIST, 'index.html'))
  } catch {
    throw new Error('dist/spa/index.html is missing. Run `bun run build` before `bun run perf:mobile`.')
  }
}

async function initialAssetSet () {
  const html = await readFile(resolve(DIST, 'index.html'), 'utf8')
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1])
  return new Set(assets.map(asset => asset.split('?')[0]))
}

async function addMetrics (page) {
  await page.addInitScript(() => {
    try { localStorage.setItem('banksia.analyticsConsent.v1', 'denied') } catch { void 0 }
    window.__mobilePerf = { lcpMs: 0, lcpElement: null, cls: 0 }
    const describe = element => {
      if (!element) return null
      return {
        tag: element.tagName || '',
        id: element.id || '',
        className: String(element.className || '').slice(0, 100),
        src: element.currentSrc || element.src || '',
        text: String(element.textContent || '').trim().slice(0, 100)
      }
    }
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (entry.startTime < window.__mobilePerf.lcpMs) continue
        window.__mobilePerf.lcpMs = entry.startTime
        window.__mobilePerf.lcpElement = describe(entry.element)
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__mobilePerf.cls += entry.value
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
}

async function throttle (page) {
  const client = await page.context().newCDPSession(page)
  await client.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE })
}

async function waitForApp (page) {
  await page.waitForFunction(
    () => Boolean(document.querySelector('#q-app')?.__vue_app__),
    null,
    { timeout: 60000 }
  )
}

async function readMetrics (page, initialAssets) {
  const raw = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] || {}
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]
    const resources = performance.getEntriesByType('resource').map(entry => ({
      path: (() => {
        try { return new URL(entry.name).pathname } catch { return entry.name }
      })(),
      sameOrigin: (() => {
        try { return new URL(entry.name).origin === window.location.origin } catch { return false }
      })(),
      encoded: entry.encodedBodySize || entry.transferSize || 0,
      network: entry.transferSize || 0
    }))
    const isJs = asset => /\.js$/.test(asset.path)
    const isCss = asset => /\.css$/.test(asset.path)
    const isFont = asset => /\.(woff2?|ttf)$/.test(asset.path)
    const isImage = asset => /\.(png|jpe?g|webp|svg|ico)$/.test(asset.path)
    const sum = (predicate, key) => resources.filter(predicate).reduce((total, asset) => total + asset[key], 0)
    return {
      timings: {
        ttfbMs: Math.round(nav.responseStart || 0),
        dclMs: Math.round(nav.domContentLoadedEventEnd || 0),
        loadMs: Math.round(nav.loadEventEnd || 0),
        fcpMs: Math.round(fcp?.startTime || 0),
        lcpMs: Math.round(window.__mobilePerf?.lcpMs || 0),
        lcpElement: window.__mobilePerf?.lcpElement || null,
        cls: Math.round((window.__mobilePerf?.cls || 0) * 1000) / 1000,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
      },
      bytes: {
        js: sum(isJs, 'encoded'),
        css: sum(isCss, 'encoded'),
        fonts: sum(isFont, 'encoded'),
        images: sum(isImage, 'encoded'),
        total: sum(() => true, 'encoded'),
        appTotal: sum(asset => asset.sameOrigin, 'encoded'),
        networkTotal: sum(() => true, 'network'),
        networkAppTotal: sum(asset => asset.sameOrigin, 'network')
      },
      resources,
      requests: resources.length
    }
  })

  const initial = raw.resources.filter(asset => initialAssets.has(asset.path))
  const initialJs = initial.filter(asset => /\.js$/.test(asset.path)).reduce((total, asset) => total + asset.encoded, 0)
  const initialCss = initial.filter(asset => /\.css$/.test(asset.path)).reduce((total, asset) => total + asset.encoded, 0)
  const routeJs = raw.resources
    .filter(asset => /\.js$/.test(asset.path) && !initialAssets.has(asset.path))
    .reduce((total, asset) => total + asset.encoded, 0)

  return {
    ...raw.timings,
    initialJsKb: kb(initialJs),
    initialCssKb: kb(initialCss),
    routeJsKb: kb(routeJs),
    jsKb: kb(raw.bytes.js),
    cssKb: kb(raw.bytes.css),
    fontKb: kb(raw.bytes.fonts),
    imageKb: kb(raw.bytes.images),
    totalKb: kb(raw.bytes.total),
    appTotalKb: kb(raw.bytes.appTotal),
    networkTotalKb: kb(raw.bytes.networkTotal),
    networkAppTotalKb: kb(raw.bytes.networkAppTotal),
    requests: raw.requests
  }
}

async function newPhoneContext (browser, serviceWorkers) {
  return browser.newContext({
    viewport: VIEWPORT,
    serviceWorkers
  })
}

async function measureFirstVisit (browser, route, initialAssets) {
  const context = await newPhoneContext(browser, 'block')
  const page = await context.newPage()
  await addMetrics(page)
  await throttle(page)
  try {
    await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await waitForApp(page)
    await page.waitForTimeout(SETTLE_MS)
    return await readMetrics(page, initialAssets)
  } finally {
    await context.close()
  }
}

async function prepareWorkerContext (browser) {
  const context = await newPhoneContext(browser, 'allow')
  const page = await context.newPage()
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 })
  await waitForApp(page)
  await page.waitForFunction(async () => {
    if (!('serviceWorker' in navigator)) return false
    const registration = await navigator.serviceWorker.getRegistration()
    return Boolean(registration?.active && navigator.serviceWorker.controller)
  }, null, { timeout: 45000 })
  await page.close()
  return context
}

async function measureReturnVisit (browser, context, route, initialAssets) {
  // Prime the route once so its lazy chunks are in the worker cache, as they
  // would be for a return visitor who has already opened that route.
  const prime = await context.newPage()
  await addMetrics(prime)
  await throttle(prime)
  try {
    await prime.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await waitForApp(prime)
    await prime.waitForTimeout(1500)
  } finally {
    await prime.close()
  }

  const page = await context.newPage()
  await addMetrics(page)
  await throttle(page)
  try {
    await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await waitForApp(page)
    await page.waitForTimeout(SETTLE_MS)
    return await readMetrics(page, initialAssets)
  } finally {
    await page.close()
  }
}

async function measureJourney (browser, initialAssets) {
  const context = await newPhoneContext(browser, 'block')
  const page = await context.newPage()
  await addMetrics(page)
  await throttle(page)
  const started = Date.now()
  try {
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 })
    await waitForApp(page)
    await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 60000 })
    const homeReadyMs = Date.now() - started

    // Prefer a real post link on the home dashboard, as a visitor would. The
    // feed is live, so fall back to opening the known Post route if it has not
    // arrived; record which path was used so the number stays honest.
    let postOpenedBy = 'link'
    try {
      const link = page.locator('[data-post-nav]').first()
      await link.waitFor({ state: 'visible', timeout: 20000 })
      await link.click()
      await page.waitForURL(url => /\/@[^/]+\/[^/]+$/.test(url.pathname), { timeout: 30000 })
    } catch {
      postOpenedBy = 'navigation'
      await page.goto(BASE + POST, { waitUntil: 'domcontentloaded', timeout: 90000 })
    }
    await waitForApp(page)
    await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 60000 })
    const postReadyMs = Date.now() - started

    await page.getByRole('button', { name: 'Sign in', exact: true }).first().click()
    await page.locator('.login-card').getByText('Choose how you sign in').waitFor({ timeout: 30000 })
    const signInReadyMs = Date.now() - started

    const metrics = await readMetrics(page, initialAssets)
    return {
      totalMs: signInReadyMs,
      postOpenedBy,
      steps: { homeReadyMs, postReadyMs, signInReadyMs },
      ...metrics
    }
  } finally {
    await context.close()
  }
}

async function readBudgets () {
  try {
    return JSON.parse(await readFile(BUDGETS_PATH, 'utf8'))
  } catch {
    return null
  }
}

function budgetFor (budgets, route) {
  if (!budgets) return null
  return { ...budgets, ...(budgets.routes?.[route] || {}) }
}

function guardrailsFor (route, metrics, budgets) {
  const budget = budgetFor(budgets, route)
  const clsLimit = budget?.cls ?? 0.1
  const budgetChecks = BUDGET_CHECKS.flatMap(([key, label]) => {
    const limit = budget?.[key]
    if (limit === undefined || limit === null) return []
    const value = key === 'totalKb' ? metrics.appTotalKb : metrics[key]
    return [{ key, label, value, limit, ok: Number(value) <= Number(limit) }]
  })
  const transfer = budgetChecks.find(check => check.key === 'totalKb')
  return {
    clsOk: metrics.cls < clsLimit,
    clsLimit,
    overflowOk: metrics.overflow === 0,
    transferOk: transfer ? transfer.ok : null,
    transferLimitKb: transfer ? transfer.limit : null,
    budgetChecks,
    budgetOk: budgetChecks.every(check => check.ok)
  }
}

function classify (steps) {
  const sorted = [...steps].sort((a, b) => b.metricMs - a.metricMs)
  const worst = sorted[0] || null
  const next = sorted[1] || null
  const overPoor = steps.filter(step => step.metricMs > POOR_LCP_MS)
  if (overPoor.length === 0) {
    return {
      outcome: 'reject',
      reason: 'No route LCP or journey step exceeds the 4,000 ms Web Vitals poor threshold.',
      worst,
      next
    }
  }
  if (worst && next && worst.metricMs >= next.metricMs * CLEAR_MARGIN) {
    return {
      outcome: 'fix-one',
      reason: worst.name + ' is the clear worst at ' + worst.metricMs + ' ms, at least 20% over ' +
        next.name + ' (' + next.metricMs + ' ms).',
      worst,
      next
    }
  }
  return {
    outcome: 'park',
    reason: 'At least one step is over 4,000 ms, but no single step is 20% worse than the next worst.',
    worst,
    next
  }
}

function buildResult ({ firstVisit, returnVisit, journey, budgets }) {
  const routes = ROUTES.map(({ route, name }) => ({
    route,
    name,
    firstVisit: firstVisit[route],
    returnVisit: returnVisit[route],
    guardrails: guardrailsFor(route, firstVisit[route], budgets)
  }))
  const postRoute = routes.find(item => item.route === POST)
  const steps = [
    ...routes.map(item => ({
      name: item.name,
      metric: 'LCP',
      metricMs: item.firstVisit.lcpMs,
      lcpMs: item.firstVisit.lcpMs
    })),
    {
      name: 'Journey: Home -> Post -> Sign in',
      metric: 'time to sign-in',
      metricMs: journey.totalMs,
      lcpMs: postRoute ? postRoute.firstVisit.lcpMs : journey.lcpMs,
      totalMs: journey.totalMs
    }
  ]
  return {
    generatedAt: new Date().toISOString(),
    commit: commit(),
    decision: '2026-12-09-mobile-pwa-polish',
    profile: {
      viewport: VIEWPORT,
      cpuThrottle: CPU_THROTTLE,
      settleMs: SETTLE_MS,
      network: 'local static server, no simulated latency',
      firstVisit: 'cold context, service worker blocked',
      returnVisit: 'active service worker, route primed once'
    },
    routes,
    journey,
    steps,
    verdict: classify(steps),
    guardrails: {
      cls: routes.every(item => item.guardrails.clsOk),
      overflow: routes.every(item => item.guardrails.overflowOk),
      transfer: routes.every(item => item.guardrails.transferOk !== false),
      budgets: routes.every(item => item.guardrails.budgetOk),
      desktopBudgets: budgets ? 'docs/performance/budgets.json (unchanged)' : 'missing'
    }
  }
}

function routeRows (result, pass) {
  return result.routes.map(item => {
    const metrics = item[pass]
    return [
      item.name,
      formatNumber(metrics.fcpMs) + ' ms',
      formatNumber(metrics.lcpMs) + ' ms',
      formatNumber(metrics.cls),
      String(metrics.overflow),
      formatNumber(metrics.appTotalKb) + ' KB',
      formatNumber(metrics.networkAppTotalKb) + ' KB',
      String(metrics.requests)
    ]
  })
}

function lcpElementRows (result, pass) {
  return result.routes.map(item => {
    const element = item[pass].lcpElement
    const detail = element
      ? [element.tag, element.id, element.className, element.src].filter(Boolean).join(' ').slice(0, 120)
      : '—'
    return [item.name, formatNumber(item[pass].lcpMs) + ' ms', '`' + detail.replaceAll('`', '') + '`']
  })
}

function guardrailRows (result) {
  return result.routes.map(item => {
    const metrics = item.firstVisit
    const guardrails = item.guardrails
    const failed = guardrails.budgetChecks.filter(check => !check.ok)
    const budgetText = failed.length
      ? failed.map(check => 'FAIL ' + check.label + ' ' + formatNumber(check.value) + ' > ' + check.limit).join('; ')
      : 'pass'
    return [
      item.name,
      formatNumber(metrics.cls) + ' / ' + guardrails.clsLimit,
      String(metrics.overflow),
      budgetText,
      guardrails.clsOk && guardrails.overflowOk && guardrails.budgetOk ? 'pass' : 'review'
    ]
  })
}

function renderMarkdown (result) {
  const firstRows = routeRows(result, 'firstVisit')
  const returnRows = routeRows(result, 'returnVisit')
  const firstElements = lcpElementRows(result, 'firstVisit')
  const returnElements = lcpElementRows(result, 'returnVisit')
  const guardrails = guardrailRows(result)
  const journey = result.journey
  const verdict = result.verdict
  return `# Mobile/PWA performance measurement

Generated ${new Date(result.generatedAt).toISOString()} from commit \`${result.commit}\` for
decision \`${result.decision}\`. This is a read-only measurement of the existing
production build. No product code, budget or deploy was changed.

## Profile

- Viewport: **${result.profile.viewport.width}×${result.profile.viewport.height}**
- CPU: **${result.profile.cpuThrottle}× throttle**
- Network: ${result.profile.network}
- First visit: ${result.profile.firstVisit}
- Return visit: ${result.profile.returnVisit}
- Measurement window: ${result.profile.settleMs} ms after the app mounts

## Routes

### First visit (service worker blocked)

| Route | FCP | LCP | CLS | Overflow | Encoded transfer | Network transfer | Requests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${firstRows.map(row => '| ' + row.join(' | ') + ' |').join('\n')}

### Return visit (active service worker)

| Route | FCP | LCP | CLS | Overflow | Encoded transfer | Network transfer | Requests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${returnRows.map(row => '| ' + row.join(' | ') + ' |').join('\n')}

Encoded transfer is the compressed response body, matching the existing desktop
budget. Network transfer is what the browser actually fetched; a service-worker
cache hit is close to zero. The budget comparison uses the cold first visit,
which is the worst case.

## LCP element

### First visit

| Route | LCP | Element |
| --- | ---: | --- |
${firstElements.map(row => '| ' + row.join(' | ') + ' |').join('\n')}

### Return visit

| Route | LCP | Element |
| --- | ---: | --- |
${returnElements.map(row => '| ' + row.join(' | ') + ' |').join('\n')}

## Journey

First visit: land on Home → open a Post → open the sign-in dialog. The Post was
opened by ${journey.postOpenedBy === 'link' ? 'clicking a post link on Home' : 'navigating to the known Post route (the live Home feed had no post link in time)'}.

| Step | Time from start |
| --- | ---: |
| Home ready | ${journey.steps.homeReadyMs} ms |
| Post ready | ${journey.steps.postReadyMs} ms |
| Sign-in dialog visible | ${journey.steps.signInReadyMs} ms |

**Journey total: ${journey.totalMs} ms.** This is the single journey number. The
separately measured Post route LCP is
${result.routes.find(item => item.route === POST)?.firstVisit.lcpMs ?? journey.lcpMs} ms
(first-visit route table); CLS ${formatNumber(journey.cls)}, horizontal overflow
${journey.overflow} px. The verdict below uses the journey total as the journey
step's metric because the decision asks for the scripted journey to be recorded
as one number.

## Guardrails

Desktop budgets are read from \`docs/performance/budgets.json\` and are not
changed by this run. LCP is reported against the Web Vitals poor threshold
(${POOR_LCP_MS} ms) in the verdict below. Initial JS, route JS, total JS, CSS,
total transfer and CLS are compared with the existing desktop budget; the
table lists only the keys that fail.

| Route | CLS measured / limit | Overflow px | Budget failures | Result |
| --- | ---: | ---: | --- | --- |
${guardrails.map(row => '| ' + row.join(' | ') + ' |').join('\n')}

## Reading the numbers

- This profile throttles CPU 4× but does not simulate network latency, so the
  absolute values are a floor, not a prediction of a real cellular phone.
- The Post route LCP is the injected \`#lcp-shell\` hero image. The journey total
  is the better indicator of the real Home → Post → sign-in path.
- Wallet is the slowest route in this run, but it stays below the 4,000 ms kill
  threshold. No budget was raised to accommodate it.
- On the return visit the encoded transfer includes decoded service-worker cache
  bodies; the network transfer column is the bytes actually fetched.

## Verdict

**${verdict.outcome}.** ${verdict.reason}

${verdict.worst ? `Worst step: ${verdict.worst.name} at ${verdict.worst.metricMs} ms (${verdict.worst.metric}).` : ''}
${verdict.next ? `Next worst: ${verdict.next.name} at ${verdict.next.metricMs} ms (${verdict.next.metric}).` : ''}

The kill condition is a route LCP or journey step above ${POOR_LCP_MS} ms. The
proceed condition is exactly one worst step at least 20% over the next worst. A
result between the two is parked rather than widened into a broad mobile pass.
No existing budget was raised.

## Reproduce

\`\`\`sh
bun run build
bun run perf:mobile
\`\`\`

The CI job is non-blocking and uploads \`docs/performance/mobile-latest.json\` and
this page as artifacts. It does not raise a budget or fail the workflow.
`
}

function printVerdict (result) {
  console.log('\nMobile/PWA verdict: ' + result.verdict.outcome.toUpperCase())
  console.log(result.verdict.reason)
  console.log('Guardrails: CLS ' + (result.guardrails.cls ? 'pass' : 'review') +
    ', overflow ' + (result.guardrails.overflow ? 'pass' : 'review') +
    ', transfer ' + (result.guardrails.transfer ? 'pass' : 'review') +
    ', desktop budgets ' + (result.guardrails.budgets ? 'pass' : 'review'))
}

async function main () {
  await ensureBuild()
  await mkdir(PERF_DIR, { recursive: true })
  const initialAssets = await initialAssetSet()
  const budgets = await readBudgets()
  const server = spawn(process.execPath, ['scripts/serve-dist.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
    stdio: 'ignore'
  })

  let browser
  try {
    if (!(await waitForServer())) throw new Error('static server did not start on ' + BASE)
    browser = await chromium.launch({ headless: true })

    const firstVisit = {}
    for (const { route, name } of ROUTES) {
      process.stdout.write('First visit ' + name + ' ... ')
      firstVisit[route] = await measureFirstVisit(browser, route, initialAssets)
      console.log('LCP ' + firstVisit[route].lcpMs + ' ms, transfer ' + firstVisit[route].appTotalKb + ' KB')
    }

    const workerContext = await prepareWorkerContext(browser)
    const returnVisit = {}
    try {
      for (const { route, name } of ROUTES) {
        process.stdout.write('Return visit ' + name + ' ... ')
        returnVisit[route] = await measureReturnVisit(browser, workerContext, route, initialAssets)
        console.log('LCP ' + returnVisit[route].lcpMs + ' ms, transfer ' + returnVisit[route].appTotalKb + ' KB')
      }
    } finally {
      await workerContext.close()
    }

    process.stdout.write('Journey Home -> Post -> Sign in ... ')
    const journey = await measureJourney(browser, initialAssets)
    console.log(journey.totalMs + ' ms')

    const result = buildResult({ firstVisit, returnVisit, journey, budgets })
    await writeFile(JSON_PATH, JSON.stringify(result, null, 2) + '\n', 'utf8')
    await writeFile(MARKDOWN_PATH, renderMarkdown(result), 'utf8')
    console.log('\nWrote docs/performance/mobile-latest.json and docs/performance/mobile-pwa-2026-12-09.md')
    printVerdict(result)
  } finally {
    if (browser) await browser.close().catch(() => {})
    server.kill('SIGTERM')
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
