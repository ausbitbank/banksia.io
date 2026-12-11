import { test, expect } from './fixtures.js'
import { loginAs, readQueue, runAxe, waitForSettledPage } from './helpers.js'
import { buildRelayProviderProductOperation } from '../src/services/vault/vaultRelayProvider.js'

test.use({ serviceWorkers: 'block' })

const GLOBAL_PROPS = {
  head_block_number: 1,
  head_block_id: '0000000000000000000000000000000000000000',
  time: '2026-11-29T00:00:00',
  current_witness: 'alice',
  total_vesting_fund_hive: '1.000 HIVE',
  total_vesting_shares: '1.000000 VESTS',
  hbd_interest_rate: 0
}

const [_kind, productOp] = buildRelayProviderProductOperation({
  account: 'relayco',
  permlink: 'managed-relay',
  relayAccount: 'relayco-node',
  price: '3.000 HBD',
  recurrenceHours: 730,
  title: 'Managed Vault relay'
})

const PROVIDER_POST = {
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

const PROVIDER_ACCOUNT = {
  name: 'relayco',
  created: '2025-01-01T00:00:00',
  reputation: '1234567890',
  post_count: 42,
  json_metadata: '',
  posting_json_metadata: JSON.stringify({ profile: { name: 'Relay Co' } })
}

const RELAY_NODE_ACCOUNT = {
  name: 'relayco-node',
  created: '2025-01-01T00:00:00',
  posting_json_metadata: JSON.stringify({
    'banksia.io': {
      vault_relay: {
        v: 1,
        service: 'banksia-vault-relay',
        relay_account: 'relayco-node',
        portal: 'https://relay.example',
        version: '0.2.0',
        started_at: new Date(Date.now() - 3600000).toISOString(),
        updated_at: new Date().toISOString(),
        uptime_seconds: 3600,
        tenants: 2,
        ok: true,
        capacity: { max_tenants: 20, hp: 400, max_rc: 640000000000 },
        relays: [
          { blog: 'alice', ok: true, certificate: true, period: '2026-12', pending: 0, last_block: 1 },
          { blog: 'bob', ok: true, certificate: true, period: '2026-12', pending: 0, last_block: 2 }
        ]
      }
    }
  })
}

const RELAY_PAYMENT_HISTORY = [
  [1, {
    op: ['transfer', {
      from: 'alice',
      to: 'relayco',
      amount: '5.000 HBD',
      memo: JSON.stringify({ product: 'relayco/managed-relay', quantity: 1 })
    }],
    timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    trx_id: 'b'.repeat(40)
  }]
]

async function mockHive (page, { noTag = false } = {}) {
  await page.route(/^https:\/\/api\.hive\.blog(?:\/.*)?$/, async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    let body
    try {
      body = JSON.parse(request.postData() || '{}')
    } catch {
      return route.continue()
    }
    if (noTag && body.method === 'bridge.get_ranked_posts') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: body.id || 1,
          error: { code: -32603, message: 'Assert Exception:Tag vault-relay does not exist' }
        })
      })
      return
    }
    const result = (() => {
      switch (body.method) {
        case 'bridge.get_ranked_posts':
          return [PROVIDER_POST]
        case 'bridge.get_account_posts':
          return [PROVIDER_POST]
        case 'condenser_api.get_account_history':
          return RELAY_PAYMENT_HISTORY
        case 'condenser_api.get_content':
          return body.params?.[1] === PROVIDER_POST.permlink ? PROVIDER_POST : null
        case 'condenser_api.get_accounts': {
          const names = (body.params?.[0] || []).map(name => String(name).toLowerCase())
          if (names.includes('relayco-node')) return [RELAY_NODE_ACCOUNT]
          return [PROVIDER_ACCOUNT]
        }
        case 'bridge.get_profile':
          return { name: 'relayco', metadata: { profile: { name: 'Relay Co' } } }
        case 'condenser_api.get_dynamic_global_properties':
          return GLOBAL_PROPS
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

async function axeAtBothWidths (page, label) {
  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForSettledPage(page)
    expect(await runAxe(page), label + ' at ' + viewport.width + 'px').toEqual([])
  }
}

test('the relay directory puts self-hosting first and lists managed providers', async ({ page }) => {
  await mockHive(page)
  await page.goto('/relays', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('.relays-selfhost')).toContainText('Self-host the open-source relay')
  await expect(page.locator('.relays-selfhost a', { hasText: 'View the relay repository' }))
    .toHaveAttribute('href', 'https://github.com/ausbitbank/banksia-vault-relay')
  await expect(page.locator('.relays-card')).toHaveCount(1)
  await expect(page.locator('.relays-card')).toContainText('Managed Vault relay')
  await expect(page.locator('.relays-card')).toContainText('3.000 HBD')
  await expect(page.locator('.relays-card')).toContainText('@relayco-node')
  await expect(page.locator('.relays-card')).toContainText('20 blogs')
  await expect(page.locator('.relays-card__live')).toContainText('Live')
  await expect(page.getByRole('link', { name: 'View relay plan' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Relay resources at scale' })).toBeVisible()

  await axeAtBothWidths(page, 'relay directory')
})

test('a missing relay tag is an empty directory, not an error', async ({ page }) => {
  await page.route('**/*', async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    let body
    try {
      body = JSON.parse(request.postData() || '{}')
    } catch {
      return route.continue()
    }
    if (body.method === 'bridge.get_ranked_posts') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: body.id || 1,
          error: { code: -32603, message: 'Assert Exception:Tag vault-relay does not exist' }
        })
      })
    }
    if (!request.url().startsWith('https://api.hive.blog')) return route.abort()
    return route.continue()
  })
  await page.goto('/relays', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('.relays-empty')).toContainText('No managed providers listed yet')
  await expect(page.locator('.relays-page')).not.toContainText('Assert Exception')
  await expect(page.locator('.relays-page')).not.toContainText('outside valid range')
})

test('a creator can buy a relay subscription and gets the onboarding handoff', async ({ page }) => {
  loginAs(page, 'bob', 'keychain')
  await mockHive(page)
  let paid = false
  await page.route('https://relay.example/api/claim', async route => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'content-type'
        }
      })
    }
    return route.fulfill({
      status: paid ? 200 : 404,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify(paid
        ? { ok: true, token: 'a'.repeat(43) }
        : { ok: false, error: 'No relay payment found yet.' })
    })
  })
  await page.goto('/relays/relayco/managed-relay', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('.relay-provider-title')).toHaveText('Managed Vault relay')
  await expect(page.locator('.relay-provider-page')).toContainText('@relayco-node')
  await expect(page.locator('.relay-provider-page')).toContainText('3.000 HBD every month')
  await expect(page.locator('.relay-provider-page')).toContainText('20 blogs')
  await expect(page.locator('.relay-provider-live')).toContainText('Live')
  await expect(page.getByRole('link', { name: 'View the open-source relay' })).toBeVisible()

  await page.getByRole('checkbox').click()
  await page.getByRole('button', { name: /Pay 3\.000 HBD every month/ }).click()

  const queue = await readQueue(page)
  expect(queue.items).toHaveLength(1)
  const [owner, authority, operation] = queue.items[0]
  expect(owner).toBe('bob')
  expect(authority).toBe('active')
  expect(operation).toEqual([
    'recurrent_transfer',
    {
      from: 'bob',
      to: 'relayco',
      amount: '3.000 HBD',
      memo: JSON.stringify({ product: 'relayco/managed-relay', quantity: 1 }),
      recurrence: 730,
      executions: 12,
      extensions: []
    }
  ])

  await expect(page.locator('.relay-provider-status')).toContainText('Relay setup')
  await expect(page.locator('.relay-provider-status')).toContainText('waiting for confirmation')

  paid = true
  await page.getByRole('button', { name: 'Already paid? Check now' }).click()
  await expect(page.locator('.relay-provider-page')).toContainText('Payment confirmed')
  await expect(page.getByRole('link', { name: 'Continue with @relayco-node' }))
    .toHaveAttribute(
      'href',
      '/settings/blog/vault?account=bob&relay=relayco-node' +
      '&upload=https%3A%2F%2Frelay.example&provider=relayco%2Fmanaged-relay' +
      '&hours=730&connect=1#vault-relay-title'
    )
  await expect(page.getByRole('link', { name: 'Manage subscriptions' }))
    .toHaveAttribute('href', '/orders')

  await axeAtBothWidths(page, 'relay provider')
})


test('a relay operator can queue a provider listing from the app', async ({ page }) => {
  loginAs(page, 'relayco', 'keychain')
  await mockHive(page)
  await page.goto('/settings/relay-provider', { waitUntil: 'domcontentloaded' })

  await expect(page.getByRole('heading', { name: 'Offer a managed Vault relay' })).toBeVisible()
  await page.getByLabel('Relay Hive account').fill('relayco-node')
  await page.getByRole('button', { name: 'Queue relay listing' }).click()

  const queue = await readQueue(page)
  expect(queue.items).toHaveLength(1)
  const [owner, authority, operation] = queue.items[0]
  expect(owner).toBe('relayco')
  expect(authority).toBe('posting')
  expect(operation[0]).toBe('comment')
  expect(operation[1].author).toBe('relayco')
  expect(operation[1].permlink).toBe('relay-service')
  const meta = JSON.parse(operation[1].json_metadata)
  expect(meta.banksia_vault_relay).toEqual({
    v: 2,
    relay_account: 'relayco-node',
    status: 1
  })
  await expect(page.locator('.relay-settings-status')).toContainText('Listing queued')
})

test('a relay operator sees health, tenants and payments in the console', async ({ page }) => {
  loginAs(page, 'relayco', 'keychain')
  await mockHive(page)
  await page.goto('/relays/operator', { waitUntil: 'domcontentloaded' })

  await expect(page.getByRole('heading', { name: 'Your relay at a glance' })).toBeVisible()
  const kpis = page.locator('.relay-ops-kpi')
  await expect(kpis.nth(1)).toContainText('2 / 20')
  await expect(kpis.nth(2)).toContainText('5.000 HBD')
  const tenants = page.locator('.relay-ops-card').filter({ hasText: 'Who you serve' })
  await expect(tenants).toContainText('@alice')
  await expect(tenants).toContainText('@bob')
  await expect(tenants).toContainText('Paid')
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible()

  await axeAtBothWidths(page, 'relay operator')
})
