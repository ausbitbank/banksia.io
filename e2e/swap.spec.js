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

async function mockWidget (page) {
  await page.context().route('https://swapspace.co/**', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>SwapSpace widget stub</title><main>SwapSpace widget</main>'
    })
  })
}

function widgetParams (src) {
  const url = new URL(src)
  expect(url.origin + url.pathname).toBe('https://swapspace.co/widget')
  expect(url.searchParams.get('key')).toBe('zj2xJSB4iVel6ey')
  expect(url.searchParams.get('hideSupport')).toBe('1')
  return url.searchParams
}

test.describe('Cross-chain swap bridge', () => {
  test('embeds the HIVE to BTC widget and links to each direct partner', async ({ page }) => {
    test.setTimeout(120000)
    await mockPrices(page)
    await mockWidget(page)
    await page.goto('/swap?from=hive&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: /bridge to and from hive/i })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: /move value to or from hive/i })).toBeVisible()
    await expect(page.locator('.swap-widget__brand'))
      .toHaveAttribute('href', 'https://swapspace.co?ref=banksia')
    await expect(page.locator('iframe.swap-widget__frame'))
      .toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-top-navigation-by-user-activation')

    const params = widgetParams(await page.locator('iframe.swap-widget__frame').getAttribute('src'))
    expect(params.get('direction')).toBe('direct')
    expect(params.get('from')).toBe('hive')
    expect(params.get('fromNetwork')).toBe('HIVE')
    expect(params.get('to')).toBe('btc')
    expect(params.get('toNetwork')).toBe('BTC')
    expect(params.has('amount')).toBe(false)

    const providers = page.locator('.swap-provider')
    await expect(providers).toHaveCount(4)
    await expect(page.getByRole('heading', { level: 2, name: /sending hive out\? compare partner routes/i })).toBeVisible()
    const providerNames = await page.locator('.swap-provider__name').allTextContents()
    expect(providerNames.map(name => name.trim())).toEqual(['ChangeNOW', 'SimpleSwap', 'Changelly', 'SwapZone'])
    await expect(providers.nth(0)).toHaveClass(/swap-provider--top/)
    await expect(providers.nth(1)).toHaveClass(/swap-provider--top/)
    await expect(providers.nth(2)).not.toHaveClass(/swap-provider--top/)

    // 10 HIVE at $0.30 into BTC at $60,000 with the 0.4% partner fee.
    await expect(page.locator('.swap-receive')).toContainText('0.0000498', { timeout: 30000 })
    await expect(providers.filter({ hasText: 'ChangeNOW' })).toContainText('0.0000498')
    await expect(providers.filter({ hasText: 'ChangeNOW' })).toContainText('Top estimate')
    await expect(page.locator('.swap-compare__note')).toContainText('No live partner quote is available right now')

    const firstLink = providers.first().getByRole('link', { name: /continue at changenow/i })
    await expect(firstLink).toHaveAttribute('href', /changenow\.io\/currencies\/hive\/bitcoin/)
    await expect(firstLink).toHaveAttribute('target', '_blank')
    await expect(firstLink).toHaveAttribute('rel', /noopener/)

    // Referral ids recovered from the removed navigation drawer.
    await expect(providers.filter({ hasText: 'SimpleSwap' }).getByRole('link', { name: /continue at simpleswap/i }))
      .toHaveAttribute('href', /simpleswap\.io\/crypto-to-crypto\/hive-btc\?ref=95c23a08220b/)
    const swapZone = providers.filter({ hasText: 'SwapZone' })
    await expect(swapZone.getByRole('link', { name: /view offers at swapzone/i }))
      .toHaveAttribute('href', /swapzone\.io\/exchange\/hive\/btc\?refId=HQhLzavlXg/)
    await expect(swapZone).toContainText('Rate shown at SwapZone')
    await expect(swapZone.locator('.swap-provider__output')).toHaveText('At partner')

    if (!process.env.OBSCURA_CDP) {
      const violations = await runAxe(page)
      expect(violations, 'swap page').toEqual([])
    }
  })

  test('loads the bridge widget in the reverse direction from a query link', async ({ page }) => {
    await mockPrices(page)
    await mockWidget(page)
    await page.goto('/swap?from=btc&to=hive&amount=0.01')
    await waitForApp(page)

    const params = widgetParams(await page.locator('iframe.swap-widget__frame').getAttribute('src'))
    expect(params.get('from')).toBe('btc')
    expect(params.get('fromNetwork')).toBe('BTC')
    expect(params.get('to')).toBe('hive')
    expect(params.get('toNetwork')).toBe('HIVE')

    await expect(page.getByRole('heading', { level: 2, name: /compare partner routes/i })).toHaveCount(0)
    const inbound = page.locator('.swap-inbound-cta')
    await expect(inbound).toContainText('Sending HIVE outbound instead?')
    await inbound.getByRole('button', { name: 'Compare outbound partners' }).click()
    await expect(page.getByRole('heading', { level: 2, name: /sending hive out\? compare partner routes/i })).toBeVisible()
    await expect(page).toHaveURL(/from=hive/)
    await expect(page).toHaveURL(/to=btc/)
    await expect(page).toHaveURL(/amount=0.01/)
    const outbound = widgetParams(await page.locator('iframe.swap-widget__frame').getAttribute('src'))
    expect(outbound.get('from')).toBe('hive')
    expect(outbound.get('to')).toBe('btc')
  })

  test('opens SwapSpace order tracking from an exchange id', async ({ page }) => {
    await mockPrices(page)
    await mockWidget(page)
    await page.goto('/swap?from=hive&to=btc&amount=10')
    await waitForApp(page)

    await page.locator('.swap-track input').fill('EX-123/ABC')
    const popupPromise = page.waitForEvent('popup')
    await page.getByRole('button', { name: /track/i }).click()
    const popup = await popupPromise
    await popup.waitForLoadState('domcontentloaded')
    expect(new URL(popup.url()).origin + new URL(popup.url()).pathname)
      .toBe('https://swapspace.co/exchange/EX-123%2FABC')
    await popup.close()
  })

  test('explains the HBD internal-market leg instead of faking a quote', async ({ page }) => {
    await mockPrices(page)
    await mockWidget(page)
    await page.goto('/swap?from=hbd&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.locator('.swap-note')).toContainText('HBD is not listed')
    await expect(page.locator('.swap-provider')).toHaveCount(0)
    const hbdRoute = page.locator('.swap-hbd-route')
    await expect(hbdRoute).toContainText('Cross-chain partners list HIVE, not HBD')
    await expect(hbdRoute.getByRole('link', { name: 'Convert HBD to HIVE' })).toBeVisible()
    // The receive field must not invent a cross-chain number for HBD.
    await expect(page.locator('.swap-receive')).toContainText('—')
    await hbdRoute.getByRole('button', { name: 'Compare with HIVE instead' }).click()
    await expect(page.locator('.swap-provider')).toHaveCount(4)
    await expect(page.locator('.swap-receive')).toContainText('0.0000498')
  })

  test('stays usable at 390px without horizontal overflow', async ({ page }) => {
    await mockPrices(page)
    await mockWidget(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/swap?from=hive&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: /bridge to and from hive/i })).toBeVisible()
    await expect(page.locator('iframe.swap-widget__frame')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
    expect(overflow, 'no horizontal overflow at 390px').toBe(true)

    if (!process.env.OBSCURA_CDP) {
      const violations = await runAxe(page)
      expect(violations, 'swap page at 390px').toEqual([])
    }
  })
})
