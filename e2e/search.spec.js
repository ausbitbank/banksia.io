import { test, expect } from './fixtures.js'
import { HIVE_API_HOSTS, runAxe, waitForApp, waitForSettledPage } from './helpers.js'

const HIVE_API_ORIGINS = new Set(HIVE_API_HOSTS.map(host => new URL(host).origin))

/** Playwright URL predicate; avoids a dynamic regex built from host strings. */
function isHiveApiUrl (url) {
  return HIVE_API_ORIGINS.has(url.origin)
}

/** Answer the search reads with empty result sets so the empty state is deterministic. */
async function mockEmptyHiveSearch (page) {
  await page.route(isHiveApiUrl, async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    let body
    try {
      body = JSON.parse(request.postData() || '{}')
    } catch {
      return route.continue()
    }
    const method = String(body.method || '')
    const empty = [
      'condenser_api.lookup_accounts',
      'condenser_api.get_accounts',
      'condenser_api.get_witnesses_by_vote',
      'bridge.get_ranked_posts',
      'bridge.list_communities',
      'database_api.list_proposals'
    ]
    if (!empty.includes(method)) return route.continue()
    const result = method === 'database_api.list_proposals' ? { proposals: [] } : []
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, result })
    })
  })
}

test.describe('unified search and discovery', () => {
  test('pasting a post link jumps straight to the post', async ({ page }) => {
    const target = '/@ausbitbank/hive-ausbit-dev-an-open-source-hive-block-explorer-post-viewer-and-more'
    await page.goto('/search?q=' + encodeURIComponent('https://peakd.com' + target))
    await waitForApp(page)
    await expect(page).toHaveURL(new RegExp(target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'), { timeout: 30000 })
  })

  test('search page renders a query and groups results by type', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/search?q=hive')
    await waitForApp(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Search Hive' })).toBeVisible({ timeout: 30000 })
    await expect(page.locator('.search-status')).toContainText(/results? for/, { timeout: 45000 })
    await expect(page.locator('.search-group').first()).toBeVisible({ timeout: 45000 })

    const tabs = page.getByRole('navigation', { name: 'Search result types' })
    await tabs.getByRole('button', { name: /^Posts/ }).click()
    await expect.poll(() => new URL(page.url()).searchParams.get('type')).toBe('posts')
    await expect(page.locator('.search-group')).toHaveCount(1, { timeout: 45000 })

    await tabs.getByRole('button', { name: /^All/ }).click()
    await expect.poll(() => new URL(page.url()).searchParams.get('type')).toBeNull()
  })

  test('a collapsed search result can be shown per row', async ({ page }) => {
    test.setTimeout(120000)
    await page.addInitScript(() => {
      localStorage.setItem('hive:moderation:v1:guest', JSON.stringify({
        preset: 'follow-only',
        custom: null,
        listsOverrideFollows: false,
        disclosureSeen: true,
        overrides: {
          showAuthors: [],
          hideAuthors: [],
          showItems: [],
          hideItems: [],
          ignoredVoters: []
        }
      }))
    })

    await page.goto('/search?q=hive&type=posts')
    await waitForApp(page)
    await expect(page.locator('.search-status')).toContainText(/results? for/, { timeout: 45000 })

    const show = page.getByRole('button', { name: /^Show .* anyway$/ }).first()
    await expect(show).toBeVisible({ timeout: 45000 })
    const item = page.locator('li[data-result-key]').filter({ has: show }).first()
    const key = await item.getAttribute('data-result-key')
    expect(key).toBeTruthy()
    await expect(item.locator('.result-row__description')).toHaveCount(0)

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await waitForSettledPage(page)
      expect(await runAxe(page, { context: '.result-list' }), width + 'px').toEqual([])
    }

    await show.click()
    const shown = page.locator('li[data-result-key="' + String(key).replace(/"/g, '\\"') + '"]')
    await expect(shown.locator('.result-row__description')).toBeVisible()
    await expect(shown.locator('.result-row__moderation')).toHaveCount(0)
    await expect(shown.locator('.result-row__open')).toBeFocused()

    const violations = await runAxe(page, { context: '.result-list' })
    expect(violations).toEqual([])

    const policy = await page.evaluate(() => JSON.parse(localStorage.getItem('hive:moderation:v1:guest') || '{}'))
    expect(policy.overrides.showItems.length).toBeGreaterThan(0)
  })

  test('search labels each entity type and ranks the exact account first', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/search?q=ausbitbank')
    await waitForApp(page)
    await expect(page.locator('.search-status')).toContainText(/Showing .*results? for/, { timeout: 45000 })

    const accounts = page.locator('.search-group').filter({
      has: page.getByRole('heading', { name: 'Accounts', exact: true })
    })
    await expect(accounts.locator('.home-eyebrow')).toHaveText('Account')
    await expect(accounts.locator('.result-row__title').first()).toHaveText('@ausbitbank')

    const posts = page.locator('.search-group').filter({
      has: page.getByRole('heading', { name: 'Posts', exact: true })
    })
    await expect(posts.locator('.home-eyebrow')).toHaveText('Post')

    const tags = page.locator('.search-group').filter({
      has: page.getByRole('heading', { name: 'Tags', exact: true })
    })
    if (await tags.count()) await expect(tags.locator('.home-eyebrow')).toHaveText('Tag')
  })

  test('no matches shows an honest zero-count tag suggestion', async ({ page }) => {
    test.setTimeout(120000)
    const term = 'zzw167nonsense'
    await mockEmptyHiveSearch(page)
    await page.goto('/search?q=' + term + '&smart=0')
    await waitForApp(page)
    await expect(page.locator('.search-status')).toContainText('No results for', { timeout: 45000 })
    await expect(page.locator('.search-status')).toContainText('#' + term)

    const tags = page.locator('.search-group').filter({
      has: page.getByRole('heading', { name: 'Tags', exact: true })
    })
    await expect(tags).toContainText('Explore the #' + term + ' feed')
    // The synthetic row is a suggestion, never a fabricated "recent" count.
    await expect(tags.locator('.result-row__badge')).toHaveCount(0)
    const allTab = page.getByRole('navigation', { name: 'Search result types' }).getByRole('button', { name: /^All/ })
    await expect(allTab).not.toContainText('1')
  })

  test('a shared search URL restores filters and the query', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/search?q=photography&type=tags&tag=photography&sort=created')
    await waitForApp(page)
    await expect(page.getByLabel('Search or paste a Hive URL')).toHaveValue('photography')
    await expect(page.locator('.search-option--active')).toContainText('Newest')
    await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeVisible({ timeout: 45000 })

    await page.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect.poll(() => new URL(page.url()).searchParams.get('tag')).toBeNull()
  })

  test('saved searches persist on this device', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/search?q=hive&type=posts')
    await waitForApp(page)
    await expect(page.getByRole('button', { name: 'Save search' })).toBeVisible({ timeout: 45000 })
    await page.getByRole('button', { name: 'Save search' }).click()
    await expect(page.getByRole('heading', { name: 'Saved searches' })).toBeVisible()

    await page.reload()
    await waitForApp(page)
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible({ timeout: 45000 })
    expect(await page.evaluate(() => localStorage.getItem('savedSearches'))).toContain('/search?q=hive')

    await page.getByRole('button', { name: /^Remove saved search/ }).first().click()
    await expect(page.getByRole('heading', { name: 'Saved searches' })).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => localStorage.getItem('savedSearches'))).not.toContain('/search?q=hive')
  })

  test('command palette captures the first keys typed after the shortcut', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/')
    await waitForApp(page)
    await expect(page.locator('.command-trigger')).toBeVisible({ timeout: 20000 })

    await page.keyboard.press('Control+k')
    // Regression: focus used to wait for the opening transition, so the first
    // characters typed right after the shortcut were dropped.
    await page.keyboard.type('hive', { delay: 0 })

    await expect(page.locator('.command-palette input').first()).toHaveValue('hive')
  })

  test('command palette deep-links to the full search page', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/')
    await waitForApp(page)
    await expect(page.locator('.command-trigger')).toBeVisible({ timeout: 20000 })
    await page.locator('.command-trigger').first().click()
    const palette = page.locator('.command-palette')
    await expect(palette).toBeVisible({ timeout: 15000 })
    await palette.locator('input').first().fill('hive')
    await expect(page.getByRole('button', { name: /Search for “hive”/ })).toBeVisible()
    await page.getByRole('button', { name: /Search for “hive”/ }).click()
    await page.waitForURL('**/search?q=hive')
    await expect(page.getByLabel('Search or paste a Hive URL')).toHaveValue('hive')
  })
})
