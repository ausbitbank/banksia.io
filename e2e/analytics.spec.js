import { test, expect } from './fixtures.js'
import { loginAs, runAxe, waitForApp } from './helpers.js'

test.use({ serviceWorkers: 'block' })

const SUMMARY = {
  account: 'alice',
  days: 7,
  from: '2026-11-26',
  to: '2026-12-02',
  views: 42,
  uniques: 17,
  sessions: 12,
  consent: 'explicit',
  posts: [
    { post: 'alice/hello', views: 20 },
    { post: 'alice/second', views: 10 }
  ],
  products: [
    { product: 'alice/ebook', views: 6 }
  ],
  pages: [
    { content_type: 'profile', path: '/@alice', views: 4 }
  ],
  countries: [
    { country: 'AU', views: 10 },
    { country: 'US', views: 4 }
  ],
  devices: [
    { device: 'desktop', views: 12 },
    { device: 'mobile', views: 5 }
  ],
  referrers: [
    { host: 'direct', views: 30 },
    { host: 'twitter.com', views: 12 }
  ],
  series: [
    { day: '2026-11-26', views: 3, uniques: 2 },
    { day: '2026-11-27', views: 8, uniques: 5 },
    { day: '2026-11-28', views: 6, uniques: 4 },
    { day: '2026-11-29', views: 9, uniques: 6 },
    { day: '2026-11-30', views: 5, uniques: 3 },
    { day: '2026-12-01', views: 7, uniques: 4 },
    { day: '2026-12-02', views: 4, uniques: 3 }
  ],
  entitlement: { entitled: true, plan: 'analytics' }
}

async function mockHive (page) {
  await page.route(/^https:\/\/api\.hive\.blog(?:\/.*)?$/, async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    let body
    try {
      body = JSON.parse(request.postData() || '{}')
    } catch {
      return route.continue()
    }
    const result = body.method === 'condenser_api.get_accounts'
      ? [{
          name: 'alice',
          created: '2025-01-01T00:00:00',
          reputation: '1234567890',
          post_count: 4,
          json_metadata: '',
          posting_json_metadata: JSON.stringify({ profile: { name: 'Alice' } })
        }]
      : null
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ jsonrpc: '2.0', id: body.id || 1, result })
    })
  })
}

async function mockAnalytics (page, { entitled = true } = {}) {
  await page.route('**/api/analytics/config', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      ok: true,
      v: 1,
      plan: 'analytics',
      product: 'banksia-io/banksia-pro',
      maxDays: 90,
      retentionDays: 90,
      uniqueMode: 'daily-hll'
    })
  }))
  await page.route('**/api/analytics/status?*', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      ok: true,
      account: 'alice',
      entitled,
      source: 'entitlement',
      plan: 'analytics',
      status: entitled ? 'active' : 'missing',
      paidThrough: entitled ? '2027-01-01T00:00:00.000Z' : '',
      gate: 'open'
    })
  }))
  await page.route('**/api/analytics/summary?*', route => route.fulfill({
    status: entitled ? 200 : 402,
    contentType: 'application/json',
    body: JSON.stringify(entitled
      ? { ok: true, summary: SUMMARY }
      : { ok: false, code: 'plan_required', error: 'Banksia Pro analytics is required for this account.' })
  }))
}

test('an entitled creator sees views, posts and referrers', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page)
  await mockAnalytics(page)

  await page.goto('/analytics')
  await waitForApp(page)

  await expect(page.getByRole('heading', { name: 'Creator analytics' })).toBeVisible()
  await expect(page.getByText('Page views')).toBeVisible()
  // Exact: a non-exact match can also hit the footer's relative build time
  // ("loaded 42s ago") on a slow run.
  await expect(page.getByText('42', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'alice/hello' })).toHaveAttribute('href', '/@alice/hello')
  await expect(page.getByText('twitter.com')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Top products' })).toBeVisible()
  await expect(page.getByText('AU', { exact: true })).toBeVisible()

  const violations = await runAxe(page)
  expect(violations).toEqual([])
})

test('an account without the plan sees the upgrade card', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page)
  await mockAnalytics(page, { entitled: false })

  await page.goto('/analytics')
  await waitForApp(page)

  await expect(page.getByRole('heading', { name: 'Creator analytics' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Unlock analytics for @alice' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'View the plan' })).toHaveAttribute('href', '/@banksia-io/banksia-pro')
  await expect(page.getByText('Page views', { exact: true })).toHaveCount(0)

  const violations = await runAxe(page)
  expect(violations).toEqual([])
})
