import { test, expect } from './fixtures.js'
import { runAxe, waitForApp, waitForSettledPage } from './helpers.js'

const ROUTES = [
  '/guard',
  '/security/approvals',
  '/devices',
  '/kit',
  '/drafts/rooms',
  '/studio/media',
  '/portfolio/ledger',
  '/treasury',
  '/payout-studio',
  '/wire',
  '/assistant',
  '/margin-notes',
  '/developers/embed',
  '/recipes',
  '/actions/review',
  '/developers/actions',
  '/developers/query',
  '/@ausbitbank/till'
]

async function isolateNetwork (page) {
  await page.route('**/*', route => {
    const url = route.request().url()
    if (url.startsWith('http://127.0.0.1:') || url.startsWith('data:') || url.startsWith('blob:')) {
      return route.continue()
    }
    return route.abort()
  })
}

for (const route of ROUTES) {
  test('axe clean: ' + route, async ({ page }) => {
    test.setTimeout(120000)
    await isolateNetwork(page)
    for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      await page.goto(route, { waitUntil: 'domcontentloaded' })
      await waitForApp(page)
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 25000 })
      await expect(page.locator('h1'), route + ' has exactly one h1').toHaveCount(1)
      await waitForSettledPage(page)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, route + ' horizontal overflow at ' + viewport.width + 'px').toBeLessThanOrEqual(0)
      const violations = await runAxe(page)
      expect(violations, route + ' at ' + viewport.width + 'px').toEqual([])
    }
  })
}

test('drawer exposes studio, security and developer tools', async ({ page }) => {
  await isolateNetwork(page)
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('navigation', { name: 'Site navigation' })).toBeVisible()
  for (const label of ['Banksia Guard', 'Banksia Kit', 'Treasury Desk', 'Banksia Recipes', 'Action links', 'Query Studio']) {
    await expect(page.getByRole('navigation', { name: 'Site navigation' }).getByText(label, { exact: true })).toBeVisible()
  }
})
