import { test as base, expect, chromium } from '@playwright/test'

// The Chromium suite uses the stock Playwright fixtures. The Obscura fast suite
// sets OBSCURA_CDP to a CDP websocket endpoint; in that mode the browser
// fixture connects over CDP instead of launching Chromium.
const OBSCURA_CDP = process.env.OBSCURA_CDP || ''

export const test = OBSCURA_CDP
  ? base.extend({
      browser: async ({ browserName: _browserName }, use) => {
        const browser = await chromium.connectOverCDP(OBSCURA_CDP)
        await use(browser)
        await browser.close()
      }
    })
  : base

// The first-party analytics consent banner would otherwise overlay every spec.
// Tests that exercise the banner use the raw Playwright test instead.
test.beforeEach(async ({ context, page }) => {
  const dismissAnalytics = () => {
    try {
      window.localStorage.setItem('banksia.analyticsConsent.v1', 'denied')
    } catch { void 0 }
  }
  await context.addInitScript(dismissAnalytics)
  // The context script covers new pages; the page script makes sure the page
  // that the test is about to drive has the decision before the banner mounts.
  await page.addInitScript(dismissAnalytics)
})

export { expect }
