import { test, expect } from './fixtures.js'
import { loginAs, mockCommunityDirectory, runAxe, waitForApp } from './helpers.js'
import { mockProposalReads, proposalFixtures } from './hive-fixtures.js'

// Keep the production service worker from answering mocked community reads.
test.use({ serviceWorkers: 'block' })

test.describe('navigation and quick wins', () => {
  test('shows the login key guide and simulates a logged-in session', async ({ page }) => {
    await page.goto('/')
    await waitForApp(page)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    const card = page.locator('.login-card')
    await expect(card).toContainText('Choose how you sign in')
    await card.getByLabel('Username').fill('ausbitbank')
    await expect(card.getByRole('button', { name: 'Hive Keychain' })).toBeVisible({ timeout: 15000 })
    await card.getByRole('button', { name: 'SmartLock (this browser)' }).click()
    const dialog = page.getByRole('dialog', { name: 'Set up SmartLock' })
    await expect(dialog).toContainText('Posting key')
    await expect(dialog).toContainText('It cannot move funds')
    await dialog.getByText('Add active and memo keys').click()
    await expect(dialog).toContainText('Active key')
    await expect(dialog).toContainText('Moves funds')
  })

  test('shows saved accounts in the guest switcher', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('savedLogins.v2', '__q_objt|' + JSON.stringify([
        { username: 'alice', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 2 },
        { username: 'bob', methods: ['hiveauth'], lastMethod: 'hiveauth', addedAt: 1, lastUsedAt: 1 }
      ]))
      sessionStorage.clear()
    })
    await page.goto('/')
    await waitForApp(page)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    const card = page.locator('.login-card')
    await expect(card).toContainText('Accounts on this device')
    await expect(card.locator('.saved-account__name')).toHaveText(['@alice', '@bob'])
    await expect(card.getByRole('button', { name: 'Switch to @alice' })).toBeVisible()
  })

  test('signed-in menu lists other accounts and opens the add form', async ({ page }) => {
    await loginAs(page)
    await page.addInitScript(() => {
      localStorage.setItem('savedLogins.v2', '__q_objt|' + JSON.stringify([
        { username: 'ausbitbank', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 2 },
        { username: 'alice', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 1 }
      ]))
    })
    await page.goto('/')
    await waitForApp(page)
    await page.locator('button[aria-label^="Account menu"]').click()
    const card = page.locator('.login-card')
    await expect(card.locator('.account-menu__head')).toContainText('@ausbitbank')
    await expect(card.locator('.saved-account__name')).toHaveText(['@alice'])
    await card.locator('.account-menu__add').click()
    await expect(card.locator('.account-login__title')).toContainText('Add another account')
    await expect(card.getByLabel('Username')).toBeVisible()
  })

  test('a switch link opens the login menu with the account prefilled', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('savedLogins.v2', '__q_objt|' + JSON.stringify([
        { username: 'alice', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 2 }
      ]))
    })
    await page.goto('/?switch=alice&method=keychain')
    await waitForApp(page)
    const card = page.locator('.login-card')
    await expect(card).toBeVisible()
    await expect(card).toContainText('Sign in as @alice to use this tab.')
    await expect(card.getByLabel('Username')).toHaveValue('alice')
    await expect.poll(() => new URL(page.url()).searchParams.has('switch')).toBe(false)
  })

  test('switches accounts directly from the signed-in menu', async ({ page }) => {
    await loginAs(page)
    await page.addInitScript(() => {
      localStorage.setItem('savedLogins.v2', '__q_objt|' + JSON.stringify([
        { username: 'ausbitbank', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 2 },
        { username: 'alice', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 1 }
      ]))
      window.hive_keychain = {
        // A stalled extension handshake must not block signing.
        requestHandshake: () => {},
        requestSignBuffer: (account, message, key, callback) => callback({ success: true, result: 'signed-buffer' })
      }
    })
    await page.goto('/')
    await waitForApp(page)
    await page.locator('button[aria-label^="Account menu"]').click()
    const card = page.locator('.login-card')
    await card.locator('.saved-account').filter({ hasText: '@alice' }).locator('.saved-account__main').click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('loggedInUser'))).toContain('alice')
    await expect(page.locator('button[aria-label="Account menu for alice"]')).toBeVisible()
    await expect(card).not.toBeVisible()
  })

  test('switches accounts from the manager with a Keychain approval', async ({ page }) => {
    await loginAs(page)
    await page.addInitScript(() => {
      localStorage.setItem('savedLogins.v2', '__q_objt|' + JSON.stringify([
        { username: 'ausbitbank', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 2 },
        { username: 'alice', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 1 }
      ]))
      window.hive_keychain = {
        requestHandshake: () => {},
        requestSignBuffer: (account, message, key, callback) => callback({ success: true, result: 'signed-buffer' })
      }
    })
    await page.goto('/accounts')
    await waitForApp(page)
    await page.getByRole('button', { name: 'Switch to @alice' }).click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('loggedInUser'))).toContain('alice')
    await expect(page.locator('.accounts-row--current .accounts-row__name')).toHaveText('@alice')
    const previous = page.locator('.accounts-row').filter({ hasText: '@ausbitbank' })
    await expect(previous.getByRole('button', { name: 'Switch to @ausbitbank' })).toBeVisible()
  })

  test('exposes the accounts manager page', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('savedLogins.v2', '__q_objt|' + JSON.stringify([
        { username: 'alice', methods: ['keychain'], lastMethod: 'keychain', addedAt: 1, lastUsedAt: 2 }
      ]))
      sessionStorage.clear()
    })
    await page.goto('/accounts')
    await waitForApp(page)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your Hive identities')
    await expect(page.locator('.accounts-row__name')).toHaveText(['@alice'])
    await expect(page.getByRole('button', { name: 'Add account' })).toBeVisible()
  })

  test('restores a simulated account session', async ({ page }) => {
    await loginAs(page)
    await page.goto('/')
    await waitForApp(page)
    await expect(page.locator('button[aria-label^="Account menu"]')).toBeVisible()
    expect(await page.evaluate(() => sessionStorage.getItem('loggedInUser'))).toContain('ausbitbank')
  })

  test('public community directory browses and searches all communities', async ({ page }) => {
    test.setTimeout(30000)
    await mockCommunityDirectory(page)
    await page.goto('/c')
    await page.waitForURL('**/communities')
    await waitForApp(page)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Discover Hive communities')
    await expect(page.locator('.community-card').first()).toBeVisible()
    await expect(page.locator('.community-index-shelf').first()).toBeVisible()

    const input = page.getByLabel('Search communities by title or description')
    await input.fill('art')
    await expect.poll(() => page.locator('.community-index-section__hint').innerText(), { timeout: 5000 })
      .toContain('Searching all Hive communities')
    await expect.poll(() => page.locator('.community-card').count(), { timeout: 5000 }).toBe(100)

    await page.getByRole('button', { name: 'Load more matches' }).click()
    await expect.poll(() => page.locator('.community-card').count(), { timeout: 5000 }).toBeGreaterThan(100)

    await page.getByRole('button', { name: 'Gaming', exact: true }).dispatchEvent('click')
    await expect.poll(() => page.locator('.community-index-section__hint').innerText(), { timeout: 5000 })
      .toContain('gaming')

    await input.fill('hive-174578')
    await expect.poll(() => page.locator('.community-card__title').first().innerText(), { timeout: 5000 })
      .toContain('OCD')
  })

  test('404 search resolves a block number and quick links are present', async ({ page }) => {
    await page.goto('/this-route-does-not-exist')
    await waitForApp(page)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('That page is not here')
    await page.getByLabel('Search accounts, posts, tags, blocks or transactions').fill('1')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await page.waitForURL('**/b/1')
    await expect(page.locator('.block-page')).toBeVisible()
  })

  test('about page exposes the running build and deployed version', async ({ page }) => {
    const response = await page.request.get('/version.json')
    expect(response.ok()).toBe(true)
    const version = await response.json()
    const commit = version.id.split('-').pop()

    await page.goto('/about')
    await waitForApp(page)

    const build = page.locator('#build')
    await expect(build).toBeVisible()
    await expect(build).toContainText('This build')
    await expect(build).toContainText(commit)
    await expect(build.locator('.about-build__value--current')).toBeVisible()
    await expect(page.locator('.build-stamp')).toContainText(commit)
  })

  test('about page lists recent changes from the build', async ({ page }) => {
    const response = await page.request.get('/changelog.json')
    expect(response.ok()).toBe(true)
    const changelog = await response.json()
    expect(Array.isArray(changelog.entries)).toBe(true)
    expect(changelog.entries.length).toBeGreaterThan(0)

    await page.goto('/about#changes')
    await waitForApp(page)

    const changes = page.locator('#changes')
    await expect(changes).toBeVisible()
    await expect(changes).toContainText('Recent changes')
    await expect(changes.locator('.about-changes__item').first()).toBeVisible()
  })

  test('keyboard shortcuts open help and navigate with g sequences', async ({ page }) => {
    await page.goto('/')
    await waitForApp(page)
    await expect(page.locator('.home-page')).toBeVisible()
    await page.keyboard.press('?')
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeHidden()
    await page.keyboard.press('g')
    await page.keyboard.press('b')
    await page.waitForURL('**/blocks')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('back-to-top appears on a long page and returns to the top', async ({ page }) => {
    // The DHF page reads proposals from a public node; a node error used to
    // collapse this page into its error state and hide the long content the
    // scroll test needs.
    await mockProposalReads(page, proposalFixtures(8))
    await page.goto('/proposals')
    await waitForApp(page)
    await expect(page.locator('.proposal-grid').first()).toBeVisible({ timeout: 30000 })
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    const button = page.getByRole('button', { name: 'Back to top' })
    await expect(button).toBeVisible()
    await page.evaluate(() => document.querySelector('button[aria-label="Back to top"]')?.click())
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(50)
  })

  test('share menu exposes link and Markdown actions', async ({ page }) => {
    await page.goto('/b/1')
    await waitForApp(page)
    await page.getByRole('button', { name: /^Share Hive block/ }).dispatchEvent('click')
    await expect(page.locator('.share-menu')).toContainText('Copy link')
    await expect(page.locator('.share-menu')).toContainText('Copy Markdown')
    expect(await runAxe(page)).toEqual([])
  })
})
