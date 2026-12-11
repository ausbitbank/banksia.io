import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test, expect } from './fixtures.js'
import { runAxe, waitForApp, waitForSettledPage } from './helpers.js'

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

test('service-worker update notice reloads only after confirmation', async ({ page }) => {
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

  // A changed worker alone is offline-cache housekeeping while this page runs
  // the deployed build, so it must not prompt.
  await writeFile(SW_PATH, originalWorker + '\n// e2e update marker\n', 'utf8')
  const version = JSON.parse(originalVersion)
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await expect.poll(async () => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration()
      return Boolean(registration?.waiting)
    }), { timeout: 40000 }).toBe(true)

    const banner = page.getByRole('status', { name: 'App update' })
    await waitForSettledPage(page)
    await expect(banner).toHaveCount(0)

    // Now simulate the rest of the deploy: the origin reports a newer build, so
    // the same waiting worker is a real app update and may prompt.
    await writeFile(VERSION_PATH, JSON.stringify({
      ...version,
      id: 'e2e-20000101T000000Z-stale'
    }, null, 2) + '\n', 'utf8')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitForApp(page)

    await expect(banner.getByText('A new version of Banksia is ready')).toBeVisible({ timeout: 40000 })
    const loadsBeforeConfirm = await page.evaluate(() => Number(sessionStorage.getItem('swUpdateLoads')))
    await waitForSettledPage(page)
    expect(await page.evaluate(() => Number(sessionStorage.getItem('swUpdateLoads')))).toBe(loadsBeforeConfirm)
    await expect(banner).toBeVisible()
    await waitForSettledPage(page)
    expect(await runAxe(page)).toEqual([])

    await banner.getByRole('button', { name: 'Reload now' }).click()
    await page.waitForFunction(
      expected => Number(sessionStorage.getItem('swUpdateLoads')) > expected,
      loadsBeforeConfirm,
      { timeout: 30000 }
    )
    await page.waitForFunction(async () => {
      const registration = await navigator.serviceWorker.getRegistration()
      return Boolean(registration?.active && !registration.waiting)
    }, null, { timeout: 30000 })
  } finally {
    await writeFile(SW_PATH, originalWorker, 'utf8')
    await writeFile(VERSION_PATH, originalVersion, 'utf8')
  }
})
