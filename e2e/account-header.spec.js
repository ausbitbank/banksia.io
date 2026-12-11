import { test, expect } from './fixtures.js'
import { mockHiveAccountReads } from './hive-fixtures.js'
import { waitForApp } from './helpers.js'

test.use({ serviceWorkers: 'block' })

test('account activity pages keep the full profile summary in the header', async ({ page }) => {
  test.setTimeout(25000)

  await mockHiveAccountReads(page, {
    account: {
      profile: {
        about: 'Curating Hive posts and testing deterministic headers.',
        location: 'Hobart',
        website: 'https://ausbit.dev'
      }
    },
    accountPosts: [],
    followCount: { account: 'ausbitbank', following_count: 12, follower_count: 345 }
  })

  await page.goto('/@ausbitbank/posts')
  await waitForApp(page)

  const header = page.locator('.account-header')
  await expect(header.locator('.account-header__bio')).toContainText('Curating Hive posts')
  await expect(header.locator('.account-header__meta')).toContainText('Hobart')
  await expect(header.locator('.account-header__meta')).toContainText('ausbit.dev')
  await expect(header.locator('.account-header__stats')).toContainText('12')
  await expect(header.locator('.account-header__stats')).toContainText('345')

  const activeTab = header.locator('.q-tab--active')
  await expect(activeTab).toContainText('Posts')
})
