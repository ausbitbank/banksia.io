// Vote breakdown helpers.
//
// Condenser, bridge and cached/snapshot reads all describe votes slightly
// differently: `rshares`/`percent` may be numbers or numeric strings, an
// entry may be missing fields, and a partially hydrated post may have no
// `active_votes` at all. The votes dialog must render whatever it is given
// without throwing, so normalise the list once and derive everything from it.
import { parseAmount } from './witness/witnesses'
import { medianPrice } from './network'

const PAYOUT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

function finiteNumber (value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** Coerce one raw vote row into the shape the dialog renders. */
export function normalizeVote (vote) {
  if (!vote || typeof vote !== 'object') return null
  const voter = typeof vote.voter === 'string' ? vote.voter.trim() : ''
  if (!voter) return null

  const rshares = finiteNumber(vote.rshares)
  const percent = finiteNumber(vote.percent)
  const reputation = finiteNumber(vote.reputation)
  return {
    voter,
    rshares: rshares ?? 0,
    percent: percent ?? null,
    reputation: reputation ?? null,
    time: typeof vote.time === 'string' ? vote.time : ''
  }
}

/** Normalise a vote list, dropping entries that cannot be rendered. */
export function normalizeVotes (votes) {
  if (!Array.isArray(votes)) return []
  return votes.map(normalizeVote).filter(Boolean)
}

/** The post's pending and paid HBD totals, in HBD. */
export function postPayoutInfo (post) {
  if (!post || typeof post !== 'object') {
    return { pendingHbd: 0, paidHbd: 0, totalHbd: 0, paid: false }
  }
  const pendingHbd = parseAmount(post.pending_payout_value)
  const paidHbd = parseAmount(post.total_payout_value) + parseAmount(post.curator_payout_value)
  return {
    pendingHbd,
    paidHbd,
    totalHbd: paidHbd > 0 ? paidHbd : pendingHbd,
    paid: paidHbd > 0
  }
}

/** HIVE value of a signed rshares amount from the post reward fund. */
export function rsharesToHive (rshares, rewardFund) {
  const claims = finiteNumber(rshares)
  const recentClaims = parseAmount(rewardFund?.recent_claims)
  const rewardBalance = parseAmount(rewardFund?.reward_balance)
  if (claims === null || !recentClaims || !rewardBalance) return null
  return (claims / recentClaims) * rewardBalance
}

function parseTimeMs (value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1e12 ? value * 1000 : value
  }
  if (typeof value !== 'string') return 0
  const text = value.trim()
  if (!text) return 0
  const withZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z'
  const time = Date.parse(withZone)
  return Number.isFinite(time) ? time : 0
}

function postCashoutMs (post, paid) {
  const created = parseTimeMs(post?.created)
  if (paid) return created ? created + PAYOUT_WINDOW_MS : 0
  for (const candidate of [post?.cashout_time, post?.payout_at]) {
    const time = parseTimeMs(candidate)
    if (time > 0 && (!created || time > created)) return time
  }
  return created ? created + PAYOUT_WINDOW_MS : 0
}

function isAfterPayout (vote, cashoutMs) {
  if (!cashoutMs) return false
  const time = parseTimeMs(vote?.time)
  return time > 0 && time > cashoutMs
}

// Paid posts often clear net_rshares while keeping the vote list, so recover
// the pre-payout net from the votes themselves. Post-payout votes are signals
// and must not skew the share denominator.
function postNetRshares (post, votes, cashoutMs) {
  const net = finiteNumber(post?.net_rshares)
  if (net && net > 0) return net
  let sum = 0
  for (const vote of votes) {
    if (isAfterPayout(vote, cashoutMs)) continue
    sum += finiteNumber(vote?.rshares) || 0
  }
  return sum > 0 ? sum : 0
}

/**
 * Attach signed HIVE/USD/HBD values to each normalised vote row.
 *
 * When the post payout and net rshares are known, each vote's value is its
 * exact share of that payout (HBD, treated as $1). Otherwise it is estimated
 * from the vote's rshares and the post reward fund. Votes cast after the
 * payout window are marked as signals because they did not move the payout.
 */
export function priceVotes (votes, { post = null, rewardFund = null, medianHistory = null } = {}) {
  const rows = Array.isArray(votes) ? votes : []
  const payout = postPayoutInfo(post)
  const hiveUsd = medianPrice(medianHistory).hiveUsd || 0
  const cashoutMs = postCashoutMs(post, payout.paid)
  const net = postNetRshares(post, rows, cashoutMs)
  const exact = payout.totalHbd > 0 && net > 0

  return rows.map(vote => {
    const rshares = finiteNumber(vote?.rshares)
    const base = {
      ...vote,
      valueHive: null,
      valueUsd: null,
      valueHbd: null,
      valueSource: 'none',
      valueSort: rshares || 0
    }
    if (exact && isAfterPayout(vote, cashoutMs)) {
      return { ...base, valueSource: 'signal' }
    }
    if (!rshares) return base
    if (exact) {
      const valueHbd = payout.totalHbd * (rshares || 0) / net
      return {
        ...base,
        valueHbd,
        valueUsd: valueHbd,
        valueHive: hiveUsd > 0 ? valueHbd / hiveUsd : null,
        valueSource: 'post'
      }
    }
    const valueHive = rshares === null ? null : rsharesToHive(rshares, rewardFund)
    if (valueHive === null) return base
    return {
      ...base,
      valueHive,
      valueUsd: hiveUsd > 0 ? valueHive * hiveUsd : null,
      valueSource: 'estimate'
    }
  })
}

/** Sum the known HIVE and USD values across a list of priced vote rows. */
export function sumVoteValues (votes) {
  const rows = Array.isArray(votes) ? votes : []
  let hive = 0
  let usd = 0
  let hiveCount = 0
  let usdCount = 0
  for (const vote of rows) {
    const voteHive = finiteNumber(vote?.valueHive)
    const voteUsd = finiteNumber(vote?.valueUsd)
    if (voteHive !== null) {
      hive += voteHive
      hiveCount += 1
    }
    if (voteUsd !== null) {
      usd += voteUsd
      usdCount += 1
    }
  }
  return {
    hive: hiveCount ? hive : null,
    usd: usdCount ? usd : null,
    count: Math.max(hiveCount, usdCount)
  }
}
