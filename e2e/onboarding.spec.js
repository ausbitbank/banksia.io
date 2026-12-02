import { test, expect } from './fixtures'
import { loginAs, runAxe, waitForApp } from './helpers'

// Keep the production service worker from answering the live home reads.
test.use({ serviceWorkers: 'block' })

const DISMISS_KEY = 'banksia_guest_welcome_v1'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.removeItem(key)
  }, DISMISS_KEY)
})

test('a guest sees a short Hive explainer and can dismiss it', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const welcome = page.locator('.guest-welcome')
  await expect(welcome).toBeVisible()
  await expect(welcome.getByRole('heading', { name: 'New to Hive?' })).toBeVisible()
  await expect(welcome.getByRole('link', { name: 'Create a free account' }))
    .toHaveAttribute('href', '/join')
  await expect(welcome.getByRole('link', { name: 'See how it works' }))
    .toHaveAttribute('href', '/about')

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await page.waitForTimeout(300)
    const violations = await runAxe(page, { context: '.guest-welcome' })
    expect(violations, 'guest welcome at ' + viewport.width + 'px').toEqual([])
  }

  await page.setViewportSize({ width: 1440, height: 1100 })
  await welcome.getByRole('button', { name: 'Not now' }).click()
  await expect(page.locator('.guest-welcome')).toHaveCount(0)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await expect(page.locator('.guest-welcome')).toHaveCount(0)
})

test('a signed-in visitor does not see the guest explainer', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await expect(page.locator('.guest-welcome')).toHaveCount(0)
})
