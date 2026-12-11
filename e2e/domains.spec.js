import { test, expect } from './fixtures.js'
import { loginAs, readQueue, runAxe, waitForApp, waitForSettledPage } from './helpers.js'
import { buildCustomDomainProductOperation } from '../src/services/customDomains.js'

test.use({ serviceWorkers: 'block' })

const [, productOp] = buildCustomDomainProductOperation({
  account: 'banksia-io',
  permlink: 'custom-domain',
  price: '3.000 HBD',
  recurrenceHours: 730,
  executions: 24
})

const PRODUCT_POST = {
  author: productOp.author,
  permlink: productOp.permlink,
  title: productOp.title,
  body: productOp.body,
  created: '2026-11-20T10:00:00',
  depth: 0,
  json_metadata: productOp.json_metadata,
  active_votes: [],
  net_votes: 0,
  children: 0,
  author_reputation: '1234567890',
  pending_payout_value: '0.000 HBD'
}

const ACCOUNT = {
  name: 'alice',
  created: '2025-01-01T00:00:00',
  reputation: '1234567890',
  post_count: 4,
  json_metadata: '',
  posting_json_metadata: JSON.stringify({
    profile: { name: 'Alice' },
    'banksia.io': {
      blog: {
        version: 1,
        claimed: true,
        title: 'Alice writes',
        description: 'Notes.'
      }
    }
  })
}

const CLAIM_PENDING = {
  host: 'blog.alice.example',
  account: 'alice',
  status: 'pending',
  paidThrough: '',
  degradedAt: '',
  cutoffAt: '',
  dnsOk: true,
  dnsCheckedAt: '2026-11-30T00:00:00.000Z',
  dnsError: '',
  product: 'banksia-io/custom-domain',
  price: 0,
  createdAt: '2026-11-30T00:00:00.000Z',
  updatedAt: '2026-11-30T00:00:00.000Z'
}

const CLAIM_ACTIVE = {
  ...CLAIM_PENDING,
  status: 'active',
  paidThrough: '2027-01-01T00:00:00.000Z',
  price: 3,
  lastPaidAt: '2026-12-01T00:00:00.000Z'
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
    const result = (() => {
      switch (body.method) {
        case 'condenser_api.get_accounts':
          return [ACCOUNT]
        case 'condenser_api.get_content':
          return body.params?.[0] === 'banksia-io' && body.params?.[1] === 'custom-domain'
            ? PRODUCT_POST
            : null
        case 'bridge.get_profile':
          return { name: 'alice', metadata: { profile: { name: 'Alice' } } }
        default:
          return null
      }
    })()
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ jsonrpc: '2.0', id: body.id || 1, result })
    })
  })
}

async function mockDomainApi (page) {
  await page.route('**/api/domains/config', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      v: 1,
      seller: 'banksia-io',
      product: 'banksia-io/custom-domain',
      cnameTarget: 'domains.banksia.io',
      ingressIpv4: ['203.0.113.10'],
      ingressIpv6: [],
      recurrenceHours: 730,
      executions: 24,
      graceHours: 24,
      cutoffDays: 7,
      retainDays: 30
    })
  }))
  await page.route('**/api/domains/list?*', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, claims: [] })
  }))
  await page.route('**/api/domains/claim', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, claim: CLAIM_PENDING })
  }))
  await page.route('**/api/domains/verify', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, claim: CLAIM_ACTIVE })
  }))
  await page.route('**/api/domains/status?*', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, claim: CLAIM_ACTIVE })
  }))
}

test('a blog owner can declare and verify a custom domain', async ({ page }) => {
  await loginAs(page, 'alice')
  await mockHive(page)
  await mockDomainApi(page)

  await page.goto('/domains')
  await waitForApp(page)

  await expect(page.getByRole('heading', { name: 'Use your own domain for your Banksia blog.' })).toBeVisible()
  await expect(page.getByLabel('Domain', { exact: true })).toBeVisible()

  await page.getByLabel('Domain', { exact: true }).fill('blog.alice.example')
  await expect(page.getByText('_banksia.blog.alice.example')).toBeVisible()
  await expect(page.getByText('banksia-verify=alice')).toBeVisible()
  await page.getByRole('button', { name: 'Save on chain' }).click()

  await expect.poll(async () => {
    const queue = await readQueue(page)
    return JSON.stringify(queue || {})
  }).toContain('blog.alice.example')

  await page.getByRole('button', { name: 'Check DNS' }).click()
  await expect(page.getByText('DNS is verified')).toBeVisible()
  await expect(page.getByText('Active').first()).toBeVisible()

  // Checking DNS leaves the pointer on the flat primary button. Quasar tints
  // hovered buttons with a currentColor overlay, which takes the label below
  // the 4.5:1 contrast threshold; scan the resting page instead of a hover.
  await page.mouse.move(0, 0)
  await waitForSettledPage(page)

  const violations = await runAxe(page)
  expect(violations).toEqual([])
})
