import { test, expect } from './fixtures.js'
import { loginAs, readQueue, runAxe, waitForApp } from './helpers.js'
import { mockHiveAccountReads, mockWitnessReads } from './hive-fixtures.js'

test.describe('witness console', () => {
  test('renders the control panels and queues a price feed', async ({ page }) => {
    test.setTimeout(150000)
    const pageErrors = []
    page.on('pageerror', error => pageErrors.push(error.message))

    await loginAs(page, 'ausbitbank')
    await mockHiveAccountReads(page)
    await mockWitnessReads(page)
    await page.goto('/witness', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: 'Witness settings' })).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('heading', { name: 'Block production' })).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('heading', { name: 'Price feed' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Earnings and runway' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Security and keys' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Governance and profile' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Operations and upgrades' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Median witness properties' })).toBeVisible()

    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, 'horizontal overflow at ' + viewport.width + 'px').toBeLessThanOrEqual(1)
    }
    await page.setViewportSize({ width: 1440, height: 1000 })

    const publish = page.getByRole('button', { name: 'Queue feed publish' }).first()
    await expect(publish).toBeEnabled({ timeout: 30000 })
    await publish.click()
    await expect(page.getByRole('heading', { name: 'Publish this price feed?' })).toBeVisible()

    await page.getByRole('dialog').getByRole('button', { name: 'Queue feed publish' }).click()
    await expect.poll(async () => {
      const queue = await readQueue(page)
      return JSON.stringify(queue || {})
    }, { timeout: 15000 }).toContain('feed_publish')

    expect(pageErrors).toEqual([])
  })

  test('public witness page renders and links back to the directory', async ({ page }) => {
    test.setTimeout(150000)
    await mockHiveAccountReads(page)
    await mockWitnessReads(page)
    await page.goto('/witness/ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: '@ausbitbank' })).toBeVisible({ timeout: 40000 })
    await expect(page.getByRole('heading', { name: 'Support this witness' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Signing and schedule' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Witness directory' }).first()).toBeVisible()

    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, 'public witness overflow at ' + viewport.width + 'px').toBeLessThanOrEqual(1)
    }
  })

  test('witness console and public page are axe clean', async ({ page }) => {
    test.setTimeout(180000)
    await loginAs(page, 'ausbitbank')
    await mockHiveAccountReads(page)
    await mockWitnessReads(page)
    for (const route of ['/witness', '/witness/ausbitbank']) {
      for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(viewport)
        await page.goto(route, { waitUntil: 'domcontentloaded' })
        await waitForApp(page)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 40000 })
        // Wait for the route's async data panels and web fonts instead of a
        // fixed delay, so axe measures the settled layout under parallel load.
        const settled = route === '/witness'
          ? page.getByRole('heading', { name: 'Median witness properties' })
          : page.getByRole('heading', { name: 'Signing and schedule' })
        await expect(settled).toBeVisible({ timeout: 40000 })
        await page.evaluate(() => document.fonts.ready)
        const violations = await runAxe(page)
        expect(violations, route + ' at ' + viewport.width + 'px').toEqual([])
      }
    }
  })
})
