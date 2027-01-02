import { test, expect } from './fixtures.js'
import { loginAs, runAxe, seedQueue, waitForApp, waitForSettledPage } from './helpers.js'
import { mockHiveAccountReads } from './hive-fixtures.js'

// Keep the production service worker from answering the live home reads.
test.use({ serviceWorkers: 'block' })

const DISMISS_KEY = 'banksia_guest_welcome_v1'

async function useEnglish (page) {
  await page.addInitScript(() => localStorage.setItem('banksia_locale', 'en'))
}

test.beforeEach(async ({ page }) => {
  // Clear the stored dismissal once per test. An unconditional init script
  // would remove it again on reload and make the persistence check impossible.
  await page.addInitScript(key => {
    if (sessionStorage.getItem('guestWelcomeCleared') === '1') return
    localStorage.removeItem(key)
    sessionStorage.setItem('guestWelcomeCleared', '1')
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
    .toHaveAttribute('href', '/start')

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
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

test('a non-Latin locale loads its chunk from the saved choice', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('banksia_locale', 'ja'))
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hiveをひと目で')
  await expect(page.getByRole('button', { name: '設定' })).toBeVisible()
  await expect(page.locator('.guest-welcome')).toHaveAttribute('lang', 'ja')
  expect(await runAxe(page), 'Japanese home at 1440px').toEqual([])
})

test('signed-in account, notification and queue panels follow the saved locale', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('banksia_locale', 'es'))
  await loginAs(page, 'ausbitbank')
  const now = Date.now()
  await mockHiveAccountReads(page, {
    account: { profile: {} },
    accountPosts: [],
    followCount: { account: 'ausbitbank', following_count: 1, follower_count: 2 }
  })
  await seedQueue(page, {
    items: [['ausbitbank', 'posting', ['vote', { voter: 'ausbitbank', author: 'alice', permlink: 'hello', weight: 10000 }]]],
    meta: [{ status: 'pending', addedAt: now, updatedAt: now }]
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const accountTrigger = page.getByRole('button', { name: 'Menú de cuenta para ausbitbank' })
  await accountTrigger.click()
  const accountMenu = page.locator('.account-menu')
  await expect(accountMenu).toContainText('Tu Hive')
  await expect(accountMenu).toContainText('Cuentas')
  await accountTrigger.click()

  const notificationsButton = page.getByRole('button', { name: /^(Notificaciones|\d+ notificaciones no leídas)$/ })
  await notificationsButton.click()
  const notificationsPanel = page.locator('.notifications-panel')
  await expect(notificationsPanel).toContainText('Notificaciones')
  await notificationsButton.click()

  const queueButton = page.getByRole('button', { name: /^\d+ acción en cola$/ })
  await queueButton.click()
  const queuePanel = page.locator('.queue-panel')
  await expect(queuePanel).toContainText('Cola de acciones')
  await expect(queuePanel).toContainText('Cola de firma')
  await queueButton.click()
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
  await expect(welcome.getByRole('heading', { name: '¿Eres nuevo en Hive?' })).toBeVisible()
  await expect(welcome.getByRole('link', { name: 'Crear una cuenta gratis' }))
    .toHaveAttribute('href', '/join')
  await expect(page.getByRole('link', { name: 'Explorar publicaciones' })).toBeVisible()

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    expect(await runAxe(page), 'Spanish home at ' + viewport.width + 'px').toEqual([])
  }

  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByLabel('Idioma de la interfaz').click()
  await page.getByRole('option', { name: 'English', exact: true }).click()
  // The close label follows the new locale as soon as English is chosen.
  await page.getByRole('button', { name: 'Close settings' }).click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hive at a glance')
  await expect(welcome.getByRole('heading', { name: 'New to Hive?' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Browse posts' })).toBeVisible()

  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hive at a glance')
  await expect(page.locator('.guest-welcome').getByRole('heading', { name: 'New to Hive?' })).toBeVisible()
})
