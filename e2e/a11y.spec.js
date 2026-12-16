import { test, expect } from './fixtures.js'
import { installMockRelay, openHiveAuthLogin } from './hiveauth-mock.js'
import { loginAs, readDrafts, runAxe, waitForApp, waitForSettledPage } from './helpers.js'

const POST_ROUTE = '/@ausbitbank/hive-ausbit-dev-an-open-source-hive-block-explorer-post-viewer-and-more'
const ROUTES = [
  '/',
  '/browse',
  '/created',
  '/trending',
  '/front',
  '/saved',
  '/blocks',
  '/witnesses',
  '/proposals',
  '/hbd',
  '/market',
  '/markets',
  '/swap',
  '/compose',
  '/communities',
  '/search',
  '/customise/appearance',
  '/customise/profile',
  '/customise/blog',
  '/customise/library',
  '/settings/moderation',
  '/create',
  '/create/claim',
  '/lightning',
  '/health',
  '/@ausbitbank',
  '/@ausbitbank/wallet',
  '/@ausbitbank/transfers',
  '/@ausbitbank/pos',
  '/@ausbitbank/tip',
  '/@ausbitbank/delegations',
  '/@ausbitbank/upvotes',
  '/@ausbitbank/downvotes',
  '/@ausbitbank/followers',
  '/@ausbitbank/communities',
  '/token/LEO',
  '/c/hive-174578',
  '/recovery',
  '/recovery/@ausbitbank',
  POST_ROUTE
]

for (const route of ROUTES) {
  test('axe clean: ' + route, async ({ page }) => {
    test.setTimeout(120000)
    for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      await page.goto(route, { waitUntil: 'domcontentloaded' })
      await waitForApp(page)
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 25000 })
      // The project standard is exactly one page-level h1. A shared account
      // header and a page title that both render h1 is the regression this
      // guards (the account header takes headingTag="div" on subpages).
      await expect(page.locator('h1'), route + ' has exactly one h1').toHaveCount(1)
      await waitForSettledPage(page)
      const violations = await runAxe(page)
      expect(violations, route + ' at ' + viewport.width + 'px').toEqual([])
    }
  })
}

test('axe clean: home with reduced motion', async ({ page }) => {
  test.setTimeout(120000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 25000 })
    await expect(page.locator('h1'), 'reduced motion home has exactly one h1').toHaveCount(1)
    await waitForSettledPage(page)
    const violations = await runAxe(page)
    expect(violations, 'reduced motion home at ' + viewport.width + 'px').toEqual([])
  }
})

// Representative theme matrix. Each theme is seeded before boot so the
// first-paint cache and the store agree, then the shared routes are checked at
// desktop and mobile widths. One test per theme keeps the matrix parallel and
// under the per-test timeout.
const THEME_MATRIX = [
  { id: 'hive-light', mode: 'light', bg: '#f5f7fa', text: '#132029', primary: '#0b63b6' },
  { id: 'paper-ink', mode: 'light', bg: '#f4efe4', text: '#1c1a17', primary: '#9b1c1c' },
  { id: 'solarpunk', mode: 'light', bg: '#f3f0e2', text: '#1f2b1a', primary: '#2b7449' },
  { id: 'honeycomb', mode: 'dark', bg: '#171007', text: '#f6e7c8', primary: '#f2b544' }
]
const THEME_ROUTES = ['/', '/created', '/@ausbitbank']

for (const theme of THEME_MATRIX) {
  test('axe clean: theme ' + theme.id, async ({ page }) => {
    test.setTimeout(180000)
    await page.addInitScript(seeded => {
      try {
        localStorage.setItem('ausbit:appearance', JSON.stringify({ themeId: seeded.id }))
        localStorage.setItem('ausbit:appearance:boot', JSON.stringify(seeded))
      } catch { void 0 }
    }, theme)

    for (const route of THEME_ROUTES) {
      for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(viewport)
        await page.goto(route, { waitUntil: 'domcontentloaded' })
        await waitForApp(page)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme.id)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 25000 })
        await expect(page.locator('h1'), route + ' has exactly one h1').toHaveCount(1)
        await waitForSettledPage(page)
        const violations = await runAxe(page)
        expect(violations, theme.id + ' ' + route + ' at ' + viewport.width + 'px').toEqual([])
      }
    }
  })
}

test('axe clean: settings popup', async ({ page }) => {
  test.setTimeout(120000)
  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { name: 'Settings' }).first()).toBeVisible({ timeout: 20000 })
    await waitForSettledPage(page)
    const violations = await runAxe(page)
    expect(violations, 'settings popup at ' + viewport.width + 'px').toEqual([])
  }
})

test('axe clean: custom dashboard templates', async ({ page }) => {
  test.setTimeout(180000)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const applyTemplate = async label => {
    await page.getByRole('button', { name: 'Customise', exact: true }).click()
    await page.getByRole('button', { name: 'Layouts' }).click()
    await page.locator('.q-menu').getByText(label, { exact: true }).click()
    await page.locator('.dw-bar').getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.dw-grid--packed')).toBeVisible()
    // The template-load toast animates out; axe flags its translucent
    // leave transition as low contrast, so wait for it to finish.
    await expect(page.locator('.q-notification')).toHaveCount(0, { timeout: 15000 })
  }

  for (const label of ['Everyday', 'Creator', 'Community', 'Trader']) {
    await applyTemplate(label)
    for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      await waitForSettledPage(page)
      const violations = await runAxe(page)
      expect(violations, label + ' template at ' + viewport.width + 'px').toEqual([])
    }
  }
})

test('axe clean: HiveAuth login dialog', async ({ page }) => {
  test.setTimeout(120000)
  await installMockRelay(page)
  await openHiveAuthLogin(page)
  await expect(page.locator('.login-hiveauth-qr')).toBeVisible()

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    const violations = await runAxe(page, { context: '.login-hiveauth-card' })
    expect(violations, 'HiveAuth dialog at ' + viewport.width + 'px').toEqual([])
  }
})

test('axe clean: compose visual editor', async ({ page }) => {
  test.setTimeout(180000)
  await loginAs(page)
  await page.goto('/compose')
  await waitForApp(page)
  await page.getByRole('button', { name: 'Visual', exact: true }).click()
  const visual = page.getByLabel('Post body visual editor')
  await expect(visual).toBeVisible()

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, viewport.width + 'px overflow').toBe(0)
    const violations = await runAxe(page)
    expect(violations, viewport.width + 'px axe').toEqual([])
  }
})

test('axe clean: compose gallery dialog', async ({ page }) => {
  test.setTimeout(180000)
  await loginAs(page)
  await page.goto('/compose')
  await waitForApp(page)
  await page.getByLabel('Post body in Markdown').fill(
    '![One](https://files.banksia.io/gallery/one.png)\n\n' +
    '![Two](https://files.banksia.io/gallery/two.png)'
  )
  await page.getByRole('button', { name: 'Insert gallery' }).click()
  await expect(page.getByRole('heading', { name: 'Insert gallery' })).toBeVisible()

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    const violations = await runAxe(page, { context: '.gallery-dialog' })
    expect(violations, viewport.width + 'px axe').toEqual([])
  }
})

test('axe clean: compose unsaved-changes and rename dialogs', async ({ page }) => {
  test.setTimeout(180000)
  await loginAs(page)
  await page.goto('/compose')
  await waitForApp(page)
  await page.getByLabel('Post title').fill('Accessibility guard draft')
  await page.getByLabel('Post body in Markdown').fill('Saved body')
  await expect.poll(async () => {
    const stored = await readDrafts(page)
    return stored?.drafts?.some(draft => draft.title === 'Accessibility guard draft')
  }).toBe(true)

  await page.getByRole('button', { name: 'Editor settings' }).dispatchEvent('click')
  await page.getByLabel('Autosave drafts').click()
  await page.getByRole('button', { name: 'Close editor settings' }).click()
  await page.getByLabel('Post body in Markdown').fill('Unsaved body')
  await page.locator('.site-brand').click()
  const leave = page.getByRole('dialog').filter({ hasText: 'Unsaved changes' })
  await expect(leave).toBeVisible()

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    const violations = await runAxe(page)
    expect(violations, 'unsaved-changes dialog at ' + viewport.width + 'px').toEqual([])
  }
  await leave.getByRole('button', { name: 'Stay' }).click()

  await page.locator('.compose-side__tabs').getByRole('button', { name: 'Drafts', exact: true }).click()
  await page.getByRole('button', { name: /^Rename draft/ }).click()
  const rename = page.getByRole('dialog').filter({ hasText: 'Rename draft' })
  await expect(rename).toBeVisible()
  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    const violations = await runAxe(page)
    expect(violations, 'rename dialog at ' + viewport.width + 'px').toEqual([])
  }
})
