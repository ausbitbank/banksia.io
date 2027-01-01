// Deterministic Hive JSON-RPC fixtures for the functional E2E suite.
//
// Several dashboard, wallet and profile tests read a small, well-defined set
// of public account records. Those reads are easy to make deterministic: the
// tests only care that the account resolves and has plausible fields, not that
// a particular public node answers right now. Live nodes sometimes return an
// HTML error page or rate-limit the request, which turned these specs into
// intermittent failures.
//
// `mockHiveAccountReads` intercepts every configured Hive API host and fulfils
// only the account-shaped methods below. Everything else is passed to
// `route.fallback()`, so block, market, feed, community and post reads keep
// their normal live behaviour in other tests.

import { HIVE_API_HOSTS, hiveRouteMatcher, ignoreError } from './helpers.js'

const STM_KEY = 'STM6fixtureKeyForDeterministicE2ETests000000000000000000000'
const OTHER_KEY = 'STM6fixtureKeyForDeterministicE2ETests111111111111111111111'

function json (value) {
  return JSON.stringify(value)
}

function defaultProfile (name) {
  return {
    name: name === 'ausbitbank' ? 'Ausbitbank' : name,
    about: 'A deterministic Hive account used by the Banksia E2E suite.',
    location: 'Australia',
    website: 'https://ausbit.dev',
    profile_image: 'https://images.hive.blog/u/' + name + '/avatar',
    cover_image: 'https://images.hive.blog/u/' + name + '/cover'
  }
}

/**
 * A realistic condenser_api.get_accounts record.
 *
 * Callers can override any field. The name is always the requested name so a
 * batch lookup cannot accidentally return the same account twice.
 */
export function hiveAccountFixture (name, overrides = {}) {
  const accountName = String(name || 'ausbitbank')
  const profile = { ...defaultProfile(accountName), ...(overrides.profile || {}) }
  const rest = { ...overrides }
  delete rest.profile
  return {
    id: 1234567,
    name: accountName,
    owner: {
      weight_threshold: 1,
      account_auths: [],
      key_auths: [[STM_KEY, 1]]
    },
    active: {
      weight_threshold: 1,
      account_auths: [],
      key_auths: [[STM_KEY, 1]]
    },
    posting: {
      weight_threshold: 1,
      account_auths: [['hive-174578', 1]],
      key_auths: [[OTHER_KEY, 1]]
    },
    memo_key: OTHER_KEY,
    json_metadata: json({ profile }),
    posting_json_metadata: json({ profile, version: 2 }),
    proxy: '',
    last_owner_update: '2024-01-01T00:00:00',
    last_account_update: '2026-01-01T00:00:00',
    created: '2020-01-01T00:00:00',
    reputation: '1234567890123',
    mined: false,
    recovery_account: 'steem',
    last_account_recovery: '1970-01-01T00:00:00',
    reset_account: 'null',
    comment_count: 0,
    lifetime_vote_count: 0,
    post_count: 1842,
    can_vote: true,
    voting_manabar: { current_mana: '9500000000000', last_update_time: 1767225600 },
    downvote_manabar: { current_mana: '2500000000000', last_update_time: 1767225600 },
    balance: '125.000 HIVE',
    savings_balance: '10.000 HIVE',
    hbd_balance: '42.500 HBD',
    hbd_savings_balance: '0.000 HBD',
    savings_hbd_balance: '0.000 HBD',
    savings_hbd_seconds: '0',
    savings_hbd_seconds_last_update: '2026-01-01T00:00:00',
    savings_hbd_last_interest_payment: '2026-01-01T00:00:00',
    vesting_shares: '5000000.000000 VESTS',
    delegated_vesting_shares: '250000.000000 VESTS',
    received_vesting_shares: '1000000.000000 VESTS',
    vesting_withdraw_rate: '0.000000 VESTS',
    next_vesting_withdrawal: '1969-12-31T23:59:59',
    to_withdraw: 0,
    withdrawn: 0,
    vote_count: 0,
    reward_hive_balance: '0.000 HIVE',
    reward_hbd_balance: '0.000 HBD',
    reward_vesting_balance: '0.000000 VESTS',
    reward_vesting_hive: '0.000 HIVE',
    curation_rewards: 0,
    posting_rewards: 0,
    voting_power: 9500,
    last_vote_time: '2026-01-01T00:00:00',
    witness_votes: [],
    ...rest
  }
}

const DEFAULT_PROPOSAL = {
  id: 392,
  proposal_id: 392,
  creator: 'arcange',
  receiver: 'hbdstabilizer',
  start_date: '2026-11-15T00:00:00',
  end_date: '2027-01-14T00:00:00',
  daily_pay: { amount: '12000000', precision: 3, nai: '@@000000013' },
  subject: 'HBD Stabilizer - Renewal R4-2026',
  permlink: 'hbdstabilizer-2026-r5',
  total_votes: '78688508826555985',
  status: 'active'
}

/**
 * Deterministic proposal reads for the governance vote flow. Only the three
 * proposal methods are fulfilled; everything else falls through so the same
 * page can keep its normal account/chain behaviour.
 */
export async function mockProposalReads (page, proposals = DEFAULT_PROPOSAL) {
  const list = Array.isArray(proposals) ? proposals : [proposals]
  for (const host of HIVE_API_HOSTS) {
    await page.route(hiveRouteMatcher(host), async route => {
      let payload = {}
      try { payload = route.request().postDataJSON() || {} } catch { ignoreError() }
      if (!String(payload.method || '').startsWith('database_api.')) return route.fallback()
      const result = payload.method === 'database_api.list_proposal_votes'
        ? { proposal_votes: [], total_votes: 0 }
        : { proposals: list }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ jsonrpc: '2.0', id: payload.id ?? 1, result })
      })
    })
  }
}

/** A populated, deterministic proposal grid for pages that only need one to render. */
export function proposalFixtures (count = 8) {
  return Array.from({ length: count }, (_, index) => {
    const id = DEFAULT_PROPOSAL.id + index
    return {
      ...DEFAULT_PROPOSAL,
      id,
      proposal_id: id,
      subject: DEFAULT_PROPOSAL.subject + ' ' + (index + 1),
      permlink: DEFAULT_PROPOSAL.permlink + '-' + (index + 1)
    }
  })
}

export const DEFAULT_DYNAMIC_GLOBAL_PROPERTIES = {
  head_block_number: 100000000,
  last_irreversible_block_num: 99999999,
  time: '2026-01-01T00:00:00',
  current_witness: 'alice',
  total_vesting_fund_hive: '150000000.000 HIVE',
  total_vesting_shares: '400000000000.000000 VESTS',
  total_reward_fund_hive: '50000.000 HIVE',
  reward_balance: '50000.000 HIVE',
  recent_claims: '1000000000000000000000',
  virtual_supply: '400000000.000 HIVE',
  current_supply: '350000000.000 HIVE',
  current_hbd_supply: '25000000.000 HBD',
  hbd_interest_rate: 1000,
  hbd_print_rate: 10000,
  vote_power_reserve_rate: 10,
  maximum_block_size: 65536
}

/**
 * Deterministic account reads shared by dashboard, wallet and theme tests.
 *
 * Options:
 * - `account`: field overrides applied to every requested account.
 * - `accountsByName`: per-account overrides (lower-case name -> fields).
 * - `accountPosts`: rows for `bridge.get_account_posts`, or `(params) => rows`.
 * - `accountHistory`: rows for `condenser_api.get_account_history`, or a fn.
 * - `followCount`: `get_follow_count` result, or a fn.
 * - `profile`: extra fields merged into `bridge.get_profile.profile`.
 * - `globalProps`, `medianHistory`, `rewardFund`, `rcAccount`: fixture tweaks.
 * - `delegations`, `openOrders`, `savingsWithdrawals`, `conversions`,
 *   `collateralizedConversions`, `recurrentTransfers`: empty by default.
 *
 * Unmatched JSON-RPC methods (blocks, ranked feeds, communities, market data)
 * fall through to the live network so unrelated specs keep their real reads.
 */
export async function mockHiveAccountReads (page, {
  account = {},
  accountsByName = {},
  accountPosts = [],
  accountHistory = [],
  followCount = { follower_count: 1280, following_count: 342, following_count_24h: 0, following_count_30d: 0 },
  profile = {},
  globalProps = {},
  medianHistory = { base: '0.500 HBD', quote: '1.000 HIVE' },
  rewardFund = {
    id: 0,
    name: 'post',
    reward_balance: '50000.000 HIVE',
    recent_claims: '1000000000000000000000',
    last_update: '2026-01-01T00:00:00',
    content_constant: '2000000000000',
    percent_curation_rewards: 5000,
    percent_content_rewards: 10000,
    author_reward_curve: 'linear',
    curation_reward_curve: 'square_root'
  },
  rcAccount = null,
  delegations = [],
  openOrders = [],
  savingsWithdrawals = [],
  conversions = [],
  collateralizedConversions = [],
  recurrentTransfers = []
} = {}) {
  const valueFor = (value, ...args) => typeof value === 'function' ? value(...args) : value

  function accountFor (name) {
    const key = String(name || '').toLowerCase()
    const perAccount = accountsByName[key] || accountsByName[name] || {}
    return hiveAccountFixture(name, { ...account, ...perAccount })
  }

  for (const host of HIVE_API_HOSTS) {
    await page.route(hiveRouteMatcher(host), async route => {
      let payload = {}
      try { payload = route.request().postDataJSON() || {} } catch { ignoreError() }
      const method = payload.method || ''
      const params = payload.params
      let result

      switch (method) {
        case 'condenser_api.get_accounts': {
          const names = Array.isArray(params) ? (params[0] || []) : []
          result = names.filter(Boolean).map(accountFor)
          break
        }
        case 'bridge.get_profile': {
          const name = String(params?.account || '').replace(/^@/, '')
          if (!name) {
            result = null
            break
          }
          const record = accountFor(name)
          let metadata = {}
          try { metadata = JSON.parse(record.posting_json_metadata || '{}') } catch { ignoreError() }
          result = {
            id: record.id,
            name,
            owner: record.owner,
            active: record.active,
            posting: record.posting,
            memo_key: record.memo_key,
            json_metadata: record.json_metadata,
            posting_json_metadata: record.posting_json_metadata,
            profile: { ...(metadata.profile || defaultProfile(name)), ...profile },
            reputation: record.reputation || 71,
            post_count: record.post_count,
            created: record.created,
            blacklists: [],
            stats: { rank: 1000, following_count: 342, follower_count: 1280 }
          }
          break
        }
        case 'condenser_api.get_dynamic_global_properties':
          result = { ...DEFAULT_DYNAMIC_GLOBAL_PROPERTIES, ...globalProps }
          break
        case 'condenser_api.get_current_median_history_price':
          result = valueFor(medianHistory)
          break
        case 'condenser_api.get_reward_fund':
          result = valueFor(rewardFund)
          break
        case 'bridge.get_account_posts':
          result = valueFor(accountPosts, params || {})
          break
        case 'condenser_api.get_account_history':
          result = valueFor(accountHistory, params || {})
          break
        case 'condenser_api.get_vesting_delegations':
        case 'bridge.get_vesting_delegations':
          result = valueFor(delegations, params || {})
          break
        case 'condenser_api.get_follow_count':
          result = valueFor(followCount, params || {})
          break
        case 'condenser_api.get_followers':
        case 'condenser_api.get_following':
          result = []
          break
        case 'condenser_api.get_open_orders':
          result = valueFor(openOrders)
          break
        case 'condenser_api.get_savings_withdraw_from':
          result = valueFor(savingsWithdrawals)
          break
        case 'condenser_api.get_conversion_requests':
          result = valueFor(conversions)
          break
        case 'condenser_api.get_collateralized_conversion_requests':
          result = valueFor(collateralizedConversions)
          break
        case 'condenser_api.find_recurrent_transfers':
          result = valueFor(recurrentTransfers)
          break
        case 'rc_api.find_rc_accounts': {
          const names = params?.accounts || []
          result = {
            rc_accounts: names.filter(Boolean).map(name => rcAccount || {
              account: name,
              rc_manabar: {
                current_mana: '9500000000000',
                last_update_time: 1767225600
              },
              max_rc: '10000000000000'
            })
          }
          break
        }
        default:
          // A live node also serves blocks, feeds, communities and market
          // data. Leave those untouched for the specs that rely on them.
          return route.fallback()
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: json({ jsonrpc: '2.0', id: payload.id ?? 1, result })
      })
    })
  }
}

export default mockHiveAccountReads
const WITNESS_PROPERTIES = {
  account_creation_fee: '3.000 HIVE',
  maximum_block_size: 65536,
  hbd_interest_rate: 1000,
  account_subsidy_budget: 797,
  account_subsidy_decay: 347157933
}

function witnessFixture (owner, index = 0, overrides = {}) {
  const now = new Date().toISOString().slice(0, 19)
  return {
    owner,
    created: '2020-01-01T00:00:00',
    url: 'https://' + owner + '.example/witness',
    votes: String(90000000000000 - index * 1000000000000),
    virtual_time: '1970-01-01T00:00:00',
    last_aslot: 100000000 - index * 21,
    last_confirmed_block_num: 99999990 - index * 21,
    pow: 0,
    signing_key: 'STM6fixtureKeyForDeterministicE2ETests000000000000000000000',
    props: { ...WITNESS_PROPERTIES },
    sbd_exchange_rate: { base: '0.500 HBD', quote: '1.000 HIVE' },
    last_sbd_exchange_update: now,
    last_work: '0000000000000000000000000000000000000000',
    running_version: '1.27.0',
    hardfork_version_vote: '1.27.0',
    hardfork_time_vote: '2024-01-01T00:00:00',
    available_witness_account_subsidies: 0,
    ...overrides
  }
}

/**
 * Deterministic witness-console reads.
 *
 * The console hides every control panel unless the connected account is a
 * registered witness, so this fixture always returns one for `account`, plus a
 * ranked list and schedule that look like a healthy chain head. Register it
 * after `mockHiveAccountReads` so account, global-props and reward-fund reads
 * still resolve through the shared fixture.
 */
export async function mockWitnessReads (page, { account = 'ausbitbank', rank = 5 } = {}) {
  const owner = String(account || '').toLowerCase()
  const own = witnessFixture(owner, rank)
  const unique = []
  const seen = new Set()
  for (let index = 0; index < 30; index++) {
    const row = index === rank ? own : witnessFixture('witness' + String(index + 1).padStart(2, '0'), index)
    if (seen.has(row.owner)) continue
    seen.add(row.owner)
    unique.push(row)
  }
  const schedule = {
    current_shuffled_witnesses: unique.slice(0, 21).map(row => row.owner),
    num_scheduled_witnesses: 21,
    elected_weight: 1,
    timeshare_weight: 5,
    miner_weight: 1,
    witness_pay_normalization_factor: 25,
    median_props: { ...WITNESS_PROPERTIES },
    majority_version: '1.27.0',
    max_voted_witnesses: 20,
    max_miner_witnesses: 1,
    max_runner_witnesses: 1,
    hardfork_required_witnesses: 17
  }

  for (const host of HIVE_API_HOSTS) {
    await page.route(hiveRouteMatcher(host), async route => {
      let payload = {}
      try { payload = route.request().postDataJSON() || {} } catch { ignoreError() }
      const method = payload.method || ''
      const params = payload.params
      let result
      switch (method) {
        case 'condenser_api.get_witness_by_account': {
          const name = String(Array.isArray(params) ? params[0] : params || '').toLowerCase()
          result = name === owner ? own : null
          break
        }
        case 'condenser_api.get_witnesses_by_vote':
          result = unique
          break
        case 'condenser_api.get_witness_schedule':
          result = schedule
          break
        case 'rc_api.get_rc_stats':
          result = {
            account: owner,
            rc_manabar: { current_mana: '9000000000000', last_update_time: 1767225600 },
            max_rc: '10000000000000'
          }
          break
        case 'database_api.list_witness_votes':
          result = { votes: [], total_votes: 0 }
          break
        default:
          return route.fallback()
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ jsonrpc: '2.0', id: payload.id ?? 1, result })
      })
    })
  }
}

/**
 * Deterministic single-post reads for specs that only need a post to render.
 *
 * Returns a bridge/condenser post for the requested author and permlink plus an
 * empty reply list; every other method falls through. Pair it with
 * `mockHiveAccountReads` for the author's profile and global properties.
 */
export async function mockPostReads (page, {
  author = 'ausbitbank',
  permlink = 'fixture-post',
  title = 'Deterministic fixture post',
  body = 'A post body used by the functional E2E suite.',
  created = '2026-01-01T00:00:00',
  activeVotes = [],
  pendingPayoutValue = '0.000 HBD',
  totalPayoutValue = '0.000 HBD',
  curatorPayoutValue = '0.000 HBD',
  netRshares = 0,
  cashoutTime = ''
} = {}) {
  const post = {
    post_id: 1234567,
    author,
    permlink,
    category: 'hive',
    title,
    body,
    json_metadata: JSON.stringify({ tags: ['hive'], app: 'banksia/e2e' }),
    created,
    updated: created,
    depth: 0,
    children: 0,
    net_votes: activeVotes.length,
    active_votes: activeVotes,
    author_reputation: '1234567890123',
    payout: 0,
    pending_payout_value: pendingPayoutValue,
    total_payout_value: totalPayoutValue,
    curator_payout_value: curatorPayoutValue,
    net_rshares: netRshares,
    ...(cashoutTime ? { cashout_time: cashoutTime } : {}),
    beneficiaries: [],
    max_accepted_payout: '1000000.000 HBD',
    percent_hbd: 10000,
    url: '/@' + author + '/' + permlink,
    stats: { total_votes: activeVotes.length, flag_weight: 0, hide: false }
  }

  for (const host of HIVE_API_HOSTS) {
    await page.route(hiveRouteMatcher(host), async route => {
      let payload = {}
      try { payload = route.request().postDataJSON() || {} } catch { ignoreError() }
      const method = payload.method || ''
      const params = payload.params
      let result
      switch (method) {
        case 'bridge.get_post': {
          const wanted = params && typeof params === 'object' ? params : {}
          result = String(wanted.author || '').toLowerCase() === author.toLowerCase() &&
            wanted.permlink === permlink ? post : null
          break
        }
        case 'condenser_api.get_content': {
          const names = Array.isArray(params) ? params : []
          result = String(names[0] || '').toLowerCase() === author.toLowerCase() &&
            names[1] === permlink ? post : null
          break
        }
        case 'condenser_api.get_content_replies':
          result = []
          break
        case 'condenser_api.get_reward_fund':
          result = {
            id: 0,
            name: 'post',
            reward_balance: '50000.000 HIVE',
            recent_claims: '1000000000000000000000',
            last_update: '2026-01-01T00:00:00',
            content_constant: '2000000000000',
            percent_curation_rewards: 5000,
            percent_content_rewards: 10000,
            author_reward_curve: 'linear',
            curation_reward_curve: 'square_root'
          }
          break
        case 'condenser_api.get_current_median_history_price':
          result = { base: '0.500 HBD', quote: '1.000 HIVE' }
          break
        default:
          return route.fallback()
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ jsonrpc: '2.0', id: payload.id ?? 1, result })
      })
    })
  }
}
