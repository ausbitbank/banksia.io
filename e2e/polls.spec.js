import { test, expect } from './fixtures.js'
import { HIVE_API_HOSTS, hiveRouteMatcher, ignoreError, waitForApp } from './helpers.js'

// Network-mocked like the Vault specs: the post and the poll indexer are fixed,
// so the card's order, badge and hidden-results rule are deterministic.
test.use({ serviceWorkers: 'block' })

const AUTHOR = 'alice'
const PERMLINK = 'poll-post'

const POST = {
  id: 1,
  author: AUTHOR,
  permlink: PERMLINK,
  parent_author: '',
  parent_permlink: 'hive-167922',
  category: 'hive-167922',
  title: 'Which release should ship first?',
  body: 'A short introduction before the poll.',
  created: '2026-12-09T00:00:00',
  last_update: '2026-12-09T00:00:00',
  depth: 0,
  children: 0,
  net_rshares: 0,
  is_paidout: false,
  payout_at: '2026-12-16T00:00:00',
  pending_payout_value: '0.000 HBD',
  author_payout_value: '0.000 HBD',
  curator_payout_value: '0.000 HBD',
  total_payout_value: '0.000 HBD',
  active_votes: [],
  json_metadata: JSON.stringify({
    app: 'banksia.io',
    format: 'markdown',
    tags: ['hive-167922'],
    content_type: 'poll',
    version: 1.1,
    question: 'Which release should ship first?',
    choices: ['Polls', 'Short form'],
    preferred_interpretation: 'number_of_votes',
    end_time: 1797334537,
    max_choices_voted: 1,
    allow_vote_changes: true,
    filters: { account_age: 0 },
    community_membership: [],
    ui_hide_res_until_voted: true
  })
}

const POLL_DETAIL = {
  author: AUTHOR,
  permlink: PERMLINK,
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
}

async function mockHive (page) {
  for (const host of HIVE_API_HOSTS) {
    await page.route(hiveRouteMatcher(host), async route => {
      const request = route.request()
      if (request.method() !== 'POST') return route.continue()
      let body = {}
      try {
        body = request.postDataJSON() || {}
      } catch { ignoreError() }
      const params = Array.isArray(body.params) ? body.params : []
      let result
      switch (body.method) {
        case 'condenser_api.get_content':
          result = params[1] === PERMLINK ? POST : null
          break
        case 'bridge.get_post':
          result = params[0] && params[0].permlink === PERMLINK ? POST : null
          break
        case 'condenser_api.get_content_replies':
          result = []
          break
        case 'condenser_api.get_accounts':
          result = [{
            id: 1,
            name: AUTHOR,
            reputation: '60',
            posting_json_metadata: JSON.stringify({ profile: { name: 'Alice' } })
          }]
          break
        case 'bridge.get_account_posts':
          result = []
          break
        case 'bridge.get_ranked_posts':
          result = []
          break
        case 'condenser_api.get_dynamic_global_properties':
          result = { head_block_number: 1, time: '2026-12-09T00:00:00' }
          break
        default:
          result = null
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ jsonrpc: '2.0', id: body.id || 1, result })
      })
    })
  }
}

async function mockPolls (page) {
  await page.route('https://polls.hivehub.dev/**', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([POLL_DETAIL])
    })
  })
}

test('a poll post keeps the article first and links the hero badge to the poll', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await mockHive(page)
  await mockPolls(page)
  await page.goto('/@' + AUTHOR + '/' + PERMLINK, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const poll = page.locator('#post-poll')
  await expect(poll).toBeVisible({ timeout: 30000 })
  await expect(poll.locator('.poll-card__question')).toHaveText('Which release should ship first?')
  await expect(poll.locator('.poll-choice')).toHaveCount(2)

  // The article renders above the poll.
  const articleBox = await page.locator('.post-body-section').boundingBox()
  const pollBox = await poll.boundingBox()
  expect(articleBox).not.toBeNull()
  expect(pollBox).not.toBeNull()
  expect(pollBox.y).toBeGreaterThan(articleBox.y)

  // The badge is a real anchor to the card.
  await expect(page.locator('.post-badge--poll')).toHaveAttribute('href', '#post-poll')
})

test('results stay hidden until the reader votes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await mockHive(page)
  await mockPolls(page)
  await page.goto('/@' + AUTHOR + '/' + PERMLINK, { waitUntil: 'domcontentloaded' })
  await waitForApp(page)

  const poll = page.locator('#post-poll')
  await expect(poll).toBeVisible({ timeout: 30000 })
  await expect(poll).toContainText('Results are hidden until you vote.')
  await expect(poll.locator('.poll-choice__share')).toHaveCount(0)
})
