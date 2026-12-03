import { test, expect } from '@playwright/test'
import { runAxe, waitForApp } from './helpers'

test.use({ serviceWorkers: 'block' })

test('the analytics consent banner is accessible and remembers Essential only', async ({ page }) => {
  await page.goto('/privacy')
  await waitForApp(page)

  const banner = page.getByRole('region', { name: 'Usage analytics consent' })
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

  await page.getByRole('button', { name: 'Allow analytics' }).click()
  await expect(page.getByRole('region', { name: 'Usage analytics consent' })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('banksia.analyticsConsent.v1'))).toBe('granted')
})
