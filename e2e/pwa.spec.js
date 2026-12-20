import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test, expect } from './fixtures.js'
import { waitForApp, waitForSettledPage } from './helpers.js'

const SW_PATH = resolve(process.cwd(), 'dist/spa/sw.js')
const VERSION_PATH = resolve(process.cwd(), 'dist/spa/version.json')

test('PWA manifest has install prerequisites and offline assets are published', async ({ page, request }) => {
  const manifest = await request.get('/manifest.webmanifest')
  expect(manifest.status()).toBe(200)
  const data = await manifest.json()
  expect(data.name).toContain('Banksia')
  expect(data.start_url).toBe('/')
  expect(data.scope).toBe('/')
  expect(data.display).toBe('standalone')
  expect(data.icons.some(icon => icon.sizes === '192x192')).toBe(true)
  expect(data.icons.some(icon => icon.sizes === '512x512')).toBe(true)
  for (const icon of data.icons) {
    expect((await request.get(icon.src)).status()).toBe(200)
  }

  expect((await request.get('/feed.xml')).status()).toBe(200)
  expect((await request.get('/sw.js')).status()).toBe(200)
  expect((await request.get('/offline.html')).status()).toBe(200)

  await page.goto('/')
  await waitForApp(page)
  await expect.poll(async () => page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false
    const registration = await navigator.serviceWorker.getRegistration()
    return Boolean(registration)
  }), { timeout: 20000 }).toBe(true)
})

test('offline navigation is served by the cached app shell', async ({ page }) => {
  test.setTimeout(120000)
  await page.goto('/')
  await waitForApp(page)
  await expect.poll(async () => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    return Boolean(registration?.active && navigator.serviceWorker.controller)
  }), { timeout: 30000 }).toBe(true)

  // Reload once under the active worker, then visit the target route online so
  // its lazy chunks and fonts are cached by the service worker before the
  // navigation goes offline.
  await page.reload()
  await waitForApp(page)
  await page.goto('/blocks')
  await waitForApp(page)
  await waitForSettledPage(page)

  await page.context().setOffline(true)
  try {
    await page.goto('/blocks', { waitUntil: 'domcontentloaded', timeout: 30000 })
    await expect(page.locator('.q-header')).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30000 })
    await expect(page.locator('.q-page')).toBeVisible()
  } finally {
    await page.context().setOffline(false)
  }
})

test('service-worker updates stay silent and never reload an open tab', async ({ page }) => {
  test.setTimeout(120000)
  const originalWorker = await readFile(SW_PATH, 'utf8')
  const originalVersion = await readFile(VERSION_PATH, 'utf8')
  await page.addInitScript(() => {
    try { window.localStorage.setItem('banksia.analyticsConsent.v1', 'denied') } catch { void 0 }
    const loads = Number(sessionStorage.getItem('swUpdateLoads') || 0) + 1
    sessionStorage.setItem('swUpdateLoads', String(loads))
  })

  await page.goto('/')
  await waitForApp(page)
  await expect.poll(async () => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    return Boolean(registration?.active && navigator.serviceWorker.controller)
  }), { timeout: 30000 }).toBe(true)

  const version = JSON.parse(originalVersion)
  try {
    await writeFile(SW_PATH, originalWorker + '\n// e2e update marker\n', 'utf8')
    await writeFile(VERSION_PATH, JSON.stringify({
      ...version,
      id: 'e2e-20000101T000000Z-stale'
    }, null, 2) + '\n', 'utf8')

    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await expect.poll(async () => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration()
      return Boolean(registration?.waiting)
    }), { timeout: 40000 }).toBe(true)

    const loadsBeforeSettle = await page.evaluate(() => Number(sessionStorage.getItem('swUpdateLoads')))
    await waitForSettledPage(page)
    await expect(page.getByRole('status', { name: 'App update' })).toHaveCount(0)
    await expect(page.getByText('A new version of Banksia is ready')).toHaveCount(0)
    await expect(page.getByText('This tab is running an older version')).toHaveCount(0)
    expect(await page.evaluate(() => Number(sessionStorage.getItem('swUpdateLoads')))).toBe(loadsBeforeSettle)
  } finally {
    await writeFile(SW_PATH, originalWorker, 'utf8')
    await writeFile(VERSION_PATH, originalVersion, 'utf8')
  }
})
