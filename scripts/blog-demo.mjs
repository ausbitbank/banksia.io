#!/usr/bin/env bun
// Local preview for the @banksia-demo journal.
//
// A real local server serves the built SPA and a same-origin Hive JSON-RPC
// endpoint, so the demo works in any browser (Firefox, Chrome, Safari) and
// resizes with the window. The only Playwright use is headless screenshots,
// axe checks and the responsive sweep.
//
// Usage:
//   bun scripts/blog-demo.mjs --open
//   bun scripts/blog-demo.mjs --open --browser firefox
//   bun scripts/blog-demo.mjs --screenshot /tmp/opencode/wild-index.png
//   bun scripts/blog-demo.mjs --responsive
//   bun scripts/blog-demo.mjs --emit-only
//
// The default serves dist/spa. Pass --build to rebuild first.

import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createDemoServer, DEMO_BOOT, loadDemo } from './blog-demo-data.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DEMO = resolve(ROOT, 'demo/blog-banksia-demo')
const DEFAULT_PORT = 4180

function arg (name, fallback = null) {
  const index = process.argv.indexOf(name)
  return index === -1 ? fallback : process.argv[index + 1] ?? true
}

function has (name) {
  return process.argv.includes(name)
}

async function buildIfNeeded (force) {
  if (!force && existsSync(resolve(ROOT, 'dist/spa/index.html'))) return
  console.log('Building the SPA…')
  await new Promise((resolveRun, reject) => {
    const child = spawn('bun', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolveRun() : reject(new Error('Build failed with exit code ' + code)))
  })
}

function openBrowser (url, browserName) {
  const platform = process.platform
  const name = String(browserName || '').toLowerCase()
  let command
  let args
  if (name === 'firefox') {
    command = 'firefox'
    args = [url]
  } else if (name === 'chrome' || name === 'chromium' || name === 'google-chrome') {
    command = platform === 'darwin' ? 'open' : (name === 'chromium' ? 'chromium' : 'google-chrome')
    args = platform === 'darwin' ? ['-a', 'Google Chrome', url] : [url]
  } else if (platform === 'darwin') {
    command = 'open'
    args = [url]
  } else if (platform === 'win32') {
    command = 'cmd'
    args = ['/c', 'start', '', url]
  } else {
    command = 'xdg-open'
    args = [url]
  }

  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' })
    child.on('error', () => console.log('Could not launch ' + command + '. Open ' + url + ' manually.'))
    child.unref()
  } catch {
    console.log('Could not launch a browser. Open ' + url + ' manually.')
  }
}

async function main () {
  const shouldBuild = has('--build')
  const port = Number(arg('--port', DEFAULT_PORT))
  const providedUrl = arg('--url')
  const open = has('--open') || has('--headed')
  const noOpen = has('--no-open')
  const browserName = arg('--browser', '')
  const screenshot = arg('--screenshot')
  const selector = arg('--selector')
  const path = String(arg('--path', '/'))
  const emit = has('--emit')
  const emitOnly = has('--emit-only')
  const mobile = has('--mobile')
  const mode = arg('--mode', '')
  const viewportWidth = Number(arg('--width', 1440))
  const viewportHeight = Number(arg('--height', 1100))
  const imageProxy = String(arg('--image-proxy', 'direct'))
  const axe = has('--axe')
  const viewportOnly = has('--viewport-only')
  const responsive = has('--responsive')

  await buildIfNeeded(shouldBuild)
  const { plainCss, storedCss, data, account, result } = await loadDemo()
  if (!result.ok) {
    console.error('Demo blog settings are invalid:\n' + result.errors.join('\n'))
    process.exitCode = 1
    return
  }

  console.log('Custom CSS: ' + plainCss.length + ' source chars → ' + storedCss.length + ' stored chars')
  if (emit || emitOnly) {
    const path = resolve(DEMO, 'blog.publish.json')
    await writeFile(path, JSON.stringify({
      account: account.name,
      cssSourceLength: plainCss.length,
      cssStoredLength: storedCss.length,
      settings: result.settings
    }, null, 2) + '\n')
    console.log('Wrote ' + path)
  }
  if (emitOnly) return

  let demoServer = null
  let baseUrl = providedUrl
  if (!baseUrl) {
    try {
      demoServer = await createDemoServer({
        account,
        data,
        port,
        boot: { ...DEMO_BOOT, imageProxy }
      })
    } catch (error) {
      if (error?.code === 'EADDRINUSE') {
        console.error('Port ' + port + ' is already serving a demo. Open http://banksia-demo.localhost:' + port + ' or pass --port <number>.')
        process.exitCode = 1
        return
      }
      throw error
    }
    baseUrl = demoServer.url
    console.log('Demo server: ' + baseUrl)
  }

  if (open) {
    if (!noOpen) openBrowser(baseUrl, browserName)
    console.log('Open ' + baseUrl + ' in your browser. Press Ctrl+C to stop the demo server.')
    await new Promise(resolveStop => {
      process.once('SIGINT', resolveStop)
      process.once('SIGTERM', resolveStop)
    })
    if (demoServer) await demoServer.close()
    return
  }

  let browser = null
  try {
    browser = await chromium.launch({ headless: true })
    const context = await browser.newContext({
      viewport: { width: viewportWidth, height: viewportHeight },
      deviceScaleFactor: 2
    })
    if (mode === 'light' || mode === 'dark') {
      await context.addInitScript(readerMode => {
        localStorage.setItem('banksia:blog-mode', '__q_strn|' + readerMode)
      }, mode)
    }

    const page = await context.newPage()
    page.on('pageerror', error => console.error('Page error:', error.message))
    page.on('console', message => {
      if (message.type() === 'error') console.error('Console:', message.text())
    })

    const targetPath = path.startsWith('/') ? path : '/' + path
    await page.goto(baseUrl + targetPath, { waitUntil: 'domcontentloaded' })
    await page.locator('#blog-main').waitFor({ state: 'visible', timeout: 30000 })
    if (targetPath === '/') await page.locator('.blog-hero__title').waitFor({ state: 'visible', timeout: 30000 })
    await page.evaluate(() => document.fonts?.ready)
    await page.waitForTimeout(500)

    // Card images are lazy-loaded. Force them eager for the screenshot, then
    // walk the document so the full-page capture shows a finished page.
    await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach(image => { image.loading = 'eager' }))
    await page.evaluate(async () => {
      const step = Math.max(400, window.innerHeight * 0.7)
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y)
        await new Promise(resolveWait => setTimeout(resolveWait, 80))
      }
      window.scrollTo(0, 0)
      await Promise.all([...document.images].map(image => {
        if (image.complete) return null
        return new Promise(resolveWait => {
          const timer = setTimeout(resolveWait, 2500)
          const done = () => {
            clearTimeout(timer)
            resolveWait()
          }
          image.addEventListener('load', done, { once: true })
          image.addEventListener('error', done, { once: true })
        })
      }))
    })
    await page.waitForTimeout(600)
    const brokenImages = await page.evaluate(() => [...document.images]
      .filter(image => image.complete && image.naturalWidth === 0)
      .map(image => image.currentSrc || image.src))
    if (brokenImages.length) console.warn('Broken images:', brokenImages)

    const axeAudit = async (label) => {
      const axeSource = await readFile(resolve(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8')
      await page.addScriptTag({ content: axeSource })
      const violations = await page.evaluate(async () => {
        const result = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
        })
        return result.violations.map(item => ({
          id: item.id,
          impact: item.impact,
          nodes: item.nodes.length,
          targets: item.nodes.slice(0, 6).map(node => node.target?.join(' '))
        }))
      })
      console.log(violations.length
        ? 'Axe ' + label + ' violations: ' + JSON.stringify(violations, null, 2)
        : 'Axe ' + label + ': clean')
    }

    if (responsive) {
      const widths = [1920, 1600, 1440, 1366, 1280, 1100, 1024, 900, 768, 701, 700, 600, 480, 390, 360, 320]
      let failures = 0
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        await page.waitForTimeout(180)
        const info = await page.evaluate(() => {
          const hero = document.querySelector('.blog-hero__title')?.getBoundingClientRect()
          const header = document.querySelector('.blog-header')?.getBoundingClientRect()
          return {
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            heroLeft: hero?.left ?? 0,
            heroRight: hero?.right ?? 0,
            headerHeight: header?.height ?? 0
          }
        })
        const overflow = info.scrollWidth > info.innerWidth + 1
        const heroOutside = info.heroRight > info.innerWidth + 1 || info.heroLeft < -1
        if (overflow || heroOutside) failures += 1
        if (overflow) {
          const overflowers = await page.evaluate(() => [...document.querySelectorAll('body *')]
            .map(element => {
              const rect = element.getBoundingClientRect()
              return {
                tag: element.tagName,
                className: typeof element.className === 'string' ? element.className : '',
                left: Math.round(rect.left),
                right: Math.round(rect.right),
                width: Math.round(rect.width),
                overflowX: getComputedStyle(element).overflowX
              }
            })
            .filter(item => item.width > 0 && item.right > window.innerWidth + 1)
            .sort((left, right) => right.right - left.right)
            .slice(0, 8))
          console.log('  overflowers ' + JSON.stringify(overflowers))
        }
        console.log(
          String(width) + 'px  scroll ' + info.scrollWidth + '/' + info.innerWidth +
          '  hero ' + Math.round(info.heroLeft) + '-' + Math.round(info.heroRight) +
          '  header ' + Math.round(info.headerHeight) +
          (overflow ? '  OVERFLOW' : '') +
          (heroOutside ? '  HERO-OUT' : '')
        )
      }
      if (failures) {
        console.error('Responsive failures: ' + failures)
        process.exitCode = 1
      }
      await page.setViewportSize({ width: viewportWidth, height: viewportHeight })
      await page.waitForTimeout(180)
    }

    if (axe) await axeAudit('desktop')

    if (screenshot) {
      const basePath = isAbsolute(screenshot) ? screenshot : resolve(ROOT, screenshot)
      const suffix = (targetPath === '/' ? '' : '-' + targetPath.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')) + (mode ? '-' + mode : '')
      const out = basePath.replace(/\.png$/, suffix + '.png')
      if (selector) {
        await page.evaluate(() => { const header = document.querySelector('.blog-header'); if (header) header.style.visibility = 'hidden' })
        await page.locator(selector).last().screenshot({ path: out })
        console.log('Element screenshot: ' + out)
      } else {
        await page.screenshot({ path: out, fullPage: !viewportOnly })
        console.log('Screenshot: ' + out)
      }
      if (mobile) {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.waitForTimeout(400)
        if (axe) await axeAudit('mobile')
        const mobilePath = out.replace(/\.png$/, '-mobile.png')
        await page.screenshot({ path: mobilePath, fullPage: !viewportOnly })
        console.log('Screenshot: ' + mobilePath)
      }
    }
  } finally {
    if (browser) await browser.close()
    if (demoServer) await demoServer.close()
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
