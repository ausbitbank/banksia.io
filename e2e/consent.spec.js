import { test, expect } from '@playwright/test'
import { runAxe, waitForApp } from './helpers.js'

test.use({ serviceWorkers: 'block' })

test('the analytics consent banner waits for interaction and remembers Essential only', async ({ page }) => {
  await page.goto('/privacy')
  await waitForApp(page)

  const banner = page.getByRole('region', { name: 'Usage analytics consent' })
  // A first-time prompt must not compete with the page's own first paint.
  await expect(banner).toHaveCount(0)

  // Any intent — a key press, pointer or scroll — reveals it.
  await page.keyboard.press('Tab')
  await expect(banner).toBeVisible()
  expect(await runAxe(page)).toEqual([])

  await page.getByRole('button', { name: 'Essential only' }).click()
  await expect(banner).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('banksia.analyticsConsent.v1'))).toBe('denied')

  await page.reload()
  await waitForApp(page)
  await expect(page.getByRole('region', { name: 'Usage analytics consent' })).toHaveCount(0)
})

test('Allow analytics dismisses the banner and stores consent', async ({ page }) => {
  await page.goto('/privacy')
  await waitForApp(page)

  await page.keyboard.press('Tab')
  await page.getByRole('button', { name: 'Allow analytics' }).click()
  await expect(page.getByRole('region', { name: 'Usage analytics consent' })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('banksia.analyticsConsent.v1'))).toBe('granted')
})
