import { test, expect } from './fixtures'
import { loginAs, waitForApp } from './helpers'
import { mockHiveAccountReads } from './hive-fixtures'

test.use({ serviceWorkers: 'block' })

const THEME = {
  schema: 'banksia.io/theme@1',
  scope: 'profile',
  id: 'e2e-customise',
  name: 'E2E Customise',
  mood: 'A deterministic profile skin',
  description: 'Used by the customisation E2E suite.',
  author: 'ausbitbank',
  remixedFrom: null,
  tags: ['dark', 'test'],
  mode: 'dark',
  tokens: {
    bg: '#0d1114',
    surface: '#151c21',
    surfaceAlt: '#1d1d1d',
    text: '#e4eaed',
    muted: '#90a4ae',
    border: '#2a3942',
    primary: '#3e92cc',
    secondary: '#e31337',
    accent: '#9c27b0',
    positive: '#81c784',
    negative: '#e57373',
    warning: '#ffb74d',
    info: '#81d4fa'
  },
  type: { body: 'sans', display: 'sans', mono: 'mono' },
  shape: { radius: 'soft', border: 'hairline', shadow: 'soft' },
  effects: { texture: 'none', motion: 'subtle', ambient: 'none' },
  profile: {
    background: 'mesh',
    avatarFrame: 'ring',
    nameplate: 'gradient',
    card: 'glass',
    status: { text: '', icon: 'none' },
    circle: [],
    badges: { selected: [], showLevel: true },
    post: 'none',
    atmosphere: { source: 'none', treatment: 'duotone', intensity: 'medium', focus: 'center' },
    visual: { link: 'underline', button: 'solid', chip: 'pill', divider: 'hairline', image: 'none', gradient: 'none' },
    links: [],
    banner: null
  }
}

const BLOG = {
  version: 1,
  claimed: true,
  title: 'Ausbitbank writes',
  description: 'A deterministic account blog used by the E2E suite.',
  theme: 'auto',
  accent: '',
  mode: 'auto',
  layout: 'grid',
  width: 'comfortable',
  typography: 'theme',
  hero: 'cover',
  heroFocus: 'center',
  showTags: true,
  showReadingTime: true,
  nav: [],
  blocks: [],
  css: '',
  logo: '',
  heroImage: '',
  favicon: '',
  portfolio: { enabled: false, title: 'Portfolio', description: '', layout: 'grid', items: [] },
  shop: { enabled: false, title: 'Shop', description: '', source: 'account', tags: [], featured: [], layout: 'grid', sort: 'newest', showSoldOut: false },
  pinned: [],
  hiddenPosts: [],
  hiddenTags: [],
  authors: [],
  community: '',
  showPayout: false,
  showComments: true,
  directory: false,
  ogImage: '',
  customDomain: '',
  updatedAt: ''
}

function accountWithBlog (name = 'ausbitbank') {
  return {
    posting_json_metadata: JSON.stringify({
      profile: {
        name: 'Ausbitbank',
        about: 'A deterministic Hive account.',
        profile_image: 'https://images.hive.blog/u/' + name + '/avatar'
      },
      'banksia.io': { theme: THEME, blog: BLOG }
    })
  }
}

test('customise is one tabbed surface for every design target', async ({ page }) => {
  await page.goto('/customise')
  await waitForApp(page)

  await expect(page).toHaveURL(/\/customise\/appearance$/)
  await expect(page.getByRole('tab', { name: 'Site appearance' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Profile skin' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Blog look and settings' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Design library' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Make the Hive yours' })).toBeVisible()

  await page.getByRole('tab', { name: 'Profile skin' }).click()
  await expect(page).toHaveURL(/\/customise\/profile$/)
  await expect(page.getByRole('heading', { name: 'Skin Studio' })).toBeVisible()

  await page.getByRole('tab', { name: 'Blog look and settings' }).click()
  await expect(page).toHaveURL(/\/customise\/blog$/)
  await expect(page.getByRole('heading', { name: 'Your blog on banksia.io' })).toBeVisible()

  await page.getByRole('tab', { name: 'Design library' }).click()
  await expect(page).toHaveURL(/\/customise\/library$/)
  await expect(page.getByRole('heading', { name: 'Design library' })).toBeVisible()
})

test('legacy design URLs redirect into the Customise tabs', async ({ page }) => {
  await page.goto('/appearance')
  await waitForApp(page)
  await expect(page).toHaveURL(/\/customise\/appearance$/)

  await page.goto('/settings/skin')
  await waitForApp(page)
  await expect(page).toHaveURL(/\/customise\/profile$/)

  await page.goto('/themes')
  await waitForApp(page)
  await expect(page).toHaveURL(/\/customise\/library$/)

  await page.goto('/settings/blog')
  await waitForApp(page)
  await expect(page).toHaveURL(/\/customise\/blog$/)
})

test('blog settings previews the public blog and its profile-skin source', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await mockHiveAccountReads(page, {
    accountsByName: { ausbitbank: accountWithBlog() }
  })

  await page.goto('/customise/blog?account=ausbitbank')
  await waitForApp(page)
  await expect(page.locator('#look')).toBeVisible()

  await expect(page.getByText('Public blog only', { exact: false })).toBeVisible()
  await expect(page.getByText(/Colours, type and shape come from your profile skin/)).toBeVisible()
  const preview = page.locator('.blog-design-preview')
  await expect(preview).toBeVisible()
  await expect(preview.getByText('Latest posts')).toBeVisible()
})

test('claim wizard defaults to the published profile skin', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await mockHiveAccountReads(page, {
    accountsByName: { ausbitbank: accountWithBlog() }
  })

  await page.goto('/claim?account=ausbitbank')
  await waitForApp(page)
  await expect(page.locator('.claim-card')).toBeVisible()
  await page.locator('.claim-card').getByRole('button', { name: /Continue|Update my blog/ }).click()

  await expect(page.getByText('My profile skin')).toBeVisible()
  await expect(page.getByRole('button', { name: /My profile skin/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.claim-preview')).toBeVisible()
  await expect(page.locator('.claim-preview').getByText('Latest posts')).toBeVisible()
})

test('design library previews a blog look before using it', async ({ page }) => {
  await page.goto('/customise/library')
  await waitForApp(page)

  await page.getByRole('tab', { name: 'Blog looks' }).click()
  await expect(page.locator('.wall-card--blog').filter({ hasText: 'Paper' })).toBeVisible()
  await page.locator('.wall-card--blog').filter({ hasText: 'Paper' }).getByRole('button', { name: 'Preview' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Blog look')
  await expect(dialog.locator('.blog-design-preview')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Use in my blog' })).toHaveAttribute('href', '/customise/blog#look')
})
