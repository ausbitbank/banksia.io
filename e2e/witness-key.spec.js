import { test, expect } from './fixtures.js'
import { loginAs, waitForApp } from './helpers.js'

test.describe('witness signing key generation', () => {
  test('generates a local keypair and reveals it only on request', async ({ page }) => {
    test.setTimeout(120000)
    await loginAs(page, 'ausbitbank')
    await page.goto('/witness', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: 'Witness settings' })).toBeVisible({ timeout: 30000 })
    const open = page.getByRole('button', { name: /Generate a fresh signing keypair/i })
    await expect(open).toBeVisible({ timeout: 30000 })
    await open.click()

    await expect(page.getByRole('heading', { name: 'Generate a fresh keypair' })).toBeVisible()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Public signing key', { exact: true })).toBeVisible()
    await expect(dialog.getByText('Private key (WIF)', { exact: true })).toBeVisible()
    await expect(dialog.getByText('••••••••••••••••••••••••••••••••')).toBeVisible()

    await dialog.getByRole('button', { name: 'Reveal private key' }).click()
    await expect(dialog.getByText('••••••••••••••••••••••••••••••••')).toHaveCount(0)
    await expect(dialog.getByText(/I saved the private key in a secure place/)).toBeVisible()
  })
})
