import { test, expect } from './fixtures.js'
import { runAxe, waitForApp } from './helpers.js'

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
  test('shows curated HIVE routes with no fake quotes and lazy-loads SwapSpace', async ({ page }) => {
    test.setTimeout(120000)
    await mockWidget(page)
    await page.goto('/swap?from=hive&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: /swap to and from hive/i })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: /send hive on a curated route/i })).toBeVisible()
    await expect(page.getByRole('tab', { name: /popular routes/i })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('iframe.swap-widget__frame')).toHaveCount(0)

    const providers = page.locator('.swap-provider')
    await expect(providers).toHaveCount(3)
    const providerNames = await page.locator('.swap-provider__name').allTextContents()
    expect(providerNames.map(name => name.trim())).toEqual(['SimpleSwap', 'SwapZone', 'Changelly'])
    await expect(providers.filter({ hasText: 'SimpleSwap' })).toContainText('Check at partner')
    await expect(providers.filter({ hasText: 'SwapZone' })).toContainText('At partner')
    await expect(providers.filter({ hasText: 'ChangeNOW' })).toHaveCount(0)

    for (const row of await providers.all()) {
      await expect(row.locator('.swap-provider__output')).toHaveText('Rate at partner')
    }
    await expect(page.locator('.swap-receive')).toContainText('—')
    await expect(page.locator('.swap-provider--top')).toHaveCount(0)
    await expect(page.locator('.swap-compare__note')).toContainText('No live partner quote is available right now')

    await expect(providers.filter({ hasText: 'SimpleSwap' }).getByRole('link', { name: /check rate at simpleswap/i }))
      .toHaveAttribute('href', /simpleswap\.io\/crypto-to-crypto\/hive-btc\?ref=95c23a08220b/)
    await expect(providers.filter({ hasText: 'SwapZone' }).getByRole('link', { name: /view offers at swapzone/i }))
      .toHaveAttribute('href', /swapzone\.io\/exchange\/hive\/btc\?refId=HQhLzavlXg/)
    await expect(providers.filter({ hasText: 'Changelly' }).getByRole('link', { name: /check rate at changelly/i }))
      .toHaveAttribute('href', /changelly\.com\/exchange\/hive\/btc\?amount=10/)
    await expect(providers.filter({ hasText: 'SwapZone' })).toContainText('Rate shown at SwapZone')

    if (!process.env.OBSCURA_CDP) {
      const violations = await runAxe(page)
      expect(violations, 'swap page').toEqual([])
    }

    await page.getByRole('tab', { name: /swap any asset/i }).click()
    await expect(page.locator('iframe.swap-widget__frame')).toHaveCount(0)
    await expect(page.locator('.swap-widget__brand'))
      .toHaveAttribute('href', 'https://swapspace.co?ref=banksia')
    await page.getByRole('button', { name: /open swapspace widget/i }).click()
    const iframe = page.locator('iframe.swap-widget__frame')
    await expect(iframe).toBeVisible()
    await expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-top-navigation-by-user-activation')

    const params = widgetParams(await iframe.getAttribute('src'))
    expect(params.get('direction')).toBe('direct')
    expect(params.get('from')).toBe('hive')
    expect(params.get('fromNetwork')).toBe('HIVE')
    expect(params.get('to')).toBe('btc')
    expect(params.get('toNetwork')).toBe('BTC')
    expect(params.has('amount')).toBe(false)
  })

  test('adds XNO to curated routes with the two partners that list it', async ({ page }) => {
    await mockWidget(page)
    await page.goto('/swap?from=hive&to=xno&amount=5')
    await waitForApp(page)

    const providers = page.locator('.swap-provider')
    await expect(providers).toHaveCount(2)
    const providerNames = await page.locator('.swap-provider__name').allTextContents()
    expect(providerNames.map(name => name.trim())).toEqual(['SimpleSwap', 'SwapZone'])
    await expect(providers.filter({ hasText: 'Changelly' })).toHaveCount(0)
    await expect(providers.filter({ hasText: 'SimpleSwap' }).getByRole('link', { name: /check rate at simpleswap/i }))
      .toHaveAttribute('href', /simpleswap\.io\/crypto-to-crypto\/hive-xno\?ref=95c23a08220b/)
    await expect(providers.filter({ hasText: 'SwapZone' }).getByRole('link', { name: /view offers at swapzone/i }))
      .toHaveAttribute('href', /swapzone\.io\/exchange\/hive\/xno\?refId=HQhLzavlXg/)
    await expect(page.locator('.swap-receive')).toContainText('—')
  })

  test('loads the SwapSpace widget in the reverse direction from a query link', async ({ page }) => {
    await mockWidget(page)
    await page.goto('/swap?from=btc&to=hive&amount=0.01')
    await waitForApp(page)

    await expect(page.getByRole('tab', { name: /swap any asset/i })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('iframe.swap-widget__frame')).toHaveCount(0)
    await page.getByRole('button', { name: /open swapspace widget/i }).click()

    const params = widgetParams(await page.locator('iframe.swap-widget__frame').getAttribute('src'))
    expect(params.get('from')).toBe('btc')
    expect(params.get('fromNetwork')).toBe('BTC')
    expect(params.get('to')).toBe('hive')
    expect(params.get('toNetwork')).toBe('HIVE')
    await expect(page.getByRole('heading', { level: 2, name: /send hive on a curated route/i })).toBeHidden()
  })

  test('opens SwapSpace order tracking from an exchange id', async ({ page }) => {
    await mockWidget(page)
    await page.goto('/swap?from=hive&to=btc&amount=10')
    await waitForApp(page)

    await page.getByText('Order help, tracking and safety notes').click()
    await page.locator('.swap-track input').fill('EX-123/ABC')
    const popupPromise = page.waitForEvent('popup')
    await page.getByRole('button', { name: /^track$/i }).click()
    const popup = await popupPromise
    await popup.waitForLoadState('domcontentloaded')
    expect(new URL(popup.url()).origin + new URL(popup.url()).pathname)
      .toBe('https://swapspace.co/exchange/EX-123%2FABC')
    await popup.close()
  })

  test('explains the HBD internal-market leg instead of faking a quote', async ({ page }) => {
    await mockWidget(page)
    await page.goto('/swap?from=hbd&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.locator('.swap-note')).toContainText('Cross-chain partners list HIVE, not HBD')
    await expect(page.locator('.swap-note').getByRole('link', { name: 'Convert HBD to HIVE' }))
      .toHaveAttribute('href', /\/market/)
    await expect(page.locator('.swap-provider')).toHaveCount(3)
    // The receive field must not invent a cross-chain number for HBD.
    await expect(page.locator('.swap-receive')).toContainText('—')
  })

  test('stays usable at 390px without horizontal overflow', async ({ page }) => {
    await mockWidget(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/swap?from=hive&to=btc&amount=10')
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: /swap to and from hive/i })).toBeVisible()
    await page.getByRole('tab', { name: /swap any asset/i }).click()
    await page.getByRole('button', { name: /open swapspace widget/i }).click()
    await expect(page.locator('iframe.swap-widget__frame')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
    expect(overflow, 'no horizontal overflow at 390px').toBe(true)

    if (!process.env.OBSCURA_CDP) {
      const violations = await runAxe(page)
      expect(violations, 'swap page at 390px').toEqual([])
    }
  })
})
