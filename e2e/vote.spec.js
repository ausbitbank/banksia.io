import { test, expect } from './fixtures.js'
import { loginAs, readQueue, waitForApp } from './helpers.js'
import { mockHiveAccountReads, mockPostReads } from './hive-fixtures.js'

// A post with no votes by the test account, so the vote control is live. The
// chain reads are mocked: this spec gates pull requests, so it must not depend
// on a public node returning the post (a transient miss renders "Post not
// available" and fails on `.vote-control`).
const POST_ROUTE = '/@dim753/such-is-life'

async function openPost (page, postOverrides = {}) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await loginAs(page)
  await mockHiveAccountReads(page)
  await mockPostReads(page, {
    author: 'dim753',
    permlink: 'such-is-life',
    title: 'Such is life',
    body: 'A deterministic post body with no votes, used by the vote suite.',
    ...postOverrides
  })
  await page.goto(POST_ROUTE, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)
}

/* Drive the queue's per-item status through the app's own store, emulating the
   queue panel resolving a broadcast (which needs a signer in real use). */
async function setQueuedVoteStatus (page, status) {
  const handle = await page.evaluateHandle(() =>
    document.querySelector('#q-app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('hive') || null
  )
  const found = await handle.evaluate(store => Boolean(store))
  expect(found).toBe(true)
  await page.evaluate(({ store, status }) => {
    store.setQueueStatus(0, status)
    if (status === 'sent') store.setQueueTxId(0, 'deadbeef')
  }, { store: handle, status })
}

test('both vote directions are always available on a post with no votes', async ({ page }) => {
  await openPost(page)

  await expect(page.locator('.vote-control')).toBeVisible({ timeout: 30000 })
  await expect(page.locator('.vote-control__btn--up').first()).toBeVisible()
  // The downvote must not be hidden just because the post has no downvotes.
  await expect(page.locator('.vote-control__btn--down').first()).toBeVisible()
  await expect(page.locator('.vote-control__btn--down').first()).toBeEnabled()

  // A downvote opens the composer on a negative weight.
  await page.locator('.vote-control__btn--down').first().click()
  await expect(page.locator('.vote-control__composer--down')).toBeVisible()
  await expect(page.locator('.vote-control__composer-value')).toHaveText('100%')
})

test('queued vote stops spinning once the queue confirms it', async ({ page }) => {
  await openPost(page)

  const control = page.locator('.vote-control')
  await expect(control).toBeVisible({ timeout: 30000 })
  await page.locator('.vote-control__btn--up').first().click()

  // Quick vote: a first upvote queues immediately at the saved weight.
  await expect(page.locator('.vote-control__sent--pending')).toBeVisible()
  await expect(page.locator('.vote-control__sent .q-spinner')).toBeVisible()

  await setQueuedVoteStatus(page, 'sent')

  // Confirmed: settled "Voted" state, spinner gone.
  await expect(page.locator('.vote-control__sent--up')).toBeVisible()
  await expect(page.locator('.vote-control__sent-label')).toHaveText('Voted')
  await expect(page.locator('.vote-control__sent .q-spinner')).toHaveCount(0)
})

test('unvote removes an existing vote from the composer', async ({ page }) => {
  await openPost(page, {
    activeVotes: [{ voter: 'ausbitbank', rshares: 100, percent: 10000 }]
  })

  const control = page.locator('.vote-control')
  await expect(control).toBeVisible({ timeout: 30000 })
  const upvote = page.locator('.vote-control__btn--up').first()
  await expect(upvote).toHaveClass(/is-active/)

  await upvote.click()
  await expect(page.locator('.vote-control__composer')).toBeVisible()
  await expect(page.locator('.vote-control__unvote')).toBeVisible()
  await page.locator('.vote-control__unvote').click()

  await expect(page.locator('.vote-control__sent--pending')).toBeVisible()
  const queue = await readQueue(page)
  const voteAction = queue.items.find(item => item?.[2]?.[0] === 'vote')
  expect(voteAction?.[2]?.[1]).toMatchObject({
    voter: 'ausbitbank',
    author: 'dim753',
    permlink: 'such-is-life',
    weight: 0
  })

  await setQueuedVoteStatus(page, 'sent')
  await expect(page.locator('.vote-control__sent--unvoted')).toBeVisible()
  await expect(page.locator('.vote-control__sent-label')).toHaveText('Unvoted')
  await expect(page.locator('.vote-control__sent-value')).toHaveCount(0)
})

test('failed vote offers a retry instead of spinning forever', async ({ page }) => {
  await openPost(page)
  await expect(page.locator('.vote-control')).toBeVisible({ timeout: 30000 })
  await page.locator('.vote-control__btn--up').first().click()
  await setQueuedVoteStatus(page, 'failed')

  await expect(page.locator('.vote-control__sent--failed')).toBeVisible()
  await expect(page.locator('.vote-control__sent-label')).toHaveText('Vote failed')
  await expect(page.locator('.vote-control__sent .q-spinner')).toHaveCount(0)
  await expect(page.locator('.vote-control__sent-retry')).toBeVisible()
})
