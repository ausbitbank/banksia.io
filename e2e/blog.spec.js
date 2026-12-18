import { gzipSync } from 'node:zlib'
import { test, expect } from './fixtures.js'
import { loginAs, readQueue, runAxe, waitForSettledPage } from './helpers.js'

function encodedCss (css) {
  return 'gz:' + gzipSync(Buffer.from(css)).toString('base64')
}

// The production build registers a service worker on loopback. Keep it out of
// these network-mocked tests so navigation is always served by the fixture.
test.use({ serviceWorkers: 'block' })

const ACCOUNT = {
  name: 'alice',
  created: '2025-01-01T00:00:00',
  reputation: '1234567890',
  post_count: 42,
  json_metadata: '',
  posting_json_metadata: JSON.stringify({
    profile: {
      name: 'Alice',
      about: 'Writer and photographer.',
      profile_image: 'https://images.hive.blog/u/alice/avatar'
    },
    'banksia.io': {
      blog: {
        version: 1,
        claimed: true,
        title: 'Alice writes',
        description: 'Notes from the garden.',
        theme: 'paper',
        directory: true
      }
    }
  })
}

const UNCLAIMED_ACCOUNT = {
  ...ACCOUNT,
  posting_json_metadata: JSON.stringify({
    profile: {
      name: 'Alice',
      about: 'Writer and photographer.',
      profile_image: 'https://images.hive.blog/u/alice/avatar'
    }
  })
}

function accountWithBlog (blog) {
  return {
    ...ACCOUNT,
    posting_json_metadata: JSON.stringify({
      profile: {
        name: 'Alice',
        about: 'Writer and photographer.',
        profile_image: 'https://images.hive.blog/u/alice/avatar'
      },
      'banksia.io': {
        blog: {
          version: 1,
          claimed: true,
          title: 'Alice writes',
          description: 'Notes from the garden.',
          theme: 'paper',
          ...blog
        }
      }
    })
  }
}

const PROFILE = {
  name: 'alice',
  metadata: {
    profile: {
      name: 'Alice',
      about: 'Writer and photographer.',
      profile_image: 'https://images.hive.blog/u/alice/avatar'
    }
  }
}

const POSTS = [
  {
    author: 'alice',
    permlink: 'a-post',
    title: 'A post',
    body: 'Hello from the garden.',
    created: '2026-11-20T10:00:00',
    depth: 0,
    json_metadata: JSON.stringify({ image: ['https://images.hive.blog/garden.png'] }),
    stats: { total_votes: 3 }
  },
  {
    author: 'alice',
    permlink: 'another-post',
    title: 'Another post',
    body: 'More notes from the garden.',
    created: '2026-11-19T10:00:00',
    depth: 0,
    json_metadata: JSON.stringify({ image: ['https://images.hive.blog/notes.png'] }),
    stats: { total_votes: 1 }
  }
]

const PRODUCTS = [
  {
    author: 'alice',
    permlink: 'managed-hosting',
    title: 'Managed Hive hosting',
    body: 'Managed hosting for a Hive project.',
    created: '2026-11-18T10:00:00',
    last_update: '2026-11-19T10:00:00',
    depth: 0,
    json_metadata: JSON.stringify({
      content_type: 'product',
      version: 0.1,
      currency: 'HIVE:HBD',
      price: 25,
      subscription: 0,
      status: 1,
      tags: ['hosting', 'linux'],
      image: ['https://images.hive.blog/hosting.png']
    }),
    stats: { total_votes: 2 }
  },
  {
    author: 'alice',
    permlink: 'consulting',
    title: 'Consulting call',
    body: 'A monthly consulting call.',
    created: '2026-11-17T10:00:00',
    depth: 0,
    json_metadata: JSON.stringify({
      content_type: 'product',
      version: 0.1,
      currency: 'HIVE:HBD',
      price: 50,
      subscription: 1,
      subscription_recurrence: 730,
      status: 1,
      tags: ['consulting']
    }),
    stats: { total_votes: 1 }
  }
]

const MEMBERSHIP_PRODUCT = {
  author: 'alice',
  permlink: 'membership',
  title: 'The Orchid Letter',
  body: 'Weekly orchid field notes and the full archive.',
  created: '2026-11-16T10:00:00',
  depth: 0,
  json_metadata: JSON.stringify({
    content_type: 'product',
    version: 0.1,
    currency: 'HIVE:HBD',
    price: 5,
    subscription: 1,
    subscription_recurrence: 730,
    status: 1,
    tags: ['membership', 'vault'],
    banksia_vault_product: {
      v: 1,
      plan: 'member',
      container: 'banksia-vault',
      archive: 'all',
      executions: 12,
      benefits: ['Weekly orchid notes', 'Full archive']
    }
  }),
  stats: { total_votes: 1 }
}

const GLOBAL_PROPS = {
  head_block_number: 1,
  head_block_id: '0000000000000000000000000000000000000000',
  time: '2026-11-27T00:00:00',
  current_witness: 'alice',
  total_vesting_fund_hive: '1.000 HIVE',
  total_vesting_shares: '1.000000 VESTS',
  hbd_interest_rate: 0
}

async function mockHive (page, { account = ACCOUNT, profile = PROFILE, posts = POSTS, history = [], recurrent = [], postFallback = 'first' } = {}) {
  // Obscura sends the bare host without a trailing slash; a `/**` glob does
  // not match that, so use an explicit regex for both shapes.
  await page.route(/^https:\/\/api\.hive\.blog(?:\/.*)?$/, async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    let body
    try {
      body = JSON.parse(request.postData() || '{}')
    } catch {
      return route.continue()
    }
    let result
    switch (body.method) {
      case 'condenser_api.get_accounts':
        result = [account]
        break
      case 'bridge.get_profile':
        result = profile
        break
      case 'bridge.get_account_posts':
        result = posts
        break
      case 'bridge.get_post': {
        const permlink = body.params && body.params.permlink
        result = posts.find(post => post.permlink === permlink) ||
          (postFallback === 'null' ? null : posts[0] || null)
        break
      }
      case 'condenser_api.get_content': {
        const permlink = Array.isArray(body.params) ? body.params[1] : ''
        result = posts.find(post => post.permlink === permlink) ||
          (postFallback === 'null' ? null : posts[0] || null)
        break
      }
      case 'condenser_api.get_dynamic_global_properties':
        result = GLOBAL_PROPS
        break
      case 'condenser_api.get_account_history':
        result = history
        break
      case 'condenser_api.find_recurrent_transfers':
        result = recurrent
        break
      default:
        result = null
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, result })
    })
  })
}

async function axeAtBothWidths (page, label) {
  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    const violations = await runAxe(page)
    expect(violations, label + ' at ' + viewport.width + 'px').toEqual([])
  }
}

test('/blogs landing is accessible', async ({ page }) => {
  await page.goto('/blogs', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blogs-title')).toBeVisible()
  await expect(page.locator('.blogs-theme')).toHaveCount(5)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A blog that is already yours.')
  await expect(page.getByRole('heading', { name: '5 reading themes' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'See a live blog' }))
    .toHaveAttribute('href', 'https://banksia-demo.banksia.io')
  await page.locator('.blogs-preview__input input').fill('settings')
  await expect(page.locator('.blogs-preview__hint--error')).toContainText('reserved')
  await page.locator('.blogs-preview__input input').fill('alice')
  await expect(page.locator('.blogs-preview__hint--ok')).toContainText('alice.banksia.io')
  await axeAtBothWidths(page, '/blogs')
})

test('/claim wizard previews an account and its theme', async ({ page }) => {
  await mockHive(page)
  await page.goto('/claim?account=alice', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Claim your blog in 60 seconds.')
  await expect(page.locator('.claim-account')).toContainText('@alice')
  await expect(page.getByRole('button', { name: 'Update my blog' })).toBeVisible()
  await page.getByRole('button', { name: 'Update my blog' }).click()
  await expect(page.getByRole('heading', { name: 'Make it yours' })).toBeVisible()
  await expect(page.locator('.claim-theme')).toHaveCount(6)
  await expect(page.getByRole('button', { name: /My profile skin/ })).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Update your blog' })).toBeVisible()
})

test('/showcase lists example blogs and a claim path', async ({ page }) => {
  await page.goto('/showcase', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Real blogs.')
  await expect(page.locator('.showcase-card')).toHaveCount(3)
  await expect(page.getByRole('link', { name: 'Claim your blog' }).first())
    .toHaveAttribute('href', '/claim')
})

test('/import turns a markdown export into a local draft', async ({ page }) => {
  await page.goto('/import', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Move in without starting over.')
  await page.locator('.import-file--posts input[type="file"]').setInputFiles({
    name: 'hello.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Hello\n\nA body from an old blog.')
  })
  await expect(page.locator('.import-result')).toContainText('1 new drafts')
  await expect(page.locator('.import-result')).toContainText('Hello')
  await expect(page.getByRole('link', { name: 'Open composer' })).toHaveAttribute('href', '/compose')
})

test('/subscribe without a blog explains how to find one', async ({ page }) => {
  await page.goto('/subscribe', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose a blog to support')
  await expect(page.getByRole('link', { name: 'Find a blog' })).toHaveAttribute('href', '/blogs')
  await expect(page.getByRole('link', { name: 'Manage my memberships' })).toHaveAttribute('href', '/subscriptions')
  await axeAtBothWidths(page, '/subscribe')
})

test('blog settings are discoverable from the account menu', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await page.goto('/blogs', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: /Account menu/ }).click()
  const link = page.getByRole('link', { name: 'Blog settings', exact: true })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', '/customise/blog?account=ausbitbank')
})

test('/settings/blog decodes a compressed stylesheet for editing', async ({ page }) => {
  const account = accountWithBlog({
    css: encodedCss('.blog-shell .demo { color: rgb(7, 8, 9); }')
  })
  await mockHive(page, { account })
  await page.goto('/customise/blog?account=alice', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Your blog on banksia.io' })).toBeVisible()
  await expect(page.locator('.blog-settings__css textarea')).toHaveValue('.blog-shell .demo { color: rgb(7, 8, 9); }')
  await axeAtBothWidths(page, 'compressed CSS editor')
})

test('blog settings compress custom CSS before queueing', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page)
  await page.goto('/customise/blog?account=alice', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Your blog on banksia.io' })).toBeVisible()
  const css = '.blog-shell { color: rgb(9, 9, 9); }\n'.repeat(20)
  await page.locator('.blog-settings__css textarea').fill(css)
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('.blog-settings__banner--ok')).toBeVisible()
  const queue = await readQueue(page)
  expect(queue?.items?.length).toBe(1)
  const operation = queue.items[0][2]
  expect(operation[0]).toBe('account_update2')
  const metadata = JSON.parse(operation[1].posting_json_metadata)
  const stored = metadata['banksia.io'].blog.css
  expect(stored.startsWith('gz:')).toBe(true)
  expect(stored.length).toBeLessThan(css.length)
})

test('blog settings warns when custom CSS fails contrast', async ({ page }) => {
  const account = accountWithBlog({
    css: encodedCss('.blog-post__action--primary{color:#ffffff;background:#ff2d4f}')
  })
  await mockHive(page, { account })
  await page.goto('/customise/blog?account=alice', { waitUntil: 'domcontentloaded' })
  const warning = page.locator('.blog-settings__banner--warn')
  await expect(warning).toBeVisible()
  await expect(warning).toContainText('below WCAG AA')
  await expect(warning).toContainText('.blog-post__action--primary')
  await expect(warning).toContainText('3.66:1')
  await axeAtBothWidths(page, 'custom CSS contrast warning')
})

test('claiming stays a preview until the queued action is approved', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page, { account: UNCLAIMED_ACCOUNT })
  await page.goto('/customise/blog?account=alice', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-settings__badge')).toHaveText('Preview')
  await page.getByRole('button', { name: 'Claim this blog' }).click()
  await expect(page.locator('.blog-settings__banner--ok')).toBeVisible()
  await expect(page.locator('.blog-settings__savebar')).toContainText('Waiting for approval')
  await expect(page.locator('.blog-settings__badge')).toHaveText('Preview')
  const queue = await readQueue(page)
  expect(queue?.items?.length).toBe(1)
})

test('blog settings accepts an @-prefixed account lookup', async ({ page }) => {
  await mockHive(page)
  await page.goto('/customise/blog', { waitUntil: 'domcontentloaded' })
  await page.locator('.blog-settings__row input').fill('@alice')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page).toHaveURL(/account=alice/)
  await expect(page.getByRole('heading', { name: 'Your blog on banksia.io' })).toBeVisible()
  await expect(page.locator('.blog-settings__badge')).toHaveText('Claimed')
})

test('blog settings accepts pasted post links for pinned posts', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page)
  await page.goto('/customise/blog?account=alice', { waitUntil: 'domcontentloaded' })
  const pinned = page.locator('.q-field', { hasText: 'Pinned post links' }).locator('input')
  await pinned.fill('https://banksia.io/@alice/a-post, https://peakd.com/hive-123/@alice/another-post')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('.blog-settings__banner--ok')).toBeVisible()
  const queue = await readQueue(page)
  const metadata = JSON.parse(queue.items[0][2][1].posting_json_metadata)
  expect(metadata['banksia.io'].blog.pinned).toEqual(['a-post', 'another-post'])
})

test('blog settings shows when there are unsaved changes', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page)
  await page.goto('/customise/blog?account=alice', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-settings__savebar')).toContainText('Changes are saved when you press Save.')
  await page.locator('.blog-settings__field textarea').first().fill('A new description that has not been saved.')
  await expect(page.locator('.blog-settings__savebar')).toContainText('Unsaved changes')
})

test('blog settings queue hidden posts and tags', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page)
  await page.goto('/customise/blog?account=alice', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Your blog on banksia.io' })).toBeVisible()
  await page.getByLabel('Hide specific posts').fill('another-post\nbob/guest-post')
  await page.getByLabel('Hide posts with tags').fill('Garden, #spam')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('.blog-settings__banner--ok')).toBeVisible()
  const queue = await readQueue(page)
  const operation = queue.items[0][2]
  const metadata = JSON.parse(operation[1].posting_json_metadata)
  const blog = metadata['banksia.io'].blog
  expect(blog.hiddenPosts).toEqual(['another-post', 'bob/guest-post'])
  expect(blog.hiddenTags).toEqual(['garden', 'spam'])
})

test('/settings/blog social card layout is accessible', async ({ page }) => {
  await mockHive(page)
  await page.goto('/customise/blog?account=alice', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Your blog on banksia.io' })).toBeVisible()
  await expect(page.locator('.blog-settings__og')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Generate social card' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Page sections' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Custom CSS' })).toBeVisible()
  await expect(page.getByRole('radiogroup', { name: 'Blog theme' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in to edit' })).toBeVisible()
  await axeAtBothWidths(page, '/customise/blog')
})

test('an unclaimed blog preview points the owner to the claim page', async ({ page }) => {
  await mockHive(page, { account: UNCLAIMED_ACCOUNT })
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-claim__title')).toHaveText('This blog is a preview')
  await expect(page.locator('.blog-claim').getByRole('link', { name: 'Is this your account?' }))
    .toHaveAttribute('href', 'https://banksia.io/claim?account=alice')
  await expect(page.locator('.blog-claim__text')).toContainText('If this is your account, you can claim the address for free.')
})

test('a signed-in owner sees the claim action on their preview blog', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page, { account: UNCLAIMED_ACCOUNT })
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-claim').getByRole('link', { name: 'Claim this blog' })).toBeVisible()
  await expect(page.locator('.blog-claim__text')).toContainText('Claiming is free and lets you choose a theme, title and pinned posts.')
})

test('blog host renders a clean, accessible reading page', async ({ page }) => {
  await mockHive(page)
  // The Playwright config serves the built SPA on 4173; *.localhost resolves to
  // loopback in Chromium, and the router selects the blog route table from the
  // hostname exactly as it does in production.
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-hero__title')).toHaveText('Alice writes')
  await expect(page.locator('.blog-shell')).toHaveAttribute('data-blog-page', 'home')
  await expect(page.locator('.blog-shell')).toHaveAttribute('data-blog-layout', 'grid')
  await expect(page.locator('.blog-card')).toHaveCount(2)
  await expect(page.locator('.blog-claim')).toHaveCount(0)
  await expect(page.locator('.site-footer')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alice writes')
  await axeAtBothWidths(page, 'blog host')
})

test('blog host honours layout, width, nav and reader mode', async ({ page }) => {
  const account = accountWithBlog({
    mode: 'dark',
    layout: 'magazine',
    width: 'narrow',
    typography: 'serif',
    hero: 'minimal',
    showTags: false,
    showReadingTime: false,
    nav: [{ label: 'Start here', href: '/about' }]
  })
  await mockHive(page, { account })
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-hero__title')).toHaveText('Alice writes')
  await expect(page.locator('.blog-shell--narrow')).toHaveCount(1)
  await expect(page.locator('.blog-shell--dark')).toHaveCount(1)
  await expect(page.locator('.blog-hero__cover')).toHaveCount(0)
  await expect(page.locator('.blog-card--feature')).toHaveCount(1)
  await expect(page.locator('.blog-card__tags')).toHaveCount(0)
  await expect(page.getByText(/min read/)).toHaveCount(0)
  await expect(page.locator('.blog-nav').getByText('Start here')).toBeVisible()

  // A reader override changes the variant without changing the author's theme.
  await page.locator('.blog-mode__select').selectOption('light')
  await expect(page.locator('.blog-shell--light')).toHaveCount(1)
  await axeAtBothWidths(page, 'customised blog host')
})

test('blog host renders a Buttondown signup when configured', async ({ page }) => {
  const account = accountWithBlog({
    newsletter: {
      enabled: true,
      provider: 'buttondown',
      username: 'alice',
      heading: 'Get new posts by email',
      note: 'No spam. Unsubscribe anytime.',
      buttonLabel: 'Subscribe'
    }
  })
  await mockHive(page, { account })
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-newsletter')).toBeVisible()
  await expect(page.locator('.blog-newsletter form')).toHaveAttribute(
    'action',
    'https://buttondown.com/api/emails/embed-subscribe/alice'
  )
  await expect(page.locator('.blog-newsletter__input')).toHaveAttribute('name', 'email')
  await expect(page.locator('.blog-newsletter__button')).toHaveText('Subscribe')
})

test('blog host lists membership levels', async ({ page }) => {
  const account = accountWithBlog({
    vault: {
      v: 1,
      enabled: true,
      product: 'alice/membership',
      container: 'banksia-vault',
      bulletin: { author: '', permlink: '' },
      price: '5.000 HBD',
      period: 'month',
      recurrence: 730,
      executions: 12,
      tier: 'member',
      archive: 'all',
      watermark: true,
      productTitle: 'The Orchid Letter',
      productDescription: 'Weekly orchid field notes and the full archive.',
      benefits: ['Weekly orchid notes', 'Full archive'],
      plans: [
        {
          id: 'member',
          enabled: true,
          product: 'alice/membership',
          container: 'banksia-vault',
          title: 'Supporter',
          description: 'Every post and the archive.',
          price: '5.000 HBD',
          recurrence: 730,
          executions: 12,
          benefits: ['Weekly orchid notes'],
          archive: 'all'
        },
        {
          id: 'patron',
          enabled: true,
          product: 'alice/membership-patron',
          container: 'banksia-vault',
          title: 'Patron',
          description: 'Support the work and get a monthly note.',
          price: '15.000 HBD',
          recurrence: 730,
          executions: 12,
          benefits: ['Everything in Supporter', 'Monthly patron note'],
          archive: 'all'
        }
      ]
    }
  })
  await mockHive(page, { account })
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-membership__plans')).toBeVisible()
  await expect(page.locator('.blog-membership__plan')).toHaveCount(2)
  await expect(page.locator('.blog-membership__plan').first()).toContainText('Supporter')
  await expect(page.locator('.blog-membership__plan').first()).toContainText('5.000 HBD')
  await expect(page.locator('.blog-membership__plan').nth(1)).toContainText('Patron')
  await expect(page.locator('.blog-membership__plan').nth(1))
    .toHaveAttribute('href', /subscribe\?blog=alice&product=alice%2Fmembership-patron/)
})

test('blog host hides configured posts and tags', async ({ page }) => {
  const posts = [
    {
      ...POSTS[0],
      json_metadata: JSON.stringify({ image: ['https://images.hive.blog/garden.png'], tags: ['garden'] })
    },
    POSTS[1],
    {
      ...POSTS[0],
      permlink: 'third-post',
      title: 'Third post',
      created: '2026-11-18T10:00:00',
      category: 'dev',
      json_metadata: '{}'
    }
  ]
  const account = accountWithBlog({
    hiddenPosts: ['another-post'],
    hiddenTags: ['garden']
  })
  await mockHive(page, { account, posts })
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-card')).toHaveCount(1)
  await expect(page.locator('.blog-card__title')).toContainText('Third post')

  await page.goto('http://alice.localhost:4173/another-post', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Post not found' })).toBeVisible()
})

test('blog host renders owner sections, custom CSS and branding', async ({ page }) => {
  const account = accountWithBlog({
    blocks: [
      { type: 'text', visible: true, title: 'Welcome', body: 'Hello **world**.' },
      { type: 'archive', visible: true, layout: 'list' }
    ],
    css: '.blog-shell .blog-custom-section__text { color: rgb(1, 2, 3); }',
    logo: 'https://images.hive.blog/brand-logo.png',
    favicon: 'https://images.hive.blog/brand-favicon.png'
  })
  await mockHive(page, { account })
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-hero')).toHaveCount(0)
  await expect(page.locator('.blog-custom-section__text')).toContainText('Hello world.')
  await expect(page.locator('.blog-grid--list')).toHaveCount(1)
  await expect(page.locator('.blog-brand__avatar')).toHaveAttribute('src', /brand-logo\.png/)
  await expect.poll(async () => {
    return page.locator('.blog-custom-section__text').evaluate(el => getComputedStyle(el).color)
  }).toBe('rgb(1, 2, 3)')
  await expect.poll(async () => {
    return page.locator('link[rel~="icon"]').first().getAttribute('href')
  }).toContain('brand-favicon.png')
  await axeAtBothWidths(page, 'owner-customised blog host')
})

test('blog host decodes a compressed custom stylesheet', async ({ page }) => {
  const account = accountWithBlog({
    blocks: [{ type: 'text', visible: true, title: 'Welcome', body: 'Hello **world**.' }],
    css: encodedCss('.blog-shell .blog-custom-section__text { color: rgb(4, 5, 6); }')
  })
  await mockHive(page, { account })
  await page.goto('http://alice.localhost:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-custom-section__text')).toContainText('Hello world.')
  await expect.poll(async () => {
    return page.locator('.blog-custom-section__text').evaluate(el => getComputedStyle(el).color)
  }).toBe('rgb(4, 5, 6)')
  await axeAtBothWidths(page, 'compressed custom CSS')
})

test('blog host exposes page hooks for custom CSS', async ({ page }) => {
  await mockHive(page)
  await page.goto('http://alice.localhost:4173/a-post', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-post__title')).toHaveText('A post')
  await expect(page.locator('.blog-shell')).toHaveAttribute('data-blog-page', 'post')
  await expect(page.locator('.blog-shell')).toHaveAttribute('data-blog-layout', 'grid')
  await page.locator('.blog-post__actions').getByRole('button', { name: 'Share' }).click()
  await expect(page.locator('.blog-post__share-status')).toContainText(/Link copied|https?:\/\//)
})

test('blog host renders Hive Open Polls on a poll post', async ({ page }) => {
  const pollPost = {
    author: 'alice',
    permlink: 'poll-post',
    title: 'Which release should ship first?',
    body: 'A short introduction before the poll.',
    created: '2026-11-21T10:00:00',
    depth: 0,
    json_metadata: JSON.stringify({
      app: 'banksia.io',
      format: 'markdown',
      tags: ['hive-167922'],
      content_type: 'poll',
      version: 1.1,
      question: 'Which release should ship first?',
      choices: ['Polls', 'Short form'],
      preferred_interpretation: 'number_of_votes',
      end_time: 4102444800,
      max_choices_voted: 1,
      allow_vote_changes: true,
      filters: { account_age: 0 },
      ui_hide_res_until_voted: true
    }),
    stats: { total_votes: 2 }
  }
  await mockHive(page, { posts: [pollPost] })
  await page.route('https://polls.hivehub.dev/**', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{
        author: 'alice',
        permlink: 'poll-post',
        question: 'Which release should ship first?',
        preferred_interpretation: 'number_of_votes',
        token: null,
        status: 'Active',
        poll_trx_id: '7a27069a3e97b98bc0b2f4fd52cfd58aa0981b',
        poll_stats: { total_voting_accounts_num: 2 },
        poll_choices: [
          { choice_num: 1, choice_text: 'Polls', votes: { total_votes: 1 } },
          { choice_num: 2, choice_text: 'Short form', votes: { total_votes: 1 } }
        ],
        poll_voters: []
      }])
    })
  })

  await page.goto('http://alice.localhost:4173/poll-post', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.blog-post__title')).toHaveText('Which release should ship first?')
  const poll = page.locator('#post-poll')
  await expect(poll).toBeVisible({ timeout: 30000 })
  await expect(poll.locator('.poll-card__question')).toHaveText('Which release should ship first?')
  await expect(poll.locator('.poll-choice')).toHaveCount(2)
  await expect(poll).toContainText('Results are hidden until you vote.')
  await axeAtBothWidths(page, 'blog poll post')
})

test('a missing post replaces the previous canonical card with noindex metadata', async ({ page }) => {
  await mockHive(page, { postFallback: 'null' })
  await page.goto('http://alice.localhost:4173/a-post', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1, name: 'A post' })).toBeVisible()
  await expect.poll(() => page.title()).toContain('A post')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/a-post$/)
  await expect(page.locator('#page-json-ld')).toHaveCount(1)

  await page.evaluate(() => {
    history.pushState({}, '', '/missing-post')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })

  await expect(page.getByRole('heading', { level: 1, name: 'Post not found' })).toBeVisible()
  await expect.poll(() => page.title()).toContain('Post not found')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0)
  await expect(page.locator('#page-json-ld')).toHaveCount(0)
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', /\/missing-post$/)
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
  await axeAtBothWidths(page, 'missing blog post')
})

test('portfolio renders curated images and a full-screen viewer', async ({ page }) => {
  const account = accountWithBlog({
    portfolio: {
      enabled: true,
      title: 'Selected work',
      description: 'A small gallery from the blog.',
      layout: 'grid',
      items: ['a-post', 'another-post']
    }
  })
  await mockHive(page, { account })
  await page.goto('http://alice.localhost:4173/portfolio', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.portfolio-title')).toHaveText('Selected work')
  await expect(page.locator('.portfolio-item')).toHaveCount(2)
  await page.locator('.portfolio-item__image').first().click()
  await expect(page.locator('.portfolio-lightbox')).toBeVisible()
  await page.getByRole('button', { name: 'Close image viewer' }).click()
  await expect(page.locator('.portfolio-lightbox')).not.toBeVisible()
  await axeAtBothWidths(page, 'portfolio')
})

test('portfolio skips hidden posts', async ({ page }) => {
  const account = accountWithBlog({
    hiddenPosts: ['another-post'],
    portfolio: {
      enabled: true,
      title: 'Selected work',
      description: 'A small gallery from the blog.',
      layout: 'grid',
      items: ['a-post', 'another-post']
    }
  })
  await mockHive(page, { account })
  await page.goto('http://alice.localhost:4173/portfolio', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.portfolio-item')).toHaveCount(1)
  await expect(page.locator('.portfolio-item__copy h2')).toContainText('A post')
})

test('shop lists Hive Open Market products', async ({ page }) => {
  const account = accountWithBlog({
    shop: { enabled: true, title: 'Shop', description: 'Buy directly from Alice.' }
  })
  await mockHive(page, { account, posts: PRODUCTS })
  await page.goto('http://alice.localhost:4173/shop', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.shop-title')).toHaveText('Shop')
  await expect(page.locator('.shop-item')).toHaveCount(2)
  await expect(page.locator('.shop-item__price').first()).toContainText('25.000 HBD')
  await expect(page.locator('.shop-item__seller').first()).toContainText('@alice')
  await expect(page.getByRole('link', { name: 'Buy on Banksia' }).first())
    .toHaveAttribute('href', /\/pay\?product=alice%2Fmanaged-hosting/)
  await axeAtBothWidths(page, 'shop')
})

test('shop search and tag filters narrow the catalogue', async ({ page }) => {
  const account = accountWithBlog({
    shop: { enabled: true, title: 'Shop', description: 'Buy directly from Alice.' }
  })
  await mockHive(page, { account, posts: PRODUCTS })
  await page.goto('http://alice.localhost:4173/shop', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.shop-item')).toHaveCount(2)

  await page.locator('#shop-search').fill('consulting')
  await expect(page.locator('.shop-item')).toHaveCount(1)
  await expect(page.locator('.shop-item__title')).toContainText('Consulting call')

  await page.locator('#shop-search').fill('')
  await page.getByRole('button', { name: /#hosting/ }).click()
  await expect(page.locator('.shop-item')).toHaveCount(1)
  await expect(page.locator('.shop-item__title')).toContainText('Managed Hive hosting')
  await axeAtBothWidths(page, 'shop filters')
})

test('product detail renders price, gallery and Product JSON-LD', async ({ page }) => {
  const account = accountWithBlog({
    shop: { enabled: true, title: 'Shop', description: 'Buy directly from Alice.' }
  })
  await mockHive(page, { account, posts: PRODUCTS })
  await page.goto('http://alice.localhost:4173/shop/managed-hosting', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.product-title')).toHaveText('Managed Hive hosting')
  await expect(page.locator('.product-price')).toHaveText('25.000 HBD')
  await expect(page.locator('.product-seller')).toContainText('@alice')
  await expect(page.locator('.product-seller-card')).toContainText('On Hive')
  await expect(page.locator('.product-seller-card')).toContainText('25.8')
  await expect(page.locator('.product-seller-card')).toContainText('42')
  await expect(page.locator('.product-edited')).toContainText('Seller edited this product')
  await expect(page.locator('.product-body')).toContainText('Managed hosting for a Hive project.')
  await expect(page.getByRole('link', { name: 'Buy on Banksia' }))
    .toHaveAttribute('href', /\/pay\?product=alice%2Fmanaged-hosting/)
  await expect(page.getByRole('button', { name: 'Add to cart' })).toBeVisible()

  const jsonLd = await page.locator('#page-json-ld').textContent()
  expect(JSON.parse(jsonLd)).toMatchObject({
    '@type': 'Product',
    name: 'Managed Hive hosting',
    offers: {
      '@type': 'Offer',
      price: '25.000',
      priceCurrency: 'HBD',
      availability: 'https://schema.org/InStock'
    }
  })
  await axeAtBothWidths(page, 'product detail')
})

test('shop routes Vault membership products to Subscribe', async ({ page }) => {
  const account = accountWithBlog({
    shop: { enabled: true, title: 'Shop', description: 'Buy directly from Alice.' }
  })
  await mockHive(page, { account, posts: [MEMBERSHIP_PRODUCT] })
  await page.goto('http://alice.localhost:4173/shop', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.shop-item')).toHaveCount(1)
  await expect(page.locator('.shop-item__membership')).toHaveText('Membership')
  await expect(page.getByRole('link', { name: 'Subscribe (membership)' }))
    .toHaveAttribute('href', 'https://banksia.io/subscribe?blog=alice&product=alice%2Fmembership')
  await axeAtBothWidths(page, 'shop membership')
})

test('membership detail explains account access and skips the cart', async ({ page }) => {
  const account = accountWithBlog({
    shop: { enabled: true, title: 'Shop', description: 'Buy directly from Alice.' }
  })
  await mockHive(page, { account, posts: [MEMBERSHIP_PRODUCT] })
  await page.goto('http://alice.localhost:4173/shop/membership', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.product-title')).toHaveText('The Orchid Letter')
  await expect(page.locator('.product-membership')).toContainText('Hive account')
  await expect(page.locator('.product-membership')).toContainText('Weekly orchid notes')
  await expect(page.getByRole('link', { name: 'Become a member' }))
    .toHaveAttribute('href', 'https://banksia.io/subscribe?blog=alice&product=alice%2Fmembership')
  await page.getByRole('button', { name: 'Share The Orchid Letter' }).click()
  await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add to cart' })).toHaveCount(0)
  await axeAtBothWidths(page, 'membership detail')
})

test('legacy pay and cart checkout refuse a Vault membership', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await mockHive(page, { posts: [MEMBERSHIP_PRODUCT] })

  await page.goto('/pay?product=alice/membership&quantity=1', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pay-title')).toHaveText('The Orchid Letter')
  await expect(page.getByText('Subscribe on the membership page so your reader key', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Queue subscription' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Open membership page' }))
    .toHaveAttribute('href', '/subscribe?blog=alice&product=alice%2Fmembership')

  await page.goto('/checkout?items=alice%2Fmembership:1', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.checkout-errors')).toContainText('Banksia Vault membership')
  await expect(page.locator('.checkout-line')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Queue/ })).toBeDisabled()
  await axeAtBothWidths(page, 'membership checkout guard')
})

test('cart imports a product link and groups it by seller', async ({ page }) => {
  await mockHive(page, { posts: PRODUCTS })
  await page.goto('/cart?items=alice%2Fmanaged-hosting:2', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.cart-title')).toHaveText('Cart')
  await expect(page.locator('.cart-line__title')).toContainText('Managed Hive hosting')
  await expect(page.locator('.cart-line__subtotal')).toContainText('50.000 HBD')
  await expect(page.locator('.cart-seller')).toContainText('@alice')
  await axeAtBothWidths(page, 'cart')
})

test('cart removes every unavailable line in one action', async ({ page }) => {
  await mockHive(page, { posts: PRODUCTS, postFallback: 'null' })
  await page.goto('/cart?items=alice%2Fdeleted:1,alice%2Falso-gone:1', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText('Remove the unavailable items or retry', { exact: false })).toBeVisible()

  await page.getByRole('button', { name: 'Remove unavailable items' }).click()
  await expect(page.locator('.cart-state')).toContainText('Your cart is empty')
  await expect(page.getByRole('link', { name: 'Your orders', exact: true })).toHaveAttribute('href', '/orders')
  await axeAtBothWidths(page, 'cart empty')
})

test('checkout empty state offers recovery actions', async ({ page }) => {
  await mockHive(page, { posts: PRODUCTS })
  await page.goto('/checkout', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.checkout-state')).toContainText('Nothing to check out')
  await expect(page.getByRole('link', { name: 'Back to cart' })).toHaveAttribute('href', '/cart')
  await expect(page.getByRole('link', { name: 'Your orders' })).toHaveAttribute('href', '/orders')
  await axeAtBothWidths(page, 'checkout empty')
})

test('checkout without an items query uses the local cart', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await mockHive(page, { posts: PRODUCTS })
  await page.addInitScript(items => {
    localStorage.setItem('banksia:shop-cart', JSON.stringify({ items }))
  }, [{ author: 'alice', permlink: 'managed-hosting', quantity: 2 }])

  await page.goto('/checkout', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.checkout-line__title')).toHaveText('Managed Hive hosting')
  await expect(page.locator('.checkout-line__amount')).toHaveText('50.000 HBD')
  await expect(page.getByRole('button', { name: 'Queue 1 payment' })).toBeEnabled()
})

test('checkout removes an unavailable line from the local cart', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await mockHive(page, { posts: PRODUCTS })
  await page.addInitScript(items => {
    localStorage.setItem('banksia:shop-cart', JSON.stringify({ items }))
  }, [
    { author: 'alice', permlink: 'managed-hosting', quantity: 1 },
    { author: 'alice', permlink: 'deleted-product', quantity: 1 }
  ])

  await page.goto('/checkout', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.checkout-line')).toHaveCount(1)
  await expect(page.locator('.checkout-errors')).toContainText('could not be loaded from Hive')
  await page.getByRole('button', { name: 'Remove 1 unavailable item' }).click()

  await expect(page.locator('.checkout-errors')).toHaveCount(0)
  await expect(page.locator('.checkout-line')).toHaveCount(1)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('banksia:shop-cart')))
  expect(stored.items).toEqual([{ author: 'alice', permlink: 'managed-hosting', quantity: 1 }])
})

test('checkout re-fetches products and queues one transfer per line', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await mockHive(page, { posts: PRODUCTS })
  await page.goto('/checkout?items=alice%2Fmanaged-hosting:2', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.checkout-line__title')).toHaveText('Managed Hive hosting')
  await expect(page.locator('.checkout-line')).toHaveCount(1)
  const preview = JSON.parse(await page.locator('.checkout-op').textContent())
  expect(preview[0]).toBe('transfer')
  expect(preview[1].amount).toBe('50.000 HBD')
  expect(preview[1].memo).toBe('{"product":"alice/managed-hosting","quantity":2}')
  await axeAtBothWidths(page, 'checkout')
  await page.getByRole('button', { name: 'Queue 1 payment' }).click()
  await expect(page.locator('.checkout-banner--ok')).toBeVisible()
  const queue = await readQueue(page)
  expect(queue.items[0]).toEqual([
    'ausbitbank',
    'active',
    ['transfer', {
      to: 'alice',
      from: 'ausbitbank',
      amount: '50.000 HBD',
      memo: '{"product":"alice/managed-hosting","quantity":2}'
    }]
  ])
})

test('orders lists purchases and queues a subscription cancellation', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  const history = [
    [1, {
      trx_id: 'buy-trx',
      timestamp: '2026-11-26T10:00:00',
      op: ['transfer', {
        from: 'ausbitbank',
        to: 'alice',
        amount: '25.000 HBD',
        memo: '{"product":"alice/managed-hosting","quantity":1}'
      }]
    }],
    [2, {
      trx_id: 'sale-trx',
      timestamp: '2026-11-25T10:00:00',
      op: ['transfer', {
        from: 'bob',
        to: 'ausbitbank',
        amount: '5.000 HBD',
        memo: '{"product":"ausbitbank/consulting","quantity":1}'
      }]
    }]
  ]
  const recurrent = [{
    id: 501,
    trigger_date: '2026-12-27T10:00:00',
    from: 'ausbitbank',
    to: 'alice',
    amount: '50.000 HBD',
    memo: '{"product":"alice/consulting","quantity":1}',
    recurrence: 730,
    remaining_executions: 11,
    pair_id: 0
  }]
  await mockHive(page, { history, recurrent, posts: PRODUCTS })
  await page.goto('/orders', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('.orders-title')).toHaveText('Orders')
  await expect(page.locator('.orders-note')).toContainText('3,000 history rows')
  await expect(page.locator('.orders-item')).toHaveCount(1)
  await expect(page.locator('.orders-item__title')).toContainText('Managed Hive hosting')
  await expect(page.locator('.orders-tab__count').first()).toHaveText('1')
  await expect(page.getByRole('link', { name: 'View transaction' }))
    .toHaveAttribute('href', '/tx/buy-trx')

  await page.getByRole('tab', { name: /Sales/ }).click()
  await expect(page.locator('.orders-item__title')).toContainText('Consulting call')

  await page.getByRole('tab', { name: /Subscriptions/ }).click()
  await expect(page.locator('.orders-item__title')).toContainText('Consulting call')
  await expect(page.getByRole('button', { name: /Queue cancellation/ })).toBeVisible()
  await axeAtBothWidths(page, 'orders')

  await page.getByRole('button', { name: /Queue cancellation/ }).click()
  await expect(page.locator('.orders-banner--ok')).toBeVisible()
  const queue = await readQueue(page)
  expect(queue.items[0]).toEqual([
    'ausbitbank',
    'active',
    ['recurrent_transfer', {
      to: 'alice',
      from: 'ausbitbank',
      amount: '0.000 HBD',
      memo: '{"product":"alice/consulting","quantity":1}',
      recurrence: 730,
      executions: 2,
      extensions: []
    }]
  ])
})

test('pay page reviews a product and queues a direct transfer', async ({ page }) => {
  await loginAs(page, 'ausbitbank')
  await mockHive(page, { posts: PRODUCTS })
  await page.goto('/pay?product=alice/managed-hosting&quantity=1', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.pay-title')).toHaveText('Managed Hive hosting')
  await expect(page.locator('.pay-price')).toContainText('25.000 HBD')
  await axeAtBothWidths(page, 'pay')
  await page.getByRole('button', { name: 'Queue payment' }).click()
  await expect(page.locator('.pay-banner--ok')).toBeVisible()
  const queue = await readQueue(page)
  expect(queue.items[0]).toEqual([
    'ausbitbank',
    'active',
    ['transfer', {
      to: 'alice',
      from: 'ausbitbank',
      amount: '25.000 HBD',
      memo: '{"product":"alice/managed-hosting","quantity":1}'
    }]
  ])
})

test('seller dashboard lists products and edit links', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page, { account: ACCOUNT, posts: PRODUCTS })
  await page.goto('/seller', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.seller-title')).toHaveText('Seller dashboard')
  await expect(page.locator('.seller-product')).toHaveCount(2)
  await expect(page.locator('.seller-product').first()).toContainText('Managed Hive hosting')
  await expect(page.getByRole('link', { name: 'Edit' }).first())
    .toHaveAttribute('href', '/compose?edit=alice/managed-hosting')
  await axeAtBothWidths(page, 'seller dashboard')
})

test('review page explains a missing purchase', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page, { account: ACCOUNT, posts: PRODUCTS, history: [] })
  await page.goto('/review?product=alice%2Fmanaged-hosting', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.review-title')).toHaveText('Write a review')
  await expect(page.locator('.review-products, .review-card').first()).toContainText('Managed Hive hosting')
  await expect(page.getByText('No matching purchase found', { exact: false })).toBeVisible()
  await axeAtBothWidths(page, 'shop review')
})
