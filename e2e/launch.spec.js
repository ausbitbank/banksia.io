import { test, expect } from './fixtures.js'
import { waitForApp } from './helpers.js'

// Launch surfaces aimed at readers who are new to Hive. These checks are
// deliberately network-light: they cover routing, copy and recovery paths that
// should work even when chain APIs are slow.
test.use({ serviceWorkers: 'block' })

test('the start guide explains Hive and links to the next steps', async ({ page }) => {
  await page.goto('/start')
  await waitForApp(page)

  await expect(page.getByRole('heading', { level: 1, name: 'Hive, without the jargon.' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The words you will see' })).toBeVisible()
  await expect(page.getByText('Posting key', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Create a free account' }).first()).toHaveAttribute('href', '/join')
  await expect(page.getByRole('link', { name: 'Explore Hive' }).first()).toHaveAttribute('href', '/created')
})

test('natural URLs resolve instead of returning 404', async ({ page }) => {
  for (const path of ['/wallet', '/settings', '/privacy', '/terms']) {
    await page.goto(path)
    await waitForApp(page)
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('h1')).not.toContainText('not here')
  }

  await page.goto('/login')
  await waitForApp(page)
  await expect(page).toHaveURL(/\/start#signing-in$/)
})

test('settings exposes live preference controls, not just links', async ({ page }) => {
  await page.goto('/settings')
  await waitForApp(page)

  await expect(page.getByRole('heading', { level: 1, name: 'Your settings' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Preferences' })).toBeVisible()
  await expect(page.getByLabel('Site theme')).toBeVisible()
  await expect(page.getByLabel('Interface language')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeVisible()
})

test('unknown URLs still offer a working search and signup path', async ({ page }) => {
  await page.goto('/definitely-not-a-real-page')
  await waitForApp(page)
  await expect(page.getByRole('heading', { name: 'That page is not here' })).toBeVisible()

  await page.getByLabel('Search accounts, posts, tags, blocks or transactions').fill('hive photography')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page).toHaveURL(/\/search\?q=/)
  await expect(page.getByRole('heading', { name: 'Search Hive' })).toBeVisible()
})
