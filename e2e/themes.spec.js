import { test, expect } from './fixtures.js'
import { waitForApp } from './helpers.js'
import { mockHiveAccountReads } from './hive-fixtures.js'

test.use({ serviceWorkers: 'block' })

const SKIN = {
  schema: 'hive.ausbit.dev/theme@1',
  scope: 'profile',
  id: 'e2e-neon',
  name: 'E2E Neon',
  mood: 'A test skin',
  description: 'A test skin.',
  author: 'ausbitbank',
  remixedFrom: null,
  tags: ['dark', 'test'],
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
    ticker: 'E2E skin ticker',
    stickers: ['hex'],
    atmosphere: { source: 'cover', treatment: 'duotone', intensity: 'medium' },
    visual: { link: 'glow', button: 'pill', chip: 'stamp', divider: 'hex', image: 'rounded', gradient: 'diagonal' },
    banner: null
  }
}

test('appearance switches to Hive Light and persists after reload', async ({ page }) => {
  await page.goto('/customise/appearance')
  await waitForApp(page)
  await page.locator('.theme-card').filter({ hasText: 'Hive Light' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'hive-light')
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'light')
  await expect(page.locator('body')).toHaveClass(/body--light/)

  await page.reload()
  await waitForApp(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'hive-light')
  await expect(page.locator('body')).toHaveClass(/body--light/)
})

test('seasonal year-end themes are labelled and switch the site palette', async ({ page }) => {
  await page.goto('/customise/appearance')
  await waitForApp(page)

  const evergreen = page.locator('.theme-card').filter({ hasText: 'Evergreen Noel' })
  await expect(evergreen).toContainText('Seasonal')
  await expect(evergreen).toContainText('Scene')
  await evergreen.click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'evergreen-noel')
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
  await expect(page.locator('html')).toHaveAttribute('data-backdrop', 'pine-forest')
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage))
    .toContain('pine-forest.svg')

  const harvest = page.locator('.theme-card').filter({ hasText: 'Kinara Harvest' })
  await expect(harvest).toContainText('Seasonal')
  await harvest.click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'kinara-harvest')
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'light')
  await expect(page.locator('html')).toHaveAttribute('data-backdrop', 'harvest-table')
})

test('a published profile skin is scoped and can be hidden', async ({ page }) => {
  test.skip(Boolean(process.env.OBSCURA_CDP), 'Obscura does not rewrite mocked API responses')

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z7h8AAAAASUVORK5CYII=',
    'base64'
  )
  await page.route('https://images.hive.blog/**', async route => {
    await route.fulfill({ status: 200, contentType: 'image/png', body: png })
  })

  const metadata = {
    version: 2,
    profile: {
      name: 'Ausbitbank',
      about: 'A deterministic Hive account used by the Banksia E2E suite.',
      profile_image: 'https://images.hive.blog/u/ausbitbank/avatar',
      cover_image: 'https://images.hive.blog/DQmcover/cover.png'
    },
    'banksia.io': { theme: SKIN }
  }
  await mockHiveAccountReads(page, {
    account: { posting_json_metadata: JSON.stringify(metadata) }
  })

  await page.goto('/@ausbitbank')
  await waitForApp(page)
  const skin = page.locator('.skin-scope')
  await expect(skin).toBeVisible()
  await expect(page.locator('.skin-badge')).toContainText('Skin by')
  // The legacy ticker is migrated to a static status line; stickers are gone.
  await expect(page.locator('.skin-status')).toContainText('E2E skin ticker')
  await expect(page.locator('.skin-ticker')).toHaveCount(0)
  await expect(page.locator('.skin-sticker-tray')).toHaveCount(0)
  await expect(skin).toHaveAttribute('data-skin-background', 'mesh')
  await expect(skin).toHaveAttribute('data-avatar-frame', 'ring')
  await expect(skin).toHaveAttribute('data-skin-link', 'glow')
  await expect(skin).toHaveAttribute('data-skin-button', 'pill')
  await expect(skin).toHaveAttribute('data-skin-gradient', 'diagonal')
  await expect(skin.locator('.skin-atmosphere')).toBeVisible()
  await expect(skin.locator('.skin-atmosphere')).toHaveAttribute('data-treatment', 'duotone')
  await expect(skin.locator('.skin-banner')).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'hive-dark')

  // Account subpages keep the same skin scope as the profile.
  for (const subpage of ['communities', 'upvotes', 'downvotes']) {
    await page.goto('/@ausbitbank/' + subpage)
    await waitForApp(page)
    await expect(page.locator('.skin-scope')).toBeVisible()
  }
  await page.goto('/@ausbitbank')
  await waitForApp(page)
  await expect(page.locator('.skin-scope')).toBeVisible()

  await page.getByRole('button', { name: 'Ignore this skin' }).click()
  await expect(page.locator('.skin-scope')).toHaveCount(0)
  const ignored = await page.evaluate(() => JSON.parse(localStorage.getItem('ausbit:appearance') || '{}').ignoredSkinAuthors)
  expect(ignored).toContain('ausbitbank')

  await page.goto('/customise/appearance')
  await waitForApp(page)
  await page.getByRole('button', { name: 'Show skins by @ausbitbank again' }).click()
  await page.goto('/@ausbitbank')
  await waitForApp(page)
  await expect(page.locator('.skin-scope')).toBeVisible()

  await page.getByRole('button', { name: 'Hide all skins' }).click()
  await expect(page.locator('.skin-scope')).toHaveCount(0)
  const preference = await page.evaluate(() => JSON.parse(localStorage.getItem('ausbit:appearance') || '{}').profileSkins)
  expect(preference).toBe('off')
})
