import { test, expect } from './fixtures.js'
import { mockRankedPosts, runAxe, waitForApp, waitForSettledPage } from './helpers.js'

test.use({ serviceWorkers: 'block' })

test('a guest can follow a topic and keep it after a reload', async ({ page }) => {
  test.setTimeout(30000)
  await mockRankedPosts(page)
  await page.goto('/front')
  await waitForApp(page)

  await expect(page.getByRole('heading', { name: "What's moving on Hive" })).toBeVisible()
  await expect(page.locator('.front-feed .post-card').first()).toBeVisible({ timeout: 10000 })

  await page.getByRole('button', { name: 'My topics' }).click()
  await expect(page.getByRole('heading', { name: 'Build your front page' })).toBeVisible()

  await page.getByRole('button', { name: 'Follow #hive in this browser' }).click()
  await expect(page.locator('.merged-feed .post-card').first()).toBeVisible({ timeout: 10000 })
  await expect(page.locator('.front-following')).toContainText('Following 1 topic')
  await expect(page.locator('.front-tab__badge')).toHaveText('1')

  await page.reload()
  await waitForApp(page)
  await expect(page.locator('.front-following')).toContainText('Following 1 topic')
  await expect(page.locator('.merged-feed .post-card').first()).toBeVisible({ timeout: 10000 })

  // A plain /front visit remembers the last selected tab.
  await page.goto('/front')
  await waitForApp(page)
  await expect(page.locator('.front-following')).toContainText('Following 1 topic')
})

test('/discover redirects to the front page', async ({ page }) => {
  test.setTimeout(30000)
  await mockRankedPosts(page)
  await page.goto('/discover')
  await waitForApp(page)
  await expect(page).toHaveURL(/\/front$/)
  await expect(page.getByRole('heading', { name: "What's moving on Hive" })).toBeVisible()
})

test('the follow manager adds, removes and exports local follows', async ({ page }) => {
  test.setTimeout(30000)
  await mockRankedPosts(page)
  await page.goto('/front')
  await waitForApp(page)

  await page.getByRole('button', { name: 'Manage follows' }).click()
  const dialog = page.locator('.follow-manager')
  await expect(dialog).toBeVisible()

  await page.getByLabel('Add a tag or community to follow').fill('#art')
  await dialog.getByRole('button', { name: 'Add tag or community', exact: true }).click()
  await expect(dialog).toContainText('#art')

  await page.getByLabel('Add a tag or community to follow').fill('hive-123456')
  await dialog.getByRole('button', { name: 'Add tag or community', exact: true }).click()
  await expect(dialog).toContainText('hive-123456')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export OPML' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^banksia-follows-.*\.opml$/)

  const opml = `<?xml version="1.0"?>
    <opml version="2.0"><body>
      <outline text="Hive tags"><outline type="rss" text="#music" xmlUrl="https://banksia.io/tag/music/feed.xml" /></outline>
      <outline text="Hive communities"><outline type="rss" text="hive-234567" xmlUrl="https://banksia.io/c/hive-234567/feed.xml" /></outline>
    </body></opml>`
  await page.getByLabel('Import local follows OPML file').setInputFiles({
    name: 'follows.opml',
    mimeType: 'text/x-opml',
    buffer: Buffer.from(opml)
  })
  await expect(dialog).toContainText('#music')
  await expect(dialog).toContainText('hive-234567')
  await expect(dialog.locator('.follow-manager__message')).toContainText('Imported 2 new follows')

  await dialog.getByLabel('Stop following #art').click()
  await expect(dialog).not.toContainText('#art')
})

test('tag pages expose the follow action and the RSS feed link', async ({ page }) => {
  test.setTimeout(30000)
  await mockRankedPosts(page)
  await page.goto('/trending/hive')
  await waitForApp(page)
  await expect(page.locator('.browse-head__tag')).toContainText('#hive')

  const rss = page.getByRole('link', { name: 'Open RSS feed for #hive' })
  await expect(rss).toHaveAttribute('href', '/tag/hive/feed.xml')
  const jsonFeed = await page.evaluate(() =>
    document.querySelector('link[rel="alternate"][type="application/feed+json"]')?.href || '')
  expect(jsonFeed).toContain('/tag/hive/feed.json')

  await page.getByRole('button', { name: 'Follow #hive in this browser' }).click()
  await page.goto('/front?tab=mine')
  await waitForApp(page)
  await expect(page.locator('.merged-feed .post-card').first()).toBeVisible({ timeout: 10000 })
})

test('front page is axe clean at desktop and mobile widths', async ({ page }) => {
  test.setTimeout(120000)
  await mockRankedPosts(page)
  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await page.goto('/front')
    await waitForApp(page)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('h1')).toHaveCount(1)
    await waitForSettledPage(page)
    const violations = await runAxe(page)
    expect(violations, 'front at ' + viewport.width + 'px').toEqual([])
  }
})
