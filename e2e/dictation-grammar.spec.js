import { test, expect } from './fixtures.js'
import { runAxe, waitForApp, waitForSettledPage } from './helpers.js'

test.use({ serviceWorkers: 'block' })

function isForbiddenModelRequest (value) {
  try {
    const url = new URL(value)
    if (url.hostname === 'huggingface.co' || url.hostname.endsWith('.huggingface.co')) return true
    return url.pathname.endsWith('.onnx') ||
      url.pathname.endsWith('harper.wasm') ||
      /silero_vad|asr\.worker|harper\.worker/.test(url.pathname)
  } catch {
    return false
  }
}

async function openCompose (page) {
  await page.goto('/compose', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await page.waitForSelector('.compose-textarea')
  await page.waitForSelector('.dictation-button button')
  await page.waitForSelector('.grammar-check button')
}

async function seedInstalled (page) {
  const { DICTATION_MODEL } = await import('../src/services/dictation/modelManifests.js')
  const { modelFileUrl } = await import('../src/services/tts/modelManifests.js')
  const files = DICTATION_MODEL.files.map(file => ({
    url: modelFileUrl(DICTATION_MODEL, file),
    sha256: file.sha256
  }))
  await page.evaluate(async ({ cacheName, version, files }) => {
    const cache = await caches.open(cacheName)
    for (const file of files) {
      await cache.put(file.url, new Response(new Uint8Array([1]), {
        headers: {
          'x-banksia-tts-version': version,
          'x-banksia-tts-sha256': file.sha256
        }
      }))
    }
  }, { cacheName: DICTATION_MODEL.cacheName, version: DICTATION_MODEL.version, files })
}

test('compose loads no dictation or grammar model assets before opt-in', async ({ page }) => {
  const requests = []
  page.on('request', request => requests.push(request.url()))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openCompose(page)
  await waitForSettledPage(page)

  expect(requests.filter(isForbiddenModelRequest)).toEqual([])
})

test('dictation explains the download and leaves no cache when dismissed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openCompose(page)
  await page.locator('.dictation-button button').click()

  const dialog = page.locator('.dictation-download')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Moonshine Base')
  await expect(dialog).toContainText('66.9 MB')
  await expect(dialog).toContainText('MIT')
  await expect(dialog).toContainText('Runs locally; your audio and transcript never leave this device.')
  await expect(dialog).toContainText('onnx-community/moonshine-base-ONNX@b1e9b6a')
  expect(await runAxe(page, { context: '.dictation-download' })).toEqual([])

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  const keys = await page.evaluate(async () => {
    const cache = await caches.open('transformers-cache')
    return (await cache.keys()).filter(request => request.url.includes('moonshine')).length
  })
  expect(keys).toBe(0)
})

test('grammar check asks once, then lints and applies a suggestion locally', async ({ page }) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openCompose(page)

  await page.locator('.grammar-check button').first().click()
  const consent = page.locator('.grammar-consent')
  await expect(consent).toBeVisible()
  await expect(consent).toContainText('about 20 MB')
  await expect(consent).toContainText('never')
  expect(await runAxe(page, { context: '.grammar-consent' })).toEqual([])

  await page.getByRole('button', { name: 'Enable grammar check' }).click()
  await expect(page.locator('.grammar-panel')).toBeVisible()
  await expect(page.locator('.grammar-panel')).toContainText('No issues found', { timeout: 90000 })

  const body = page.getByLabel('Post body in Markdown')
  await body.fill('This is an test.')
  // The menu can still be open after a programmatic fill; close it before
  // exercising the button as a reopen trigger.
  await page.keyboard.press('Escape')
  await page.locator('.grammar-check button').first().click()
  await expect(page.locator('.grammar-panel__item').first()).toBeVisible({ timeout: 90000 })
  await expect(page.locator('.grammar-panel')).toContainText('Incorrect indefinite article.')
  expect(await runAxe(page, { context: '.grammar-panel' })).toEqual([])

  await page.locator('.grammar-panel__suggestions button').first().click()
  await expect(body).toHaveValue('This is a test.')
})

test('an installed dictation model can be removed from its dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openCompose(page)
  await seedInstalled(page)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await page.waitForSelector('.dictation-button button')

  await page.locator('.dictation-button__manage').click()
  const dialog = page.locator('.dictation-download')
  await expect(dialog).toContainText('Downloaded and ready')
  await dialog.getByRole('button', { name: 'Remove' }).click()
  await expect(dialog).not.toContainText('Downloaded and ready')

  const keys = await page.evaluate(async () => {
    const cache = await caches.open('transformers-cache')
    return (await cache.keys()).filter(request => request.url.includes('moonshine-tiny-ONNX')).length
  })
  expect(keys).toBe(0)
})
