import { test, expect } from './fixtures.js'
import { runAxe, waitForApp } from './helpers.js'

const PRICES = {
  hive: { usd: 0.3 },
  hive_dollar: { usd: 1 },
  bitcoin: { usd: 60000 },
  ethereum: { usd: 3000 },
  tether: { usd: 1 },
  solana: { usd: 150 },
  litecoin: { usd: 80 },
  dogecoin: { usd: 0.1 },
  monero: { usd: 160 }
}

async function mockPrices (page) {
  await page.route('https://api.coingecko.com/**', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(PRICES)
    })
  })
}

test.describe('Cross-chain swap quotes', () => {
  test('estimates a HIVE swap and links to each partner', async ({ page }) => {
    test.setTimeout(120000)
    await mockPrices(page)
    await page.goto('/swap?from=hive&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: /swap to and from other chains/i })).toBeVisible()

    const providers = page.locator('.swap-provider')
    await expect(providers).toHaveCount(4)
    await expect(page.getByRole('heading', { level: 3, name: 'ChangeNOW' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'SimpleSwap' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'SwapZone' })).toBeVisible()

    // 10 HIVE at $0.30 into BTC at $60,000 with the 0.4% partner fee.
    await expect(page.locator('.swap-receive')).toContainText('0.0000498', { timeout: 30000 })
    await expect(providers.filter({ hasText: 'ChangeNOW' })).toContainText('0.0000498')

    const firstLink = providers.first().getByRole('link', { name: /continue at changenow/i })
    await expect(firstLink).toHaveAttribute('href', /changenow\.io\/currencies\/hive\/bitcoin/)
    await expect(firstLink).toHaveAttribute('target', '_blank')
    await expect(firstLink).toHaveAttribute('rel', /noopener/)

    // Referral ids recovered from the removed navigation drawer.
    await expect(providers.filter({ hasText: 'SimpleSwap' }).getByRole('link', { name: /continue at simpleswap/i }))
      .toHaveAttribute('href', /simpleswap\.io\/crypto-to-crypto\/hive-btc\?ref=95c23a08220b/)
    await expect(providers.filter({ hasText: 'SwapZone' }).getByRole('link', { name: /continue at swapzone/i }))
      .toHaveAttribute('href', /swapzone\.io\/exchange\/hive\/btc\?refId=HQhLzavlXg/)
    await expect(providers.filter({ hasText: 'SwapZone' })).toContainText('Rate shown at SwapZone')

    if (!process.env.OBSCURA_CDP) {
      const violations = await runAxe(page)
      expect(violations, 'swap page').toEqual([])
    }
  })

  test('explains the HBD internal-market leg instead of faking a quote', async ({ page }) => {
    await mockPrices(page)
    await page.goto('/swap?from=hbd&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.locator('.swap-note')).toContainText('HBD is not listed')
    await expect(page.getByRole('link', { name: 'Convert HBD to HIVE' }).first()).toBeVisible()
    // The receive field must not invent a cross-chain number for HBD.
    await expect(page.locator('.swap-receive')).toContainText('—')
  })

  test('stays usable at 390px without horizontal overflow', async ({ page }) => {
    await mockPrices(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/swap?from=hive&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: /swap to and from other chains/i })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
    expect(overflow, 'no horizontal overflow at 390px').toBe(true)

    if (!process.env.OBSCURA_CDP) {
      const violations = await runAxe(page)
      expect(violations, 'swap page at 390px').toEqual([])
    }
  })
})
