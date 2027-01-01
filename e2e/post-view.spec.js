import { test, expect } from './fixtures.js'
import { loginAs, waitForApp } from './helpers.js'
import { mockHiveAccountReads, mockPostReads } from './hive-fixtures.js'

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
  await page.locator('.saved-item').getByRole('button', { name: 'Remove from saved' }).click()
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

test('reader tools change the type scale and expose listen controls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const trigger = page.locator('.reader-tools__trigger')
  await expect(trigger).toBeVisible({ timeout: 30000 })
  await trigger.click()

  const menu = page.locator('.reader-menu')
  await expect(menu).toBeVisible()
  await expect(menu.locator('.reader-menu__listen-btn')).toBeVisible()

  const textSize = menu.locator('.reader-menu__section').filter({ hasText: 'Text size' })
  await textSize.getByRole('button', { name: 'Large', exact: true }).click()
  const scale = await page.locator('.post-body-section').evaluate(el => el.style.getPropertyValue('--reader-font-size'))
  expect(scale).toContain('1.08')
})

test('selecting text saves and removes a local highlight', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await mockHiveAccountReads(page)
  await mockPostReads(page, {
    author: 'dim753',
    permlink: 'such-is-life',
    title: 'Such is life',
    body: 'A deterministic post body with enough readable text to select a highlight from.'
  })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  await expect(page.locator('.post-body-section .postbody')).toBeVisible({ timeout: 30000 })
  // The container can be visible before the live post body replaces its
  // skeleton, so wait for a real text node before selecting.
  await page.waitForFunction(() => {
    const root = document.querySelector('.post-body-section .postbody')
    if (!root) return false
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) {
      if (node.data.trim().length >= 12) return true
    }
    return false
  }, null, { timeout: 30000 })
  await expect.poll(() => page.evaluate(() => {
    const root = document.querySelector('.post-body-section .postbody')
    if (!root) return false
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node
    let target = null
    while ((node = walker.nextNode())) {
      if (node.data.trim().length >= 12) { target = node; break }
    }
    if (!target) return false
    ;(target.parentElement || root).scrollIntoView({ block: 'center' })
    const range = document.createRange()
    range.setStart(target, 0)
    range.setEnd(target, Math.min(20, target.data.length))
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    root.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    return true
  }), { timeout: 30000 }).toBe(true)

  const toolbar = page.locator('.post-highlight-toolbar')
  await expect(toolbar).toBeVisible({ timeout: 10000 })
  await toolbar.getByRole('button', { name: 'Highlight' }).click()
  await expect(page.locator('mark.reader-highlight')).toHaveCount(1)

  await page.locator('.reader-tools__trigger').click()
  const menu = page.locator('.reader-menu')
  await expect(menu.locator('.reader-menu__highlight')).toHaveCount(1)
  await menu.getByRole('button', { name: 'Remove highlight' }).click()
  await expect(page.locator('mark.reader-highlight')).toHaveCount(0)
})

test('vote breakdown shows vote values without clipping the full data tabs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockHiveAccountReads(page)
  const activeVotes = [
    ...Array.from({ length: 20 }, (_, index) => ({
      voter: 'voter' + (index + 1),
      rshares: 50,
      percent: 500,
      time: '2026-12-02T00:00:00'
    })),
    { voter: 'bob', rshares: -100, percent: -1000, time: '2026-12-02T00:00:00' }
  ]
  await mockPostReads(page, {
    author: 'ausbitbank',
    permlink: 'vote-values',
    title: 'Vote value fixture',
    created: '2026-12-01T00:00:00',
    pendingPayoutValue: '10.000 HBD',
    netRshares: 1000,
    activeVotes
  })
  await page.goto('/@ausbitbank/vote-values', { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const votesButton = page.locator('.post-fact__button')
  await expect(votesButton).toBeVisible({ timeout: 30000 })
  await votesButton.click()
  const dialog = page.locator('.votes-dialog')
  await expect(dialog).toBeVisible({ timeout: 15000 })
  await expect(dialog).toContainText('20.00 HIVE ($10.00)')
  await expect(dialog).toContainText('-2.00 HIVE (-$1.00)')

  const tabs = dialog.locator('.votes-dialog__tabs')
  const fullData = tabs.getByRole('tab', { name: /Full data/ })
  await expect(fullData).toBeVisible()
  const tabsBox = await tabs.boundingBox()
  const labelBox = await fullData.locator('.q-tab__label').boundingBox()
  expect(tabsBox).not.toBeNull()
  expect(labelBox).not.toBeNull()
  expect(labelBox.y).toBeGreaterThanOrEqual(tabsBox.y - 1)
  expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(tabsBox.y + tabsBox.height + 1)

  await fullData.click()
  const table = dialog.locator('.votes-dialog__table')
  await expect(table).toBeVisible()
  await expect(table.getByRole('columnheader', { name: 'Value' })).toBeVisible()
  await expect(table).toContainText('+$0.50')
  await expect(table).toContainText('+1.00 HIVE')
  await expect(table).toContainText('-$1.00')
  await expect(table).toContainText('-2.00 HIVE')
  await expect(dialog.locator('.votes-dialog__legend')).toContainText('10.00 HBD')
})

test('the share dialog offers quote intents', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  await page.locator('.post-hero__actions').getByRole('button', { name: 'Share', exact: true }).click()
  await expect(page.locator('.post-share-card')).toBeVisible()
  const quote = page.locator('.share-buttons__quote')
  await expect(quote).toBeVisible()
  await quote.click()
  await expect(page.getByText('Quote on X', { exact: true })).toBeVisible()
  await expect(page.getByText('Quote on Bluesky', { exact: true })).toBeVisible()
})
