import { test, expect } from './fixtures'
import { loginAs, waitForApp } from './helpers'

// A stable public post used by the vote suite as well.
const POST_ROUTE = '/@dim753/such-is-life'
// An announcement with several section headings, used to exercise the TOC.
const HEADINGS_POST = '/@ecency/ecency-mobile-4-0-rebuilt'

test('the comment count opens the discussion instead of only scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const trigger = page.locator('.post-hero__linkbtn')
  await expect(trigger).toBeVisible({ timeout: 30000 })
  await expect(page.locator('.comments__intro')).toBeVisible()

  await trigger.click()

  // The lazy discussion starts, the URL records the intent, and the "Load
  // comments" introduction is replaced by the loading/list state.
  await expect(page).toHaveURL(/#comments$/)
  await expect(page.locator('.comments__intro')).toHaveCount(0)
})

test('on a phone, the discussion comes before the post sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const article = page.locator('.post-article')
  const comments = page.locator('.post-comments')
  const sidebar = page.locator('.post-sidebar')
  await expect(article).toBeVisible({ timeout: 30000 })
  await expect(comments).toBeVisible()
  await expect(sidebar).toBeVisible()

  const articleBox = await article.boundingBox()
  const commentsBox = await comments.boundingBox()
  const sidebarBox = await sidebar.boundingBox()
  expect(articleBox).not.toBeNull()
  expect(commentsBox).not.toBeNull()
  expect(sidebarBox).not.toBeNull()
  expect(commentsBox.y).toBeGreaterThan(articleBox.y)
  expect(commentsBox.y).toBeLessThan(sidebarBox.y)
})

test('saving a post adds it to the local reading list and removes it again', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const save = page.locator('.post-hero__actions .bookmark-btn')
  await expect(save).toBeVisible({ timeout: 30000 })
  await expect(save).toHaveAttribute('aria-pressed', 'false')
  await save.click()
  await expect(save).toHaveAttribute('aria-pressed', 'true')

  await page.goto('/saved', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await expect(page.locator('.saved-item')).toHaveCount(1)
  await page.locator('.saved-item .q-btn').click()
  await expect(page.locator('.saved-empty')).toBeVisible()
})

test('a seeded reading list renders on the saved page', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('banksia.bookmarks.v1:guest', JSON.stringify([{
      key: 'alice/hello-world',
      author: 'alice',
      permlink: 'hello-world',
      title: 'Hello world',
      created: '2026-12-01T00:00:00',
      community: 'Hive',
      savedAt: Date.now()
    }]))
  })
  await page.goto('/saved', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
  await expect(page.locator('.saved-item__title')).toHaveText('Hello world')
  await expect(page.locator('.saved-item__meta')).toContainText('@alice')
})

test('the end-of-post block opens an inline reply composer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await loginAs(page)
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const after = page.locator('.post-after')
  await expect(after).toBeVisible({ timeout: 30000 })
  await expect(after.locator('.follow-btn')).toBeVisible()
  await after.getByRole('button', { name: 'Write a reply' }).click()
  await expect(after.locator('.comment-form')).toBeVisible({ timeout: 15000 })
})

test('long posts expose a table of contents and reading progress', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(HEADINGS_POST, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const toc = page.locator('.post-toc')
  await expect(toc).toBeVisible({ timeout: 30000 })
  const links = toc.locator('.post-toc__item a')
  expect(await links.count()).toBeGreaterThan(1)

  await links.nth(1).click()
  await expect(page).toHaveURL(/#post-section-/)
  await expect(page.locator('.post-reading-progress span')).toBeVisible()
})
