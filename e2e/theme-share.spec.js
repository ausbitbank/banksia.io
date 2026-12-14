import { test, expect } from './fixtures.js'
import { hiveRouteMatcher, loginAs, waitForApp } from './helpers.js'

test.use({ serviceWorkers: 'block' })

const HIVE_HOSTS = [
  'https://api.hive.blog',
  'https://api.openhive.network',
  'https://api.deathwing.me',
  'https://rpc.mahdiyari.info',
  'https://techcoderx.com',
  'https://api.syncad.com',
  'https://hive.atexoras.com:2096',
  'https://hiveapi.actifit.io',
  'https://api.c0ff33a.uk'
]

const ALICE_THEME = {
  schema: 'hive.ausbit.dev/theme@1',
  scope: 'profile',
  id: 'alice-neon',
  name: 'Alice Neon',
  mood: 'A wall card to remix',
  description: 'A published skin used by the theme-sharing E2E test.',
  author: 'alice',
  remixedFrom: null,
  tags: ['dark', 'neon', 'featured'],
  mode: 'dark',
  tokens: {
    bg: '#070a18',
    surface: '#10152b',
    surfaceAlt: '#161d38',
    text: '#eef2ff',
    muted: '#9aa8d6',
    border: '#2a3560',
    primary: '#5ce1e6',
    secondary: '#ff5cc8',
    accent: '#a78bfa',
    positive: '#4ade80',
    negative: '#fb7185',
    warning: '#fbbf24',
    info: '#60a5fa'
  },
  type: { body: 'sans', display: 'grotesk', mono: 'mono' },
  shape: { radius: 'soft', border: 'hairline', shadow: 'glow' },
  effects: { texture: 'grid', motion: 'none', ambient: 'none' },
  profile: {
    background: 'mesh',
    avatarFrame: 'ring',
    nameplate: 'gradient',
    card: 'glass',
    status: { text: 'On the theme wall', icon: 'spark' },
    circle: [],
    badges: { selected: [{ source: 'peakd', id: 'badge-069069' }], showLevel: false },
    post: 'none',
    atmosphere: { source: 'none', treatment: 'duotone', intensity: 'medium' },
    visual: { link: 'glow', button: 'pill', chip: 'stamp', divider: 'hex', image: 'rounded', gradient: 'diagonal' },
    banner: null
  }
}

function account (name, metadata = {}) {
  return {
    name,
    json_metadata: '{}',
    posting_json_metadata: JSON.stringify(metadata),
    vesting_shares: '0.000000 VESTS',
    received_vesting_shares: '0.000000 VESTS',
    delegated_vesting_shares: '0.000000 VESTS',
    vesting_withdraw_rate: '0.000000 VESTS',
    last_vote_time: '2026-11-01T00:00:00',
    voting_power: 10000,
    post_count: 0,
    created: '2020-01-01T00:00:00',
    reputation: 0
  }
}

async function mockChain (page) {
  for (const host of HIVE_HOSTS) {
    await page.route(hiveRouteMatcher(host), async route => {
      const payload = route.request().postDataJSON?.() || {}
      if (payload.method === 'condenser_api.get_following') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: [{ following: 'alice' }] })
        })
        return
      }
      if (payload.method === 'condenser_api.get_followers') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: [{ follower: 'badge-069069' }] })
        })
        return
      }
      if (payload.method === 'condenser_api.get_accounts') {
        const names = payload.params?.[0] || []
        const result = names.map(name => {
          if (name === 'alice') {
            return account('alice', {
              profile: { name: 'Alice', about: 'A Hive author', profile_image: 'https://images.hive.blog/u/alice/avatar' },
              'hive.ausbit.dev': { theme: ALICE_THEME }
            })
          }
          if (name === 'badge-069069') {
            return account('badge-069069', {
              profile: {
                name: 'NFT Showroom Verified Artist',
                about: 'Verified by the NFT Showroom team',
                profile_image: 'https://files.peakd.com/file/badge.png'
              }
            })
          }
          return account(name)
        })
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, result })
        })
        return
      }
      if (payload.method === 'bridge.get_follow_list') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: [] })
        })
        return
      }
      if (payload.method === 'condenser_api.get_dynamic_global_properties') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: {
              head_block_number: 100000000,
              last_irreversible_block_num: 99999999,
              time: '2026-01-01T00:00:00',
              current_witness: 'alice',
              total_vesting_fund_hive: '150000000.000 HIVE',
              total_vesting_shares: '400000000000.000000 VESTS'
            }
          })
        })
        return
      }
      if (payload.method === 'bridge.get_account_posts') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: [] })
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'Unmocked method ' + payload.method } })
      })
    })
  }
  await page.route('https://hivebuzz.me/**', async route => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z7h8AAAAASUVORK5CYII=', 'base64')
  await page.route('https://images.hive.blog/**', async route => {
    await route.fulfill({ status: 200, contentType: 'image/png', body: png })
  })
  await page.route('https://files.peakd.com/**', async route => {
    await route.fulfill({ status: 200, contentType: 'image/png', body: png })
  })
}

test('wall filters, remix and local palette preview stay local', async ({ page }) => {
  await loginAs(page, 'viewer')
  await mockChain(page)
  await page.goto('/customise/library')
  await waitForApp(page)

  await page.getByRole('tab', { name: 'Following' }).click()
  const aliceCard = page.locator('.wall-card--skin').filter({ hasText: '@alice' })
  await expect(aliceCard).toBeVisible()

  const search = page.locator('.wall-filters__search input')
  await search.fill('nobody')
  await expect(page.getByRole('heading', { name: 'No skins here yet' })).toBeVisible()
  await search.fill('alice')
  await expect(aliceCard).toBeVisible()

  await aliceCard.getByRole('button', { name: 'Remix' }).click()
  await expect(page).toHaveURL(/\/customise\/profile\?remix=1/)
  await expect(page.locator('.studio-remix')).toContainText('Remix of @alice')
  await expect(page.locator('.studio-remix')).toContainText('not yet published')

  await page.goto('/customise/library')
  await waitForApp(page)
  await page.getByRole('tab', { name: 'Following' }).click()
  await page.locator('.wall-card--skin').filter({ hasText: '@alice' }).getByRole('button', { name: 'Preview colours' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Alice Neon')
  await dialog.getByRole('button', { name: 'Use on this device' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'custom')
  const adopted = await page.evaluate(() => JSON.parse(localStorage.getItem('ausbit:appearance') || '{}').customTheme)
  expect(adopted.name).toBe('Alice Neon')
  expect(adopted.mood).toContain('@alice')
})

test('viewer skin controls persist and reverse', async ({ page }) => {
  await page.goto('/customise/appearance')
  await waitForApp(page)

  const status = page.getByLabel('Show profile status lines')
  const extras = page.getByLabel('Show profile shelf extras')
  await status.click()
  await extras.click()

  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ausbit:appearance') || '{}'))
  expect(stored.showSkinStatus).toBe(false)
  expect(stored.showSkinExtras).toBe(false)

  await page.reload()
  await waitForApp(page)
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ausbit:appearance') || '{}'))
  expect(stored.showSkinStatus).toBe(false)
  expect(stored.showSkinExtras).toBe(false)

  await page.getByLabel('Show profile status lines').click()
  await page.getByLabel('Show profile shelf extras').click()
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('ausbit:appearance') || '{}').showSkinStatus)).toBe(true)
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('ausbit:appearance') || '{}').showSkinExtras)).toBe(true)
})

test('studio badge picker adds an earned badge to the preview', async ({ page }) => {
  await loginAs(page, 'viewer')
  await mockChain(page)
  let badgeScans = 0
  page.on('request', request => {
    if ((request.postData() || '').includes('condenser_api.get_followers')) badgeScans += 1
  })

  await page.goto('/customise/profile')
  await waitForApp(page)
  await expect(page.locator('.studio-publish')).toBeVisible({ timeout: 20000 })

  const badgeSection = page.locator('.studio-section').filter({ hasText: 'Issued by PeakD or HiveBuzz' })
  await expect(badgeSection.getByRole('heading', { name: 'PeakD' })).toBeVisible()
  const peakdBadge = badgeSection.getByRole('button', { name: /NFT Showroom Verified Artist/ })
  await expect(peakdBadge).toBeVisible()
  await peakdBadge.click()
  await expect(badgeSection.locator('.badge-picker__count')).toContainText('1 / 6 selected')

  const scansBeforeRefresh = badgeScans
  await badgeSection.getByRole('button', { name: 'Refresh' }).click()
  await expect.poll(() => badgeScans).toBeGreaterThan(scansBeforeRefresh)

  await expect(page.locator('.studio-preview').getByRole('button', { name: /NFT Showroom Verified Artist/ })).toBeVisible()

  await page.locator('.studio-preview__controls').getByRole('button', { name: 'Blog', exact: true }).click()
  await expect(page.locator('.studio-preview__meta')).toContainText('Blog preview')
  await expect(page.locator('.studio-preview__blog')).toBeVisible()
  await expect(page.locator('.studio-preview__blog').getByText('Latest posts')).toBeVisible()
})

test('theme code export and import preview before apply', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await loginAs(page, 'viewer')
  await mockChain(page)
  await page.goto('/customise/profile')
  await waitForApp(page)
  await expect(page.locator('.studio-publish')).toBeVisible({ timeout: 20000 })
  const copy = page.getByRole('button', { name: 'Copy theme code' })
  await expect(copy).toBeEnabled({ timeout: 20000 })
  await copy.click()
  await expect.poll(
    () => page.evaluate(() => navigator.clipboard.readText()),
    { timeout: 5000 }
  ).toMatch(/^hive-theme:1:/)
  const code = await page.evaluate(() => navigator.clipboard.readText())

  await page.getByRole('button', { name: 'Import code' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('textarea').fill(code)
  await dialog.getByRole('button', { name: 'Check code' }).click()
  await expect(dialog.locator('.studio-import__preview')).toBeVisible()
  await expect(dialog).toContainText('My Hive skin')
  await dialog.getByRole('button', { name: 'Use this theme' }).click()
  await expect(page.getByRole('button', { name: 'Copy theme code' })).toBeVisible()

  await page.getByRole('button', { name: 'Import code' }).click()
  const badDialog = page.getByRole('dialog')
  await badDialog.locator('textarea').fill('not a theme code')
  await badDialog.getByRole('button', { name: 'Check code' }).click()
  await expect(badDialog.locator('.studio-errors')).toContainText('not a Hive theme code')
})
