#!/usr/bin/env node
// Optional SEO prerender for key static routes.
//
// Starts the built SPA on a temporary port, renders each key route with
// Chromium, extracts its metadata, and writes that metadata into the original
// application shell. The body is intentionally not snapshotted: a hard reload
// must never show stale/prerendered chain data before Vue mounts. A failure
// exits non-zero so a build or deploy cannot ship without the static shells;
// set ALLOW_PRERENDER_FAILURE=1 for local/offline work that does not need them
// (the SPA history fallback still works).
//
// A second, SSI-driven shell (__meta.html) is written for unbounded dynamic
// routes. nginx fills its page_* variables after validating the URL, so shared
// account/post/block/transaction links get route-specific metadata without
// server-side rendering.

import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { applyMetadata, buildMetadataTemplate, META_TEMPLATE_FILE, PRERENDER_ROUTES } from './lib/prerender-meta.mjs'
import { stripHomeSnapshot } from './lib/home-snapshot.mjs'

const PORT = 4188
const ROUTES = PRERENDER_ROUTES
const DIST = resolve(process.cwd(), 'dist/spa')
import { BRAND } from '../src/config/brand.js'
import { ignoreError } from '../src/utils/bestEffort.js'

const DEFAULT_TITLE = BRAND.name + ' — Hive block explorer'
const DEFAULT_DESCRIPTION = 'A block explorer and toolkit for the Hive blockchain: blocks, accounts, posts, witnesses, proposals, HBD, markets and API nodes.'
const DIRECTORY_INDEX_ROUTES = new Set(['/appearance', '/themes', '/settings/skin'])
const ALLOW_FAILURE = process.env.ALLOW_PRERENDER_FAILURE === '1'

// Strict by default: a missing browser or route failure means the deploy would
// ship without prerendered metadata, so it must not report success.
function fail (message) {
  if (ALLOW_FAILURE) {
    console.warn('Prerender skipped (ALLOW_PRERENDER_FAILURE=1):', message)
    return
  }
  console.error('Prerender failed:', message)
  console.error('Set ALLOW_PRERENDER_FAILURE=1 to continue without prerendered metadata (local/offline builds only).')
  process.exitCode = 1
}

async function waitForServer () {
  for (let i = 0; i < 40; i++) {
    try {
      const response = await fetch('http://127.0.0.1:' + PORT + '/')
      if (response.ok) return true
    } catch { ignoreError() }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return false
}

function outputFile (route) {
  if (route === '/') return resolve(DIST, 'index.html')
  return resolve(DIST, route.replace(/^\//, '') + '.html')
}

// Vue mounts asynchronously after domcontentloaded. Wait for the route's real
// metadata instead of a fixed sleep: a non-default title plus either a
// canonical link or a robots noindex tag. The home title intentionally matches
// the shell title, so it is detected through the mounted app instead. The wait
// is bounded; a slow route falls back to networkidle plus a short settle and
// is still captured (and fails the run below if the shell is wrong).
async function waitForRouteMetadata (page, route) {
  try {
    await page.waitForFunction(({ route, defaultTitle }) => {
      const title = document.title || ''
      const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || ''
      const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || ''
      const hasCanonicalOrNoindex = Boolean(canonical) || /noindex/i.test(robots)

      if (route === '/') {
        const mounted = Boolean(document.querySelector('#q-app')?.innerHTML.trim())
        return mounted && hasCanonicalOrNoindex
      }

      return title && title !== defaultTitle && hasCanonicalOrNoindex
    }, { route, defaultTitle: DEFAULT_TITLE }, { timeout: 5000 })
  } catch {
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(400)
  }
}

async function main () {
  const shell = await readFile(resolve(DIST, 'index.html'), 'utf8')

  // Always publish the dynamic metadata shell, even when a browser is not
  // available. Static route metadata degrades to the default title, but the
  // nginx locations keep working instead of returning 404.
  await writeFile(
    resolve(DIST, META_TEMPLATE_FILE),
    buildMetadataTemplate(stripHomeSnapshot(shell), { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION }),
    'utf8'
  )
  console.log('Dynamic metadata template written', META_TEMPLATE_FILE)

  const server = spawn(process.execPath, ['scripts/serve-dist.mjs'], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
    stdio: 'ignore'
  })

  let browser
  try {
    if (!(await waitForServer())) throw new Error('static server did not start')
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

    for (const route of ROUTES) {
      await page.goto('http://127.0.0.1:' + PORT + route, { waitUntil: 'domcontentloaded' })
      await waitForRouteMetadata(page, route)
      const metadata = await page.evaluate(() => {
        const content = (selector) => document.querySelector(selector)?.getAttribute('content') || ''
        const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')]
          .map(script => script.textContent.trim())
          .filter(Boolean)
          .join('\n')
        return {
          title: document.title,
          description: content('meta[name="description"]'),
          robots: content('meta[name="robots"]'),
          canonical: document.querySelector('link[rel="canonical"]')?.href || '',
          ogTitle: content('meta[property="og:title"]'),
          ogDescription: content('meta[property="og:description"]'),
          ogUrl: content('meta[property="og:url"]'),
          ogImage: content('meta[property="og:image"]'),
          ogType: content('meta[property="og:type"]'),
          twitterCard: content('meta[name="twitter:card"]'),
          twitterTitle: content('meta[name="twitter:title"]'),
          twitterDescription: content('meta[name="twitter:description"]'),
          twitterImage: content('meta[name="twitter:image"]'),
          jsonLd
        }
      })
      const html = applyMetadata(route === '/' ? shell : stripHomeSnapshot(shell), metadata)
      const file = outputFile(route)
      await mkdir(resolve(file, '..'), { recursive: true })
      await writeFile(file, html, 'utf8')
      if (DIRECTORY_INDEX_ROUTES.has(route)) {
        const directory = resolve(DIST, route.replace(/^\//, ''))
        await mkdir(directory, { recursive: true })
        await writeFile(resolve(directory, 'index.html'), html, 'utf8')
      }
      console.log('Metadata prerendered', route)
    }

  } catch (error) {
    fail(error.message)
  } finally {
    if (browser) await browser.close().catch(() => {})
    server.kill('SIGTERM')
  }
}

main().catch(error => {
  fail(error.message)
})
