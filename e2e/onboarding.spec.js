import { test, expect } from './fixtures'
import { loginAs, runAxe, waitForApp } from './helpers'

// Keep the production service worker from answering the live home reads.
test.use({ serviceWorkers: 'block' })

const DISMISS_KEY = 'banksia_guest_welcome_v1'

async function useEnglish (page) {
  await page.addInitScript(() => localStorage.setItem('banksia_locale', 'en'))
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.removeItem(key)
  }, DISMISS_KEY)
})

test('a guest sees a short Hive explainer and can dismiss it', async ({ page }) => {
  await useEnglish(page)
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
  await useEnglish(page)
  await loginAs(page, 'ausbitbank')
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await expect(page.locator('.guest-welcome')).toHaveCount(0)
})

test('the home onboarding follows the saved language choice', async ({ page }) => {
  // Only seed Spanish when nothing is stored, so switching back to English
  // survives the reload at the end of this test.
  await page.addInitScript(() => {
    if (!localStorage.getItem('banksia_locale')) localStorage.setItem('banksia_locale', 'es')
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const welcome = page.locator('.guest-welcome')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hive de un vistazo')
  await expect(welcome).toHaveAttribute('lang', 'es')
  await expect(welcome.getByRole('heading', { name: '¿Nuevo en Hive?' })).toBeVisible()
  await expect(welcome.getByRole('link', { name: 'Crear una cuenta gratis' }))
    .toHaveAttribute('href', '/join')
  await expect(page.getByRole('link', { name: 'Explorar publicaciones' })).toBeVisible()

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await page.waitForTimeout(300)
    expect(await runAxe(page), 'Spanish home at ' + viewport.width + 'px').toEqual([])
  }

  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Interface language').click()
  await page.getByRole('option', { name: 'English', exact: true }).click()
  await page.getByRole('button', { name: 'Close settings' }).click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hive at a glance')
  await expect(welcome.getByRole('heading', { name: 'New to Hive?' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Browse posts' })).toBeVisible()

  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hive at a glance')
  await expect(page.locator('.guest-welcome').getByRole('heading', { name: 'New to Hive?' })).toBeVisible()
})
