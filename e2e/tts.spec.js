import { test, expect } from './fixtures.js'
import { runAxe, waitForApp, waitForSettledPage } from './helpers.js'
import { mockHiveAccountReads, mockPostReads } from './hive-fixtures.js'

test.use({ serviceWorkers: 'block' })

const POST_ROUTE = '/@dim753/such-is-life'

// The reader does not depend on the live post: a public node that returns
// "Post not available" leaves the page in its error state with no reader, which
// failed this file intermittently. Serve a long deterministic body instead so
// follow-along has enough text to scroll through.
const POST_BODY = Array.from({ length: 16 }, (_, index) =>
  'Paragraph ' + (index + 1) + '. The deterministic reader fixture keeps the spoken word ' +
  'inside a page that is tall enough to scroll, so follow-along behaviour is tested ' +
  'without reading a public Hive post.'
).join('\n\n')

test.beforeEach(async ({ page }) => {
  await mockHiveAccountReads(page)
  await mockPostReads(page, {
    author: 'dim753',
    permlink: 'such-is-life',
    title: 'Such is life',
    body: POST_BODY
  })
})

function isForbiddenModelRequest (value) {
  try {
    const url = new URL(value)
    const host = url.hostname
    if (host === 'huggingface.co' || host.endsWith('.huggingface.co') || host === 'models.banksia.io') return true
    return url.pathname.endsWith('.onnx') ||
      url.pathname.startsWith('/statics/ort/') ||
      /\/assets\/(pocket|pocket100)(\.worker)?-/.test(url.pathname)
  } catch {
    return false
  }
}

async function openReader (page) {
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  const trigger = page.locator('.reader-tools__trigger')
  await expect(trigger).toBeVisible({ timeout: 30000 })
  await trigger.click()
  await expect(page.locator('.reader-menu')).toBeVisible()
}

async function mockSystemVoices (page, { duration = 2000, boundaryAt = null } = {}) {
  await page.addInitScript(({ duration, boundaryAt }) => {
    const voices = [{
      name: 'Banksia Test Voice',
      voiceURI: 'banksia-test-voice',
      lang: 'en-US',
      default: true,
      localService: true
    }]
    const synth = {
      getVoices: () => voices,
      addEventListener: () => {},
      removeEventListener: () => {},
      cancel: () => {},
      resume: () => {},
      speak: utterance => {
        setTimeout(() => utterance.onstart?.(), 10)
        if (boundaryAt !== null) {
          setTimeout(() => {
            const index = Math.min(
              Math.max(0, Math.floor(utterance.text.length * boundaryAt)),
              Math.max(0, utterance.text.length - 6)
            )
            utterance.onboundary?.({ charIndex: index, charLength: 6 })
          }, 300)
        }
        setTimeout(() => utterance.onend?.(), duration)
      }
    }
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
    window.SpeechSynthesisUtterance = class {
      constructor (text) {
        this.text = text
        this.rate = 1
        this.lang = 'en'
      }
    }
  }, { duration, boundaryAt })
}

async function seedInstalled (page, manifestId) {
  const { MODEL_MANIFESTS, modelFileUrl } = await import('../src/services/tts/modelManifests.js')
  const manifest = MODEL_MANIFESTS[manifestId]
  const files = manifest.files.map(file => ({
    url: modelFileUrl(manifest, file),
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
  }, { cacheName: manifest.cacheName, version: manifest.version, files })
}

test('the system engine still reports reading only after it starts', async ({ page }) => {
  await mockSystemVoices(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openReader(page)
  await page.locator('.reader-menu__listen-btn').click()
  await expect(page.locator('.reader-menu__status')).toContainText('Reading aloud')
  await expect(page.locator('.reader-menu__listen-btn')).toContainText('Stop listening')
  await page.locator('.reader-menu__listen-btn').click()
})

test('the system voice highlights the spoken word and follows it down the page', async ({ page }) => {
  await mockSystemVoices(page, { duration: 8000, boundaryAt: 0.8 })
  await page.setViewportSize({ width: 1440, height: 600 })
  await openReader(page)
  await page.locator('.reader-menu__listen-btn').click()
  await expect(page.locator('.reader-menu__status')).toContainText('Reading aloud')

  const mark = page.locator('mark.reader-speech-word').first()
  await expect(mark).toBeVisible({ timeout: 5000 })
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)

  await page.locator('.reader-menu__listen-btn').click()
  await expect(page.locator('mark.reader-speech-word')).toHaveCount(0)
})

test('closing the reader menu does not stop playback', async ({ page }) => {
  await mockSystemVoices(page, { duration: 10000 })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openReader(page)
  await page.locator('.reader-menu__listen-btn').click()
  await expect(page.locator('.reader-menu__status')).toContainText('Reading aloud')

  // Close the q-menu without navigating or stopping the controller.
  await page.locator('.post-hero__title').click()
  await expect(page.locator('.reader-menu')).toHaveCount(0)
  await expect(page.locator('.reader-playback')).toBeVisible()
  await page.locator('.reader-tools__trigger').click()
  await expect(page.locator('.reader-menu')).toBeVisible()
  await expect(page.locator('.reader-menu__status')).toContainText('Reading aloud')
  await expect(page.locator('.reader-menu__listen-btn')).toContainText('Stop listening')

  // The persistent bar stops playback without reopening the menu.
  await page.locator('.post-hero__title').click()
  await page.locator('.reader-playback').getByRole('button', { name: /stop reading/i }).click()
  await expect(page.locator('.reader-playback')).toHaveCount(0)
  await page.locator('.reader-tools__trigger').click()
  await expect(page.locator('.reader-menu__listen-btn')).toContainText('Listen to this post')
})

test('Escape stops playback after the reader menu closes', async ({ page }) => {
  await mockSystemVoices(page, { duration: 10000 })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openReader(page)
  await page.locator('.reader-menu__listen-btn').click()
  await expect(page.locator('.reader-menu__status')).toContainText('Reading aloud')

  await page.locator('.post-hero__title').click()
  await expect(page.locator('.reader-menu')).toHaveCount(0)
  await page.keyboard.press('Escape')

  await expect(page.locator('.reader-playback')).toHaveCount(0)
  await page.locator('.reader-tools__trigger').click()
  await expect(page.locator('.reader-menu__listen-btn')).toContainText('Listen to this post')
})

test('the stop bar stays clickable above the analytics consent banner', async ({ page }) => {
  await mockSystemVoices(page, { duration: 10000 })
  await page.addInitScript(() => {
    try { localStorage.removeItem('banksia.analyticsConsent.v1') } catch { void 0 }
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openReader(page)
  await expect(page.locator('.analytics-consent')).toBeVisible()
  await page.locator('.reader-menu__listen-btn').click()
  await expect(page.locator('.reader-playback')).toBeVisible()

  await page.locator('.reader-playback').getByRole('button', { name: /stop reading/i }).click()
  await expect(page.locator('.reader-playback')).toHaveCount(0)
})

test('manual scrolling pauses follow-along and offers a resume', async ({ page }) => {
  await mockSystemVoices(page, { duration: 10000 })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openReader(page)
  await page.locator('.reader-menu__listen-btn').click()
  await expect(page.locator('.reader-menu__status')).toContainText('Reading aloud')

  await page.mouse.wheel(0, -400)
  const bar = page.locator('.reader-playback')
  await expect(bar).toContainText('Reading aloud')
  await expect(bar.getByRole('button', { name: /resume follow/i })).toBeVisible()
  await bar.getByRole('button', { name: /resume follow/i }).click()
  await expect(bar.getByRole('button', { name: /resume follow/i })).toHaveCount(0)
  await bar.getByRole('button', { name: /stop reading/i }).click()
})

test('opening a post and the reader never requests a model or provider chunk', async ({ page }) => {
  const requests = []
  page.on('request', request => requests.push(request.url()))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openReader(page)
  await waitForSettledPage(page)

  const forbidden = requests.filter(isForbiddenModelRequest)
  expect(forbidden).toEqual([])
})

test('selecting a local engine shows the download confirmation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openReader(page)
  await page.locator('.tts-engine__select').filter({ hasText: 'Pocket TTS 18M' }).click()
  await page.locator('.tts-engine').filter({ hasText: 'Pocket TTS 18M' }).getByRole('button', { name: 'Download Pocket TTS 18M' }).click()

  const dialog = page.locator('.tts-download')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('CC BY 4.0')
  await expect(dialog).toContainText('108 MB')
  await expect(dialog).toContainText('Runs locally; post text never leaves this device.')
  await expect(dialog).toContainText('maxime/pocket-tts-18m-onnx@9b874ef')
  await expect(dialog.getByRole('button', { name: /Download 108 MB/ })).toBeVisible()
})

test('the multilingual Pocket engine downloads one language at a time', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openReader(page)
  const engine = page.locator('.tts-engine').filter({ hasText: 'Pocket TTS 100M' })
  await engine.locator('.tts-engine__select').click()
  await expect(page.locator('.tts-picker__chip').filter({ hasText: 'English' })).toHaveCount(0)
  const french = page.locator('.tts-picker__chip').filter({ hasText: 'French' })
  await expect(french).toBeVisible()
  await french.click()
  await engine.getByRole('button', { name: 'Download Pocket TTS 100M' }).click()

  const dialog = page.locator('.tts-download')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('CC BY 4.0')
  await expect(dialog).toContainText('178 MB')
  await expect(dialog).toContainText('French')
  await expect(dialog).toContainText('Alias-Alias/pocket-3-3-0-tts-onnx@71a4d6d')
  await expect(dialog.getByRole('button', { name: /Download 178 MB/ })).toBeVisible()
})

test('cancelling a download leaves no ready model behind', async ({ page }) => {
  await page.route('https://huggingface.co/**', async route => {
    await new Promise(resolve => setTimeout(resolve, 5000))
    await route.fulfill({ status: 200, body: 'slow model' }).catch(() => {})
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openReader(page)
  await page.locator('.tts-engine__select').filter({ hasText: 'Pocket TTS 18M' }).click()
  await page.locator('.tts-engine').filter({ hasText: 'Pocket TTS 18M' }).getByRole('button', { name: 'Download Pocket TTS 18M' }).click()
  const dialog = page.locator('.tts-download')
  await dialog.getByRole('button', { name: /Download 108 MB/ }).click()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toContainText('Download cancelled.')

  const pocket = page.locator('.tts-engine').filter({ hasText: 'Pocket TTS 18M' })
  await expect(pocket).not.toContainText('✓ ready')
  const keys = await page.evaluate(async () => {
    const cache = await caches.open('banksia-tts-models-v1')
    return (await cache.keys()).filter(request => request.url.includes('pocket-tts-18m-onnx')).length
  })
  expect(keys).toBe(0)
})

test('removing an installed model clears its cache', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await seedInstalled(page, 'pocket-18m:fast')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await page.locator('.reader-tools__trigger').click()
  const pocket = page.locator('.tts-engine').filter({ hasText: 'Pocket TTS 18M' })
  await expect(pocket).toContainText('✓ ready')
  await pocket.getByRole('button', { name: 'Remove Pocket TTS 18M' }).click()
  await expect(pocket).not.toContainText('✓ ready')
  const keys = await page.evaluate(async () => {
    const cache = await caches.open('banksia-tts-models-v1')
    return (await cache.keys()).filter(request => request.url.includes('pocket-tts-18m-onnx')).length
  })
  expect(keys).toBe(0)
})

test('retired Kokoro, Supertonic and Pocket 100M English entries are purged on boot', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  await page.evaluate(async () => {
    const transformers = await caches.open('transformers-cache')
    await transformers.put('https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/abc/model.onnx', new Response('old'))
    await transformers.put('https://huggingface.co/open-world-group/Supertonic-3-ONNX/resolve/abc/onnx/text_encoder.onnx', new Response('old'))
    await transformers.put('https://huggingface.co/maxime/pocket-tts-18m-onnx/resolve/abc/bundle.json', new Response('keep'))
    const pocket = await caches.open('banksia-tts-pocket-100m-v1')
    await pocket.put('https://huggingface.co/Alias-Alias/pocket-3-3-0-tts-onnx/resolve/abc/en/bundle.json', new Response('old'))
    await pocket.put('https://huggingface.co/Alias-Alias/pocket-3-3-0-tts-onnx/resolve/abc/fr/bundle.json', new Response('keep'))
    localStorage.removeItem('banksia.tts.retiredPurged.v3')
  })

  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await page.waitForFunction(async () => {
    const transformers = await caches.open('transformers-cache')
    const pocket = await caches.open('banksia-tts-pocket-100m-v1')
    const keys = await transformers.keys()
    const pocketKeys = await pocket.keys()
    return !keys.some(request => /kokoro|supertonic/i.test(request.url)) &&
      keys.some(request => /pocket-tts-18m-onnx/i.test(request.url)) &&
      !pocketKeys.some(request => /\/en\//.test(request.url)) &&
      pocketKeys.some(request => /\/fr\//.test(request.url))
  })
})

test('a broken provider falls back to the system voice', async ({ page }) => {
  await mockSystemVoices(page, { duration: 1200 })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await seedInstalled(page, 'pocket-18m:fast')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await page.locator('.reader-tools__trigger').click()
  const pocket = page.locator('.tts-engine').filter({ hasText: 'Pocket TTS 18M' })
  await expect(pocket).toContainText('✓ ready')
  await pocket.locator('.tts-engine__select').click()
  await page.locator('.tts-picker__chip').filter({ hasText: /^Fast$/ }).click()
  await page.locator('.reader-menu__listen-btn').click()
  await expect(page.locator('.reader-menu__status')).toContainText(/system voice/i, { timeout: 30000 })
})

test('the post reader and download dialog are axe clean at desktop and phone widths', async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => localStorage.removeItem('banksia.reader.v1'))
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.locator('.reader-tools__trigger').click()
    await expect(page.locator('.reader-menu')).toBeVisible()
    expect(await runAxe(page, { context: '.reader-menu' })).toEqual([])
    await page.locator('.tts-engine__select').filter({ hasText: 'Pocket TTS 18M' }).click()
    await page.locator('.tts-engine').filter({ hasText: 'Pocket TTS 18M' }).getByRole('button', { name: 'Download Pocket TTS 18M' }).click()
    await expect(page.locator('.tts-download')).toBeVisible()
    expect(await runAxe(page, { context: '.tts-download' })).toEqual([])
    await page.keyboard.press('Escape')
  }
})
