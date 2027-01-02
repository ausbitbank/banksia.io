// Decentralized Hive Fund (DHF) proposal helpers and API wrappers.
//
// The list endpoint returns every proposal (a few hundred) in one call, so the
// list page loads once and filters/sorts locally. The helpers below are pure
// (apart from the API wrappers) and are shared by the list card and the
// proposal detail page.
import hive from './hive/hive'
import { t } from '../i18n'
import { loadCached } from './cache'
import { vestsToHive } from './wallet/wallet'
import dayjs from '../utils/dayjs'

const DAY_MS = 24 * 60 * 60 * 1000
const RETURN_PROPOSAL_ID = 0
const STABILIZER_RECEIVER = 'hbdstabilizer'

// A daily request above this is not a plausible DHF grant. Spam proposals can
// ask for ~1e15 HBD/day; including them would overflow the funding totals and
// make the real budget unreadable. Keep them visible as outliers, never in sums.
export const MAX_PLAUSIBLE_DAILY_HBD = 1_000_000

// NAI strings the typed asset API uses instead of a ticker.
const NAI_SYMBOLS = {
  '@@000000013': 'HBD',
  '@@000000021': 'HIVE'
}

// `database_api.*` returns typed assets (`{ amount, precision, nai }`) while the
// condenser endpoints used by the store return strings ("12.345 HBD"). Accept
// both, and keep the ticker: after the DHF haircut a payout can be HIVE, and an
// amount without its symbol must never be added to an HBD total.
export function assetInfo (value) {
  if (value === null || value === undefined) return { amount: 0, symbol: '' }
  if (typeof value === 'number') return { amount: Number.isFinite(value) ? value : 0, symbol: '' }
  if (typeof value === 'string') {
    const match = String(value).trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*([A-Za-z]+)?$/)
    if (!match) return { amount: 0, symbol: '' }
    const amount = Number(match[1])
    return { amount: Number.isFinite(amount) ? amount : 0, symbol: (match[2] || '').toUpperCase() }
  }
  if (typeof value === 'object') {
    const symbol = NAI_SYMBOLS[String(value.nai || '').toUpperCase()] || String(value.symbol || '').toUpperCase()
    const raw = Number(value.amount)
    if (!Number.isFinite(raw)) return { amount: 0, symbol }
    const precision = Number.isFinite(Number(value.precision)) ? Number(value.precision) : 3
    const amount = Number.isFinite(precision) ? raw / Math.pow(10, precision) : raw
    return { amount, symbol }
  }
  return { amount: 0, symbol: '' }
}

export function assetAmount (value) {
  return assetInfo(value).amount
}

/** Daily request as the chain states it. An unlabelled value is the legacy HBD field. */
export function dailyPayAsset (proposal) {
  const info = assetInfo(proposal?.daily_pay)
  return { amount: info.amount, symbol: info.symbol === 'HIVE' ? 'HIVE' : 'HBD' }
}

// Nominal HBD request. A HIVE-denominated proposal stays out of HBD sums.
export function dailyPayHbd (proposal) {
  const asset = dailyPayAsset(proposal)
  return asset.symbol === 'HBD' ? asset.amount : 0
}

/** HIVE the haircut converts a payout into, when the node exposes it. */
export function convertedHive (proposal) {
  const info = assetInfo(proposal?.converted_hive)
  return info.amount > 0 ? { amount: info.amount, symbol: 'HIVE' } : null
}

/**
 * The asset a proposal's payouts actually use. Under the DHF haircut the payout
 * is HIVE and the node reports the converted daily amount in `converted_hive`;
 * otherwise the daily request's own asset applies.
 */
export function payoutAsset (proposal) {
  return convertedHive(proposal) || dailyPayAsset(proposal)
}

/** Nominal request for the whole payment window, in the request's own asset. */
export function requestedTotal (proposal) {
  if (Number(proposal?.id) === 0) return { amount: 0, symbol: 'HBD' }
  const asset = dailyPayAsset(proposal)
  return { amount: asset.amount * daysTotal(proposal), symbol: asset.symbol }
}

/** Projected payment to date, in the payout asset. */
export function paidAsset (proposal, now = new Date()) {
  const asset = payoutAsset(proposal)
  return { amount: asset.amount * daysElapsed(proposal, now), symbol: asset.symbol }
}

/** Projected payment for the remaining window, in the payout asset. */
export function toPayAsset (proposal, now = new Date()) {
  const asset = payoutAsset(proposal)
  return { amount: asset.amount * daysRemaining(proposal, now), symbol: asset.symbol }
}

export function isStabilizerProposal (proposal) {
  return String(proposal?.receiver || '').toLowerCase() === STABILIZER_RECEIVER
}

/** Spam proposals can ask for ~1e15 HBD/day; never present those as real money. */
export function isOutlierProposal (proposal) {
  // The return proposal deliberately asks for the whole remaining budget; it is
  // a threshold, not a grant, so it is never an outlier.
  if (Number(proposal?.id) === 0) return false
  return dailyPayAsset(proposal).amount > MAX_PLAUSIBLE_DAILY_HBD
}

/** Nominal request for the whole payment window: daily rate × days. */
export function requestedHbd (proposal) {
  // The return proposal is the threshold, not a grant request.
  if (Number(proposal?.id) === 0) return 0
  return dailyPayHbd(proposal) * daysTotal(proposal)
}

function numericVotes (proposal) {
  const votes = Number(proposal?.total_votes)
  return Number.isFinite(votes) ? votes : 0
}

// Vote weight is stored as micro-VESTS. Convert to HP using the chain's
// total vesting shares/fund. Returns 0 until global props are loaded.
export function voteValueHp (proposal, globalProps) {
  const votes = numericVotes(proposal)
  if (!votes || !globalProps) return 0

  const totalVestingShares = assetAmount(globalProps.total_vesting_shares)
  const totalVestingFund = assetAmount(globalProps.total_vesting_fund_hive)
  if (!totalVestingShares || !totalVestingFund) return 0

  return vestsToHive(votes, totalVestingShares, totalVestingFund) / 1e6
}

function toTime (value) {
  if (!value) return null
  const parsed = dayjs.utc(value)
  return parsed.isValid() ? parsed.valueOf() : null
}

export function daysTotal (proposal) {
  const start = toTime(proposal?.start_date)
  const end = toTime(proposal?.end_date)
  if (start === null || end === null) return 0
  return Math.max(0, Math.ceil((end - start) / DAY_MS))
}

// Elapsed/remaining are derived from the same whole-day total so the two
// projections never add up to more than the requested duration.
export function daysElapsed (proposal, now = new Date()) {
  const total = daysTotal(proposal)
  const start = toTime(proposal?.start_date)
  const time = toTime(now)
  if (start === null || time === null || total === 0) return 0
  const elapsed = Math.floor((time - start) / DAY_MS)
  return Math.min(total, Math.max(0, elapsed))
}

export function daysRemaining (proposal, now = new Date()) {
  return daysTotal(proposal) - daysElapsed(proposal, now)
}

/** Whole days until an upcoming proposal's start; 0 once it has started. */
export function daysUntilStart (proposal, now = new Date()) {
  const start = toTime(proposal?.start_date)
  const time = toTime(now)
  if (start === null || time === null || start <= time) return 0
  return (start - time) / DAY_MS
}

export function paidHbd (proposal, now = new Date()) {
  return dailyPayHbd(proposal) * daysElapsed(proposal, now)
}

export function toPayHbd (proposal, now = new Date()) {
  return dailyPayHbd(proposal) * daysRemaining(proposal, now)
}

// The return proposal itself is the funding threshold, so treat it as part of
// the funded section. Normal proposals are funded when they gather at least as
// much stake as the return proposal.
export function isFunded (proposal, returnVotes) {
  if (Number(proposal?.id) === RETURN_PROPOSAL_ID) return true
  const threshold = Number(returnVotes)
  if (!Number.isFinite(threshold) || threshold <= 0) return false
  return numericVotes(proposal) >= threshold
}

export function proposalPhase (proposal, now = new Date()) {
  const status = String(proposal?.status || '').toLowerCase()
  const start = toTime(proposal?.start_date)
  const end = toTime(proposal?.end_date)
  const time = toTime(now)

  if (time === null) return 'active'
  if (status === 'expired' || (end !== null && time > end)) return 'expired'
  if (status === 'inactive' || (start !== null && time < start)) return 'upcoming'
  return 'active'
}

export function proposalStatus (proposal, returnVotes, now = new Date()) {
  if (Number(proposal?.id) === RETURN_PROPOSAL_ID) {
    return { label: t('proposals.returnProposal'), color: 'purple' }
  }
  const phase = proposalPhase(proposal, now)
  if (phase === 'expired') return { label: t('passkeyApprovals.statusExpired'), color: 'grey' }
  if (phase === 'upcoming') return { label: t('proposals.tabUpcoming'), color: 'blue' }
  return isFunded(proposal, returnVotes)
    ? { label: t('widgetGovernanceWatch.funded'), color: 'green' }
    : { label: t('queue.key.active.short'), color: 'orange' }
}

const SORT_KEYS = {
  votes: 'votes',
  daily: 'daily',
  daily_pay: 'daily',
  newest: 'newest',
  ending: 'ending',
  ending_soon: 'ending',
  request: 'request',
  requested: 'request',
  paid: 'paid'
}

export function sortProposals (proposals = [], sort = 'votes') {
  const key = SORT_KEYS[sort] || 'votes'
  return [...proposals].sort((a, b) => {
    // Spam requests stay visible but never outrank real proposals.
    const aOutlier = isOutlierProposal(a) ? 1 : 0
    const bOutlier = isOutlierProposal(b) ? 1 : 0
    if (aOutlier !== bOutlier) return aOutlier - bOutlier

    // The return proposal is a threshold, not a grant; keep it out of money
    // rankings even though its nominal daily pay is the whole budget.
    if (key === 'daily' || key === 'request' || key === 'paid') {
      const aReturn = Number(a?.id) === 0 ? 1 : 0
      const bReturn = Number(b?.id) === 0 ? 1 : 0
      if (aReturn !== bReturn) return aReturn - bReturn
    }

    if (key === 'daily') {
      const diff = dailyPayAsset(b).amount - dailyPayAsset(a).amount
      if (diff !== 0) return diff
      return numericVotes(b) - numericVotes(a)
    }
    if (key === 'request') {
      const diff = requestedTotal(b).amount - requestedTotal(a).amount
      if (diff !== 0) return diff
      return numericVotes(b) - numericVotes(a)
    }
    if (key === 'paid') {
      // HBD and HIVE amounts never add up; compare the HBD ledger first, then
      // use HIVE as the tiebreak so a haircut payout does not rank as zero.
      const aHbd = Number(a?._dhf?.paidHbd) || 0
      const bHbd = Number(b?._dhf?.paidHbd) || 0
      if (aHbd !== bHbd) return bHbd - aHbd
      const diff = (Number(b?._dhf?.paidHive) || 0) - (Number(a?._dhf?.paidHive) || 0)
      if (diff !== 0) return diff
      return numericVotes(b) - numericVotes(a)
    }
    if (key === 'newest') {
      const diff = (toTime(b?.start_date) || 0) - (toTime(a?.start_date) || 0)
      if (diff !== 0) return diff
      return numericVotes(b) - numericVotes(a)
    }
    if (key === 'ending') {
      const aPhase = proposalPhase(a)
      const bPhase = proposalPhase(b)
      const aExpired = aPhase === 'expired' ? 1 : 0
      const bExpired = bPhase === 'expired' ? 1 : 0
      if (aExpired !== bExpired) return aExpired - bExpired

      const aEnd = toTime(a?.end_date) || 0
      const bEnd = toTime(b?.end_date) || 0
      if (aEnd !== bEnd) return aExpired ? bEnd - aEnd : aEnd - bEnd
      return numericVotes(b) - numericVotes(a)
    }
    const diff = numericVotes(b) - numericVotes(a)
    if (diff !== 0) return diff
    return Number(a?.id || 0) - Number(b?.id || 0)
  })
}

export function filterProposals (proposals = [], { tab = 'all', search = '', votedIds = null, receiver = '', receiverSet = null, proposalIdSet = null, now = new Date() } = {}) {
  let filtered = proposals

  if (tab === 'active' || tab === 'upcoming' || tab === 'expired') {
    filtered = filtered.filter(proposal => proposalPhase(proposal, now) === tab)
  } else if (tab === 'voted') {
    if (!votedIds) return []
    const ids = votedIds instanceof Set ? votedIds : new Set(votedIds)
    filtered = filtered.filter(proposal => ids.has(Number(proposal?.id)))
  }

  const receiverQuery = String(receiver || '').trim().replace(/^@/, '').toLowerCase()
  if (receiverQuery) {
    filtered = filtered.filter(proposal => String(proposal?.receiver || '').toLowerCase() === receiverQuery)
  }
  if (receiverSet) {
    const allowed = receiverSet instanceof Set
      ? receiverSet
      : new Set((Array.isArray(receiverSet) ? receiverSet : []).map(name => String(name).toLowerCase()))
    filtered = filtered.filter(proposal => allowed.has(String(proposal?.receiver || '').toLowerCase()))
  }
  if (proposalIdSet) {
    const allowed = proposalIdSet instanceof Set
      ? proposalIdSet
      : new Set((Array.isArray(proposalIdSet) ? proposalIdSet : []).map(id => Number(id)))
    filtered = filtered.filter(proposal => allowed.has(Number(proposal?.id)))
  }

  const query = String(search || '').trim().toLowerCase()
  if (query) {
    filtered = filtered.filter(proposal => {
      return String(proposal?.subject || '').toLowerCase().includes(query) ||
        String(proposal?.creator || '').toLowerCase().includes(query) ||
        String(proposal?.receiver || '').toLowerCase().includes(query) ||
        String(proposal?.permlink || '').toLowerCase().includes(query) ||
        String(proposal?.id || '') === query
    })
  }

  return filtered
}

// Funding context for the stats strip. `globalProps` is accepted for symmetry
// with the other helpers; the fund balance comes from the `hive.fund` account
// and must be passed in options (it is not part of global props).
export function fundingSummary (proposals = [], _globalProps = null, options = {}) {
  const list = Array.isArray(proposals) ? proposals : []
  const opts = options && typeof options === 'object' ? options : {}
  const now = opts.now ? new Date(opts.now) : new Date()

  let returnVotes = Number(opts.returnVotes)
  if (!Number.isFinite(returnVotes) || returnVotes <= 0) {
    const returnProposal = list.find(proposal => Number(proposal?.id) === RETURN_PROPOSAL_ID)
    returnVotes = numericVotes(returnProposal)
  }

  // HBD and HIVE daily rates are tracked apart: the fund's budget and the
  // funding threshold are HBD concepts, and a haircut HIVE payout must not
  // inflate them.
  let dailyFunded = 0
  let dailyFundedHive = 0
  let hbdStabilizerDaily = 0
  let hbdStabilizerDailyHive = 0
  let activeCount = 0

  for (const proposal of list) {
    if (proposalPhase(proposal, now) !== 'active') continue
    activeCount += 1

    if (Number(proposal?.id) === RETURN_PROPOSAL_ID) continue

    const asset = dailyPayAsset(proposal)
    const hbd = asset.symbol === 'HBD' ? asset.amount : 0
    const hive = asset.symbol === 'HIVE' ? asset.amount : 0
    if (proposal?.receiver === STABILIZER_RECEIVER) {
      hbdStabilizerDaily += hbd
      hbdStabilizerDailyHive += hive
      continue
    }
    if (isFunded(proposal, returnVotes)) {
      dailyFunded += hbd
      dailyFundedHive += hive
    }
  }

  const totalBudget = assetAmount(opts.fundHbdBalance ?? opts.fundBalance ?? 0)

  return {
    dailyFunded,
    dailyFundedHive,
    hbdStabilizerDaily,
    hbdStabilizerDailyHive,
    maxDailyBudget: totalBudget / 100,
    totalBudget,
    returnVotes,
    activeCount
  }
}

function numberFormatter (digits) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits })
}

const FORMAT_0 = numberFormatter(0)
const FORMAT_1 = numberFormatter(1)
const FORMAT_2 = numberFormatter(2)
const FORMAT_3 = numberFormatter(3)

export function formatProposalNumber (value, maximumFractionDigits = 2) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  const digits = Math.min(3, Math.max(0, Number(maximumFractionDigits) || 0))
  const formatter = digits === 0 ? FORMAT_0 : digits === 1 ? FORMAT_1 : digits === 2 ? FORMAT_2 : FORMAT_3
  return formatter.format(number)
}

export function formatHbd (value) {
  return formatProposalNumber(value, 2)
}

/** `{ amount, symbol }` as display text, keeping the ticker that came from the chain. */
export function formatAsset (asset, maximumFractionDigits = 2) {
  const amount = Number(asset?.amount)
  const symbol = asset?.symbol || ''
  return formatProposalNumber(Number.isFinite(amount) ? amount : 0, maximumFractionDigits) +
    (symbol ? ' ' + symbol : '')
}

export function formatHp (value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  return formatProposalNumber(number, Math.abs(number) >= 100 ? 0 : 2)
}

// ---------------------------------------------------------------------------
// API wrappers
// ---------------------------------------------------------------------------


// Proposal votes are an active-authority operation (`update_proposal_votes`
// declares get_required_active_authorities in Hive core). Centralise the queue
// item so both the list and detail pages cannot accidentally use posting.
export function proposalVoteQueueItem (username, proposalId, approve) {
  return [
    username,
    'active',
    ['update_proposal_votes', {
      voter: username,
      proposal_ids: [Number(proposalId)],
      approve: Boolean(approve),
      extensions: []
    }]
  ]
}

/** Refresh the expiry for every currently approved proposal in one operation. */
export function proposalVotesRefreshQueueItem (username, proposalIds) {
  const ids = [...new Set((Array.isArray(proposalIds) ? proposalIds : [])
    .map(Number)
    .filter(Number.isInteger))]
  if (!ids.length) return null
  return [
    username,
    'active',
    ['update_proposal_votes', {
      voter: username,
      proposal_ids: ids,
      approve: true,
      extensions: []
    }]
  ]
}

export async function listProposals (options = {}) {
  const {
    limit = 1000,
    order = 'by_total_votes',
    orderDirection = 'descending',
    status = 'all',
    force = false
  } = options

  return loadCached('proposals:list:' + [limit, order, orderDirection, status].join(':'), async () => {
    const response = await hive.api.callAsync('database_api.list_proposals', {
      start: ['-1'],
      limit,
      order,
      order_direction: orderDirection,
      status
    })
    return response?.proposals || []
  }, { ttl: 60 * 1000, force })
}

export async function findProposal (id) {
  const proposalId = Number(id)
  if (!Number.isInteger(proposalId) || proposalId < 0) return null

  const response = await hive.api.callAsync('database_api.find_proposals', {
    proposal_ids: [proposalId]
  })
  return response?.proposals?.[0] || null
}

export async function listProposalVotes (id, options = {}) {
  const proposalId = Number(id)
  if (!Number.isInteger(proposalId) || proposalId < 0) return []

  const { limit = 1000, startVoter = '' } = options
  const start = startVoter ? [proposalId, String(startVoter)] : [proposalId]
  const response = await hive.api.callAsync('database_api.list_proposal_votes', {
    start,
    limit,
    order: 'by_proposal_voter',
    order_direction: 'ascending',
    status: 'all'
  })
  // `list_proposal_votes` paginates past the requested proposal. Keep only the
  // rows for this proposal instead of attributing the next proposals' voters.
  return (response?.proposal_votes || []).filter(vote => {
    const voteId = Number(vote?.proposal?.id ?? vote?.proposal?.proposal_id)
    return voteId === proposalId
  })
}

// Returns a Set of proposal ids the account has voted for (up to 1000, which
// covers every current proposal). The endpoint paginates past the requested
// voter, so rows for other voters are filtered out.
export async function getVoterVoteIds (username, options = {}) {
  if (!username) return new Set()

  const { limit = 1000 } = options
  const response = await hive.api.callAsync('database_api.list_proposal_votes', {
    start: [username],
    limit,
    order: 'by_voter_proposal',
    order_direction: 'ascending',
    status: 'all'
  })

  const target = String(username).trim().replace(/^@/, '').toLowerCase()
  const ids = new Set()
  const votes = response?.proposal_votes || []
  votes.forEach(vote => {
    if (String(vote?.voter || '').trim().replace(/^@/, '').toLowerCase() !== target) return
    const id = Number(vote?.proposal?.id ?? vote?.proposal?.proposal_id)
    if (Number.isInteger(id)) ids.add(id)
  })
  return ids
}

export async function getProposalPost (author, permlink, observer) {
  if (!author || !permlink) return null
  const params = { author, permlink }
  if (observer) params.observer = observer
  return hive.api.callAsync('bridge.get_post', params)
}
