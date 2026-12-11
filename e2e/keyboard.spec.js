import { test, expect } from './fixtures.js'
import { mockRankedPosts, waitForApp } from './helpers.js'

// The offline shell must not answer the mocked feed requests.
test.use({ serviceWorkers: 'block' })

async function ready (page) {
  await waitForApp(page)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  // Give Vue one commit to attach the global keyboard listeners.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

test('the skip link moves focus into the page', async ({ page }) => {
  await page.goto('/')
  await ready(page)

  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to main content' })
  await expect(skip).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
})

test('the command palette opens, searches and restores focus after navigation', async ({ page }) => {
  await page.goto('/')
  await ready(page)

  await page.keyboard.press('Control+k')
  const query = page.getByRole('textbox', { name: 'Search or jump to a Hive page' })
  await expect(query).toBeFocused()

  await page.keyboard.type('blocks')
  await page.keyboard.press('Enter')
  await page.waitForURL('**/blocks')

  // Keyboard navigation lands on the new page region, not the link that was
  // removed from the DOM.
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('main-content')
})

test('question mark opens the shortcut list', async ({ page }) => {
  await page.goto('/')
  await ready(page)

  await page.keyboard.press('?')
  const title = page.getByRole('heading', { name: 'Keyboard shortcuts' })
  await expect(title).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(title).toBeHidden()
})

test('g chords jump to expanded destinations', async ({ page }) => {
  await page.goto('/')
  await ready(page)

  await page.keyboard.press('g')
  await page.keyboard.press('o')
  await page.waitForURL('**/communities')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
})

test('j and k move between posts in a feed', async ({ page }) => {
  test.setTimeout(30000)
  await mockRankedPosts(page)
  await page.goto('/created')
  await waitForApp(page)
  await expect(page.locator('.browse-grid .post-card').first()).toBeVisible({ timeout: 10000 })

  await page.keyboard.press('j')
  const first = await page.evaluate(() => document.activeElement?.getAttribute('href'))
  expect(first).toContain('/@')

  await page.keyboard.press('j')
  const second = await page.evaluate(() => document.activeElement?.getAttribute('href'))
  expect(second).toContain('/@')
  expect(second).not.toBe(first)

  await page.keyboard.press('k')
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('href'))).toBe(first)
})
