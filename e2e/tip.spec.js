import { test, expect } from './fixtures.js'
import { HIVE_API_HOSTS, hiveRouteMatcher, ignoreError, loginAs, readQueue, runAxe, waitForApp } from './helpers.js'

test.use({ serviceWorkers: 'block' })

function accountRecord (name, overrides = {}) {
  return {
    name,
    created: '2020-01-01T00:00:00',
    reputation: 62,
    post_count: 4,
    balance: '10.000 HIVE',
    hbd_balance: '10.000 HBD',
    savings_balance: '0.000 HIVE',
    savings_hbd_balance: '0.000 HBD',
    reward_hive_balance: '0.000 HIVE',
    reward_hbd_balance: '0.000 HBD',
    reward_vesting_balance: '0.000000 VESTS',
    vesting_shares: '0.000000 VESTS',
    received_vesting_shares: '0.000000 VESTS',
    delegated_vesting_shares: '0.000000 VESTS',
    vesting_withdraw_rate: '0.000000 VESTS',
    json_metadata: '{}',
    posting_json_metadata: JSON.stringify({ profile: { name: name === 'alice' ? 'Alice Example' : name } }),
    ...overrides
  }
}

async function mockTipChain (page) {
  await page.route('https://api.coingecko.com/**', route => route.abort())
  for (const host of HIVE_API_HOSTS) {
    await page.route(hiveRouteMatcher(host), async route => {
      let payload = {}
      try { payload = route.request().postDataJSON() || {} } catch { ignoreError() }
      const json = (result) => route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ jsonrpc: '2.0', id: payload.id ?? 1, result })
      })

      if (payload.method === 'condenser_api.get_accounts') {
        const requested = payload.params?.[0]
        const names = (Array.isArray(requested) ? requested : [requested]).filter(Boolean)
        return json(names.map(name => accountRecord(name)))
      }
      if (payload.method === 'condenser_api.get_dynamic_global_properties') {
        return json({
          head_block_number: 90_000_000,
          time: '2026-12-02T00:00:00',
          total_vesting_fund_hive: '150000000.000 HIVE',
          total_vesting_shares: '400000000000.000000 VESTS'
        })
      }
      if (payload.method === 'condenser_api.get_follow_count') {
        return json({ following_count: 1, follower_count: 2 })
      }
      if (payload.method === 'condenser_api.get_current_median_history_price') {
        return json({ base: '1.000 HBD', quote: '1.000 HIVE' })
      }
      return route.continue()
    })
  }
}

test.describe('Tip dialog', () => {
  test('queues a direct HBD tip with a memo instead of expanding the sidebar', async ({ page }) => {
    test.setTimeout(120000)
    const runtimeErrors = []
    page.on('pageerror', error => runtimeErrors.push(error.message))
    await mockTipChain(page)
    await loginAs(page, 'ausbitbank')
    await page.goto('/@alice/tip')
    await waitForApp(page)

    await expect(page.getByRole('heading', { level: 1, name: 'Send @alice a tip' })).toBeVisible({ timeout: 30000 })
    await page.getByRole('button', { name: 'Send a tip' }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Tip @alice' })).toBeVisible()
    await expect(dialog.getByText('Alice Example')).toBeVisible()
    await expect(dialog.locator('.tip-dialog__balance')).toContainText('10 HBD')

    // axe-core can report a false contrast failure for Quasar buttons inside a
    // teleported dialog, so the color rule is checked on the page surfaces.
    const violations = await runAxe(page, { context: '.tip-dialog', disableRules: ['color-contrast'] })
    expect(violations).toEqual([])

    await dialog.getByRole('tab', { name: /Lightning/ }).click()
    await expect(dialog.getByText('Create a Lightning invoice for @alice.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Create invoice' })).toBeVisible()
    await dialog.getByRole('tab', { name: /HBD/ }).click()

    await dialog.getByRole('button', { name: '10', exact: true }).click()
    await dialog.getByLabel('Note (public on Hive)').fill('Great post')
    await dialog.getByRole('button', { name: 'Send 10 HBD' }).click()

    await expect(dialog.getByText('Tip queued for signing.')).toBeVisible()
    await expect(dialog.getByText('10 HBD to @alice')).toBeVisible()

    await expect.poll(async () => {
      const queue = await readQueue(page)
      const item = queue?.items?.[0]
      return {
        to: item?.[2]?.[1]?.to,
        amount: item?.[2]?.[1]?.amount,
        memo: item?.[2]?.[1]?.memo
      }
    }).toEqual({
      to: 'alice',
      amount: '10.000 HBD',
      memo: 'Great post'
    })

    expect(runtimeErrors).toEqual([])
  })
})
