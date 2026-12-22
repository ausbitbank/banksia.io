import { test, expect } from './fixtures.js'
import { loginAs, runAxe, waitForApp, waitForSettledPage } from './helpers.js'
import { mockHiveAccountReads } from './hive-fixtures.js'

test.describe('account recovery and key safety', () => {
  test('renders the guided recovery console across all tabs', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.getByRole('tab', { name: /Overview/ }).click()

    await expect(page.getByRole('heading', { level: 1, name: /Account recovery & key safety/i })).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('heading', { name: 'Account safety overview' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What needs review' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Recent key and recovery changes' })).toBeVisible()
    expect(await runAxe(page)).toEqual([])

    await page.getByRole('tab', { name: /Review/ }).click()
    await expect(page.getByRole('heading', { name: 'Rotation reminders' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Shared keys' })).toBeVisible()
    expect(await runAxe(page)).toEqual([])

    await page.getByRole('tab', { name: /Recover/ }).click()
    await expect(page.getByRole('heading', { name: 'Prove you still hold an owner key' })).toBeVisible()
    await expect(page.getByText('banksia.io/recovery-drill/v1|account=ausbitbank')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Recovery account' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Change owner keys' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Prepare an owner operation' })).toBeVisible()
    await page.getByRole('tab', { name: /2 Sign/ }).click()
    await expect(page.getByRole('heading', { name: 'Sign without the live origin' })).toBeVisible()
    await page.getByRole('tab', { name: /Templates/ }).click()
    await expect(page.getByRole('heading', { name: 'Multisig owner setups' })).toBeVisible()
    expect(await runAxe(page)).toEqual([])

    await page.getByRole('tab', { name: /Harden/ }).click()
    await expect(page.getByRole('heading', { name: 'Generate fresh keys' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Recovery alerts' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Recovery card & QR' })).toBeVisible()
    await expect(page.getByText('Sign in as @ausbitbank to enable background checks and notifications.')).toBeVisible()
    expect(await runAxe(page)).toEqual([])
  })

  test('deep-links the recovery tabs', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank?view=review', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await expect(page.getByRole('tab', { name: /Review/ })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { name: 'Rotation reminders' })).toBeVisible({ timeout: 30000 })
  })

  test('prepares an offline owner signing packet with a digest', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.getByRole('tab', { name: /Recover/ }).click()
    await expect(page.getByRole('tab', { name: /2 Sign/ })).toBeEnabled({ timeout: 30000 })
    await page.getByRole('tab', { name: /2 Sign/ }).click()
    const panel = page.locator('.offline-signer')
    await expect(panel.getByRole('heading', { name: 'Sign without the live origin' })).toBeVisible({ timeout: 30000 })
    await panel.getByRole('button', { name: 'Prepare offline packet' }).click()
    await expect(panel.getByText('Digest to sign')).toBeVisible({ timeout: 30000 })
    await expect(panel.locator('.offline-signer__digest code')).toHaveText(/^[0-9a-f]{64}$/)
    await expect(panel.getByText('Ref block')).toBeVisible()
    await expect(panel.getByText(/Do not paste an owner private key/)).toBeVisible()
    await expect(panel.getByText('npm install hive-tx')).toBeVisible()
    await expect(panel.getByRole('link', { name: 'Signer source on GitHub' })).toHaveAttribute('href', /offline-owner-sign\.mjs/)

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      panel.getByRole('button', { name: 'Download signer script' }).click()
    ])
    expect(download.suggestedFilename()).toBe('offline-owner-sign.mjs')
  })

  test('links to the account Permissions editor for active and posting keys', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.getByRole('tab', { name: /Harden/ }).click()
    const link = page.getByRole('link', { name: 'Open Permissions editor' })
    await expect(link).toHaveAttribute('href', '/@ausbitbank#authorities')
    await link.click()
    await expect(page.locator('#authorities')).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('heading', { name: 'Authorities' })).toBeVisible()
  })

  test('builds and validates a 2-of-3 owner template', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.getByRole('tab', { name: /Recover/ }).click()
    await page.getByRole('tab', { name: /Templates/ }).click()
    const card = page.locator('.recovery-templates')
    await expect(card.getByRole('heading', { name: 'Multisig owner setups' })).toBeVisible({ timeout: 30000 })
    await card.getByRole('button', { name: '2-of-3 keys' }).click()
    await card.getByLabel(/Owner public keys/).fill([
      'STM5BNNBcNUyK8A2LCkNTqRXgUQqpjZ8KWZqvTCqcNFvxZ1wzdBVa',
      'STM5Q3cRD4aBmm1dSgxQf9y2KtPakZkgT3uEZM2QjHSsNVKivzTFK',
      'STM5VGpnYt828QAEUSyLE8xpPLn7ERxgrJySt9K6gYPptVsTcpWxp'
    ].join('\n'))
    await card.getByRole('button', { name: 'Validate & preview' }).click()
    await expect(card.getByText('Threshold 2 across 3 members.')).toBeVisible()
  })

  test('starts and exits recovery mode from the console', async ({ page }) => {
    test.setTimeout(120000)
    await loginAs(page, 'ausbitbank')
    await page.goto('/recovery', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    const card = page.locator('.recovery-mode-card')
    await page.getByRole('tab', { name: /Harden/ }).click()
    await expect(card).toBeVisible({ timeout: 30000 })
    await card.getByRole('button', { name: 'Start recovery mode' }).click()
    await expect(page.getByText('Recovery mode is active', { exact: true })).toBeVisible()
    await expect(card.getByText('Auto-send is paused.')).toBeVisible()

    await page.getByRole('button', { name: 'Exit recovery mode' }).first().click()
    await page.getByRole('button', { name: 'OK' }).click()
    await expect(page.getByText('Recovery mode is active', { exact: true })).toHaveCount(0)
  })

  test('recovery page does not overflow at 390px', async ({ page }) => {
    test.skip(Boolean(process.env.OBSCURA_CDP), 'Obscura layout differs from Chromium; covered by the full suite')
    test.setTimeout(120000)
    await mockHiveAccountReads(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await expect(page.getByRole('heading', { level: 1, name: /Account recovery & key safety/i })).toBeVisible({ timeout: 30000 })
    await waitForSettledPage(page)
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1)
    expect(await runAxe(page)).toEqual([])

    for (const tab of ['Review', 'Recover', 'Harden']) {
      await page.getByRole('tab', { name: new RegExp(tab) }).click()
      await waitForSettledPage(page)
      const tabOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      }))
      expect(tabOverflow.scrollWidth, tab + ' overflow').toBeLessThanOrEqual(tabOverflow.innerWidth + 1)
    }
  })

  test('generates a fresh owner keypair locally', async ({ page }) => {
    test.setTimeout(120000)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.getByRole('tab', { name: /Harden/ }).click()
    await expect(page.getByRole('heading', { name: 'Generate fresh keys' })).toBeVisible({ timeout: 30000 })

    await page.getByRole('button', { name: 'Generate owner key' }).click()
    await expect(page.getByText('New owner keypair')).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('Owner public key', { exact: true })).toBeVisible()

    await page.getByText('Show private keys').click()
    await expect(page.getByText('Owner private key', { exact: true })).toBeVisible()
    await expect(page.getByText(/I saved the private key material/)).toBeVisible()
  })

  test('creates a trustee request link with an owner-proof challenge', async ({ page }) => {
    test.setTimeout(120000)
    await mockHiveAccountReads(page)
    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.getByRole('tab', { name: /Recover/ }).click()

    const panel = page.locator('.recovery-trustee')
    await expect(panel.getByRole('heading', { name: 'Ask your trustee to file a request' })).toBeVisible({ timeout: 30000 })
    await panel.getByLabel('Add public key (STM…)').fill('STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4')
    await panel.getByRole('button', { name: 'Key', exact: true }).click()
    await panel.getByRole('button', { name: 'Create request link' }).click()

    await expect(panel.getByText('Owner-key proof (recommended)')).toBeVisible({ timeout: 15000 })
    await expect(panel.getByText(/banksia.io\/recovery-request\/v1\|account=ausbitbank/)).toBeVisible()
    await expect(panel.getByText('Owner-key signature (hex)')).toBeVisible()
  })

  test('trustee fills a request link and the signing queue opens', async ({ page }) => {
    test.setTimeout(120000)
    const packet = Buffer.from(JSON.stringify({
      v: 1,
      a: 'hive.blog',
      o: {
        weight_threshold: 1,
        key_auths: [['STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4', 1]],
        account_auths: []
      },
      r: 'ausbitbank',
      t: Date.now(),
      n: 'abcdef0123456789',
      m: ''
    })).toString('base64url')

    await loginAs(page, 'ausbitbank')
    await mockHiveAccountReads(page)
    await page.goto('/recovery/request#recovery=' + packet, { waitUntil: 'domcontentloaded' })
    await waitForApp(page)

    const panel = page.locator('.recovery-trustee')
    await expect(panel.getByRole('button', { name: 'Queue recovery request' })).toBeVisible({ timeout: 30000 })
    await expect(page.locator('.owner-workflow')).toHaveCount(0)
    await expect(page.getByText(/Do not prepare or sign owner operations/)).toBeVisible()
    await panel.getByRole('button', { name: 'Queue recovery request' }).click()

    await expect(page.locator('.queue-panel')).toBeVisible({ timeout: 15000 })
    await expect(page.locator('.queue-panel')).toContainText(/request account recovery/i)
    await expect(page.locator('.queue-panel')).toContainText('@ausbitbank')
  })

  test('shows an external withdrawal route and its warning', async ({ page }) => {
    test.setTimeout(120000)
    await mockHiveAccountReads(page)
    await page.route('**/*', async route => {
      const request = route.request()
      if (request.method() !== 'POST') return route.fallback()
      let body
      try { body = request.postDataJSON() } catch { return route.fallback() }
      if (body?.method !== 'condenser_api.get_withdraw_routes') return route.fallback()
      if (body.params?.[0] !== 'ausbitbank') return route.fallback()
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: [{
            id: 1,
            from_account: 'ausbitbank',
            to_account: 'attacker',
            percent: 5000,
            auto_vest: false
          }]
        })
      })
    })

    await page.goto('/recovery/@ausbitbank', { waitUntil: 'domcontentloaded' })
    await waitForApp(page)
    await page.getByRole('tab', { name: /Review/ }).click()
    const panic = page.locator('.recovery-panic')
    await expect(panic.getByText('Withdrawal routes', { exact: true })).toBeVisible({ timeout: 30000 })
    await expect(panic.getByText('@attacker')).toBeVisible()
    await expect(panic.getByText('50%')).toBeVisible()
    await expect(panic.getByRole('button', { name: 'Queue cancel' }).last()).toBeVisible()
    await expect(page.getByText('Withdrawal routes divert Hive Power')).toBeVisible()
  })

  test('account menu warns about an active recovery request', async ({ page }) => {
    test.setTimeout(120000)
    await loginAs(page, 'ausbitbank')
    await mockHiveAccountReads(page)
    await page.route('**/*', async route => {
      const request = route.request()
      if (request.method() !== 'POST') return route.fallback()
      let body
      try { body = request.postDataJSON() } catch { return route.fallback() }
      if (body?.method !== 'condenser_api.get_recovery_request') return route.fallback()
      if (body.params?.[0] !== 'ausbitbank') return route.fallback()
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            id: 1,
            account_to_recover: 'ausbitbank',
            new_owner_authority: {
              weight_threshold: 1,
              key_auths: [['STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4', 1]],
              account_auths: []
            },
            expires: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString()
          }
        })
      })
    })

    await page.goto('/')
    await waitForApp(page)
    await page.locator('button[aria-label^="Account menu"]').click()
    await expect(page.getByText('Recovery request active', { exact: true })).toBeVisible({ timeout: 20000 })
    await expect(page.getByText(/expires in about/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Account menu for ausbitbank' })).toContainText('!')
  })
})
