import { test, expect } from './fixtures'
import { runAxe, waitForApp } from './helpers'

test.describe('account recovery and key safety', () => {
  test('renders the public recovery audit and owner handoff', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: /Account recovery & key safety/i })).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('heading', { name: 'Account safety overview' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Prove you still hold an owner key' })).toBeVisible()
    await expect(page.getByText('banksia.io/recovery-drill/v1|account=ausbitbank')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What needs review' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Recent key and recovery changes' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Recovery account' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Prepare an owner operation' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Generate fresh keys' })).toBeVisible()

    expect(await runAxe(page)).toEqual([])
  })

  test('recovery page does not overflow at 390px', async ({ page }) => {
    test.skip(Boolean(process.env.OBSCURA_CDP), 'Obscura layout differs from Chromium; covered by the full suite')
    test.setTimeout(120000)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await expect(page.getByRole('heading', { level: 1, name: /Account recovery & key safety/i })).toBeVisible({ timeout: 30000 })
    await page.waitForTimeout(1500)
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1)
  })

  test('generates a fresh owner keypair locally', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await expect(page.getByRole('heading', { name: 'Generate fresh keys' })).toBeVisible({ timeout: 30000 })

    await page.getByRole('button', { name: 'Generate owner key' }).click()
    await expect(page.getByText('New owner keypair')).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('Owner public key', { exact: true })).toBeVisible()

    await page.getByText('Show private keys').click()
    await expect(page.getByText('Owner private key', { exact: true })).toBeVisible()
    await expect(page.getByText(/I saved the private key material/)).toBeVisible()
  })
})
