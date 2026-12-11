import { test, expect } from './fixtures.js'
import { loginAs, readQueue, runAxe, waitForApp } from './helpers.js'
import { mockHiveAccountReads } from './hive-fixtures.js'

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

function demoPack () {
  return {
    schema: 'banksia.io/theme-pack@1',
    name: 'Holo Warden',
    description: 'A deterministic demo look.',
    author: 'holozing',
    theme: {
      ...THEME,
      id: 'demo-e2e',
      name: 'Demo E2E',
      author: 'holozing'
    },
    blog: {
      settings: {
        version: 1,
        claimed: true,
        title: 'Demo blog title',
        description: 'This identity must not be copied.',
        theme: 'auto',
        mode: 'dark',
        accent: '#63e6ff',
        layout: 'magazine',
        width: 'wide',
        typography: 'serif',
        hero: 'minimal',
        heroFocus: 'top',
        showTags: false,
        showReadingTime: false,
        nav: [{ label: 'Demo nav', href: 'https://example.com/' }],
        logo: 'https://files.banksia.io/demos/holozing/assets/logo.png',
        heroImage: 'https://files.banksia.io/demos/holozing/assets/hero.png',
        customDomain: 'demo.example',
        blocks: [{ type: 'hero', visible: true }]
      },
      css: '.blog-shell{--demo-look:1}'
    }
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
})

test('design library applies a demo look without copying the demo blog identity', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await mockHiveAccountReads(page, {
    accountsByName: { ausbitbank: accountWithBlog() }
  })
  await page.route('https://files.banksia.io/demos/**/*.pack.json', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(demoPack())
  }))

  await page.goto('/customise/library')
  await waitForApp(page)
  await page.getByRole('tab', { name: 'Demo skins' }).click()
  await page.getByRole('button', { name: /Holo Warden/ }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Holo Warden')
  await expect(dialog).toContainText('Only the design is copied')
  await expect(dialog.getByText('Your profile skin')).toBeVisible()
  await expect(dialog.getByText('Your blog look')).toBeVisible()
  await expect(dialog.locator('.blog-design-preview')).toBeVisible()
  expect(await runAxe(page)).toEqual([])
  await dialog.getByRole('button', { name: 'Add to signing queue' }).click()

  await expect.poll(async () => (await readQueue(page))?.items?.length || 0).toBeGreaterThan(0)
  const item = (await readQueue(page)).items.at(-1)
  expect(item[0]).toBe('ausbitbank')
  expect(item[1]).toBe('posting')
  expect(item[2][0]).toBe('account_update2')

  const metadata = JSON.parse(item[2][1].posting_json_metadata)
  expect(metadata.profile).toMatchObject({ name: 'Ausbitbank', about: 'A deterministic Hive account.' })
  expect(metadata['banksia.io'].theme).toMatchObject({ author: 'ausbitbank', remixedFrom: 'holozing', id: 'demo-e2e' })
  expect(metadata['banksia.io'].blog).toMatchObject({
    title: 'Ausbitbank writes',
    description: 'A deterministic account blog used by the E2E suite.',
    mode: 'dark',
    layout: 'magazine',
    width: 'wide',
    typography: 'serif',
    hero: 'minimal',
    heroFocus: 'top',
    showTags: false,
    showReadingTime: false,
    nav: [],
    logo: '',
    heroImage: '',
    customDomain: ''
  })
  expect(metadata['banksia.io'].blog.css.startsWith('gz:')).toBe(true)
})
