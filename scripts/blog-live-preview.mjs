#!/usr/bin/env bun
// Preview a local blog theme against the real posts of a Hive account.
//
// A theme folder contains `blog.json` (the normalised blog settings) and
// `custom.css` (the human-editable stylesheet). This script fetches the
// account and its posts from Hive, merges the local theme into the account
// metadata, and serves the built SPA through the same mock JSON-RPC server as
// the checked-in demo. It never creates posts or fixture content.
//
//   bun scripts/blog-live-preview.mjs --dir demo/blog-banksia-io --account banksia-io --open
//   bun scripts/blog-live-preview.mjs --dir demo/blog-banksia-io --account banksia-io \
//     --screenshot /tmp/opencode/banksia-io.png --mode dark --mobile
//   bun scripts/blog-live-preview.mjs --dir demo/blog-banksia-io --account banksia-io --emit

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createDemoServer, DEMO_BOOT } from './blog-demo-data.mjs'
import { BLOG_MAX_CSS_DECODED } from '../src/config/blog.js'
import { encodeBlogCss } from '../src/services/blog/blogCss.js'
import { normalizeBlogSettings, sanitizeBlogCss } from '../src/services/blog/blogSettings.js'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DEFAULT_PORT = 4190

function arg (name, fallback = null) {
  const index = process.argv.indexOf(name)
  return index === -1 ? fallback : process.argv[index + 1] ?? true
}

function has (name) {
  return process.argv.includes(name)
}

async function rpc (method, params) {
  const response = await fetch('https://api.hive.blog', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  })
  if (!response.ok) throw new Error('Hive RPC returned ' + response.status)
  const body = await response.json()
  if (body.error) throw new Error(body.error.message || 'Hive RPC error')
  return body.result
}

function minifyCss (source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>])\s*/g, '$1')
    .trim()
}

function openBrowser (url) {
  const platform = process.platform
  let command
  let args
  if (platform === 'darwin') {
    command = 'open'
    args = [url]
  } else if (platform === 'win32') {
    command = 'cmd'
    args = ['/c', 'start', '', url]
  } else {
    command = 'xdg-open'
    args = [url]
  }
  const child = spawn(command, args, { detached: true, stdio: 'ignore' })
  child.on('error', () => console.log('Open ' + url + ' manually.'))
  child.unref()
}

async function main () {
  const dir = resolve(ROOT, String(arg('--dir', 'demo/blog-banksia-demo')))
  const accountName = String(arg('--account', '')).toLowerCase()
  const port = Number(arg('--port', DEFAULT_PORT))
  const mode = String(arg('--mode', 'dark'))
  const screenshot = arg('--screenshot')
  const mobile = has('--mobile')
  const width = Number(arg('--width', mobile ? 390 : 1440))
  const height = Number(arg('--height', mobile ? 844 : 980))
  const emit = has('--emit')
  const minify = has('--minify')
  const open = has('--open')

  if (!accountName) {
    console.error('Pass --account <hive-account>.')
    process.exitCode = 1
    return
  }
  if (!existsSync(resolve(dir, 'blog.json')) || !existsSync(resolve(dir, 'custom.css'))) {
    console.error('The theme folder needs blog.json and custom.css: ' + dir)
    process.exitCode = 1
    return
  }
  if (!existsSync(resolve(ROOT, 'dist/spa/index.html'))) {
    console.error('Build the SPA first: bun run build')
    process.exitCode = 1
    return
  }

  const blog = JSON.parse(await readFile(resolve(dir, 'blog.json'), 'utf8'))
  // custom.min.css is the publishable build of custom.css. The readable source
  // is over the compressed on-chain budget; the minified build fits it.
  let rawCss
  if (minify) {
    rawCss = minifyCss(await readFile(resolve(dir, 'custom.css'), 'utf8'))
    await writeFile(resolve(dir, 'custom.min.css'), rawCss + '\n')
    console.log('Wrote ' + resolve(dir, 'custom.min.css'))
  } else {
    const cssName = existsSync(resolve(dir, 'custom.min.css')) ? 'custom.min.css' : 'custom.css'
    rawCss = await readFile(resolve(dir, cssName), 'utf8')
    if (cssName === 'custom.min.css') {
      const [source, build] = await Promise.all([
        stat(resolve(dir, 'custom.css')),
        stat(resolve(dir, 'custom.min.css'))
      ])
      if (source.mtimeMs > build.mtimeMs) {
        console.warn('custom.css is newer than custom.min.css; pass --minify to rebuild the publishable CSS.')
      }
    }
  }
  const plainCss = sanitizeBlogCss(rawCss, { max: BLOG_MAX_CSS_DECODED })
  const storedCss = await encodeBlogCss(plainCss)
  const settings = { ...blog, css: storedCss }

  const accounts = await rpc('condenser_api.get_accounts', [[accountName]])
  const account = Array.isArray(accounts) ? accounts[0] : null
  if (!account) {
    console.error('@' + accountName + ' does not exist on Hive.')
    process.exitCode = 1
    return
  }
  const posts = await rpc('bridge.get_account_posts', { sort: 'blog', account: accountName, limit: 20 })

  let metadata = {}
  try { metadata = JSON.parse(account.posting_json_metadata || '{}') } catch {}
  const profile = metadata.profile || {}
  metadata.profile = profile
  metadata['banksia.io'] = { ...(metadata['banksia.io'] || {}), blog: settings }
  const themedAccount = { ...account, posting_json_metadata: JSON.stringify(metadata) }

  const validated = normalizeBlogSettings(settings, { account: themedAccount })
  if (!validated.ok) {
    console.error('The theme settings are invalid:\n' + validated.errors.join('\n'))
    process.exitCode = 1
    return
  }

  console.log('@' + accountName + ': ' + posts.length + ' posts, ' + plainCss.length + ' CSS chars → ' + storedCss.length + ' stored')
  if (emit) {
    const out = resolve(dir, 'blog.publish.json')
    await writeFile(out, JSON.stringify({
      account: accountName,
      cssSourceLength: plainCss.length,
      cssStoredLength: storedCss.length,
      settings: { ...validated.settings, updatedAt: new Date().toISOString() }
    }, null, 2) + '\n')
    console.log('Wrote ' + out)
  }

  const server = await createDemoServer({
    account: themedAccount,
    data: { posts, profile },
    port,
    host: accountName + '.localhost',
    boot: { ...DEMO_BOOT, imageProxy: 'hive' }
  })
  const baseUrl = server.url
  console.log('Theme preview: ' + baseUrl)

  if (open) {
    openBrowser(baseUrl)
    console.log('Open ' + baseUrl + '. Press Ctrl+C to stop.')
    await new Promise(resolveStop => {
      process.once('SIGINT', resolveStop)
      process.once('SIGTERM', resolveStop)
    })
    await server.close()
    return
  }

  if (!screenshot) {
    console.log('Pass --open or --screenshot <path>.')
    await server.close()
    return
  }

  let browser = null
  try {
    browser = await chromium.launch({ headless: true })
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 2,
      colorScheme: mode === 'light' ? 'light' : 'dark'
    })
    await context.addInitScript(readerMode => {
      try { localStorage.setItem('banksia:blog-mode', '__q_strn|' + readerMode) } catch {}
    }, mode)

    const page = await context.newPage()
    page.on('pageerror', error => console.error('Page error:', error.message))
    page.on('console', message => {
      if (message.type() === 'error' && !/analytics|consent/i.test(message.text())) {
        console.error('Console:', message.text())
      }
    })
    await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' })
    await page.locator('#blog-main').waitFor({ state: 'visible', timeout: 30000 })
    await page.locator('.blog-hero__title').waitFor({ state: 'visible', timeout: 30000 }).catch(() => {})
    await page.evaluate(() => document.fonts?.ready)
    await page.waitForTimeout(400)
    const essential = page.getByRole('button', { name: 'Essential only' })
    if (await essential.count()) await essential.first().click().catch(() => {})
    await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach(image => { image.loading = 'eager' }))
    await page.evaluate(async () => {
      const step = Math.max(400, window.innerHeight * 0.7)
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y)
        await new Promise(resolveWait => setTimeout(resolveWait, 70))
      }
      window.scrollTo(0, 0)
      await Promise.all([...document.images].map(image => image.complete ? null : new Promise(resolveWait => {
        const timer = setTimeout(resolveWait, 8000)
        const done = () => { clearTimeout(timer); resolveWait() }
        image.addEventListener('load', done, { once: true })
        image.addEventListener('error', done, { once: true })
      })))
    })
    await page.waitForTimeout(600)
    const out = isAbsolute(screenshot) ? screenshot : resolve(ROOT, screenshot)
    await page.screenshot({ path: out, fullPage: !mobile })
    console.log('Screenshot: ' + out)
  } finally {
    if (browser) await browser.close()
    await server.close()
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
