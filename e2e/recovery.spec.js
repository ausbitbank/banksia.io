import { test, expect } from './fixtures'
import { loginAs, runAxe, waitForApp } from './helpers'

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

  test('creates a trustee request link with an owner-proof challenge', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)

    const panel = page.locator('.recovery-trustee')
    await expect(panel.getByRole('heading', { name: 'Ask your trustee to file a request' })).toBeVisible({ timeout: 30000 })
    await panel.getByLabel('Add public key (STM…)').fill('STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4')
    await panel.getByRole('button', { name: 'Key', exact: true }).click()
    await panel.getByRole('button', { name: 'Create request link' }).click()

    await expect(panel.getByText('Owner-key proof (recommended)')).toBeVisible({ timeout: 15000 })
    await expect(panel.getByText(/banksia.io\/recovery-request\/v1\|account=ausbitbank/)).toBeVisible()
    await expect(panel.getByText('Owner-key signature (hex)')).toBeVisible()
  })

  test('account menu warns about an active recovery request', async ({ page }) => {
    test.setTimeout(120000)
    await loginAs(page, 'ausbitbank')
    await page.route('**/*', async route => {
      const request = route.request()
      if (request.method() !== 'POST') return route.fallback()
      let body
      try { body = request.postDataJSON() } catch { return route.fallback() }
      if (body?.method !== 'condenser_api.get_recovery_request') return route.fallback()
      if (body.params?.[0] !== 'ausbitbank') return route.fallback()
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            id: 1,
            account_to_recover: 'ausbitbank',
            new_owner_authority: {
              weight_threshold: 1,
              key_auths: [['STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4', 1]],
              account_auths: []
            },
            expires: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString()
          }
        })
      })
    })

    await page.goto('/')
    await waitForApp(page)
    await page.locator('button[aria-label^="Account menu"]').click()
    await expect(page.getByText('Recovery request active', { exact: true })).toBeVisible({ timeout: 20000 })
    await expect(page.getByText(/expires in about/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Account menu for ausbitbank' })).toContainText('!')
  })
})
