// Pure curation-reward analysis shared by the upvotes page and the wallet.
//
// `curation_reward` is a virtual operation paid in VESTS when a post pays out.
// The history row names the curator, the rewarded post and the VESTS earned.
// Pending estimates use the post's current pending payout and the voter's
// share of its active votes. They are explicitly approximate: beneficiaries,
// the reward curve and later votes all change the final payout.

import { accountEffectiveVests, parseAmount, vestsToHp } from './witnesses'

const DAY_MS = 24 * 60 * 60 * 1000

/** Curators receive half of a post's payout under the linear reward curve. */
export const CURATION_SHARE = 0.5

/** Hive pays a post out seven days after it is created. */
const PAYOUT_WINDOW_MS = 7 * DAY_MS

function round (value, digits = 6) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = Math.pow(10, digits)
  return Math.round(number * factor) / factor
}

/** Chain timestamps ("2026-11-18T10:00:00") are UTC even without a suffix. */
function timestamp (value) {
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

function historyTransaction (entry) {
  // `get_account_history` rows are `[index, transaction]`; accept a bare
  // transaction too so fixtures and alternate nodes both work.
  return Array.isArray(entry) ? entry[1] : entry
}

function historyOperation (entry) {
  const transaction = historyTransaction(entry)
  if (!transaction || !Array.isArray(transaction.op)) return null
  const [type, data] = transaction.op
  if (typeof type !== 'string' || !type) return null
  return {
    type,
    data: data && typeof data === 'object' ? data : {},
    timestamp: timestamp(transaction.timestamp)
  }
}

/**
 * One `curation_reward` history row as a plain object.
 *
 * Hive names the rewarded post with `author`/`permlink`. Some fixtures and
 * alternate nodes use `comment_author`/`comment_permlink`, so both shapes are
 * accepted. Returns `null` for any other operation or a row missing the
 * rewarded post, so callers can map a mixed history without branching.
 */
export function normalizeCurationReward (entry, { globalProps = null, hiveUsd = 0 } = {}) {
  const transaction = historyTransaction(entry)
  const op = historyOperation(entry)
  if (!op || op.type !== 'curation_reward') return null

  const data = op.data
  const author = String(data.author || data.comment_author || '').trim().toLowerCase()
  const permlink = String(data.permlink || data.comment_permlink || '').trim()
  if (!author || !permlink) return null

  const rewardVests = parseAmount(data.reward)
  const rewardHp = vestsToHp(rewardVests, globalProps)
  const rate = Number(hiveUsd) > 0 ? Number(hiveUsd) : 0

  return {
    index: Array.isArray(entry) ? Number(entry[0]) : Number(transaction?.index ?? 0) || null,
    curator: String(data.curator || '').trim().toLowerCase(),
    author,
    permlink,
    target: author + '/' + permlink,
    rewardVests: round(rewardVests),
    rewardHp: round(rewardHp),
    rewardUsd: round(rewardHp * rate),
    timestamp: op.timestamp,
    trxId: transaction?.trx_id || '',
    block: transaction?.block ?? null
  }
}

/** Totals for a list of already-normalized curation rewards. */
export function summarizeCurationRewards (rewards, { hiveUsd = 0 } = {}) {
  const rows = Array.isArray(rewards) ? rewards.filter(Boolean) : []
  const rate = Number(hiveUsd) > 0 ? Number(hiveUsd) : 0
  const targets = new Set()
  let rewardVests = 0
  let rewardHp = 0
  let rewardUsd = 0

  for (const row of rows) {
    rewardVests += Number(row.rewardVests) || 0
    rewardHp += Number(row.rewardHp) || 0
    rewardUsd += Number(row.rewardUsd) || (Number(row.rewardHp) || 0) * rate
    if (row.target) targets.add(row.target)
  }

  return {
    count: rows.length,
    posts: targets.size,
    rewardVests: round(rewardVests),
    rewardHp: round(rewardHp),
    rewardUsd: round(rewardUsd)
  }
}

/**
 * Whether a post is still inside its payout window.
 *
 * A paid-out post has `is_paidout: true`; a post with a positive
 * `pending_payout_value` has not paid yet. Posts without either field are
 * treated as not pending rather than guessed.
 */
export function isPendingPost (post) {
  if (!post) return false
  if (post.is_paidout === true || post.is_paidout === 'true') return false
  if (post.is_paidout === false || post.is_paidout === 'false') return true
  return parseAmount(post.pending_payout_value) > 0
}

/**
 * Estimate the curation reward for one still-maturing post.
 *
 * The estimate is the post's pending payout times the curator's share of the
 * active rshares times the curator split. When the post has no usable rshares
 * the caller can pass the history vote row and its estimated vote value is used
 * instead, capped at the pending payout. Every branch is approximate and the
 * result is labelled that way in the UI.
 */
export function estimatePendingCuration (post, {
  username = '',
  hiveUsd = 0,
  now = Date.now(),
  vote = null
} = {}) {
  if (!isPendingPost(post)) return null
  const pendingHbd = parseAmount(post.pending_payout_value)
  if (!(pendingHbd > 0)) return null

  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const created = timestamp(post.created)
  // A positive pending payout older than the payout window is stale data, not a
  // vote that is still maturing.
  if (created && created + PAYOUT_WINDOW_MS < nowMs) return null

  const voter = String(username || '').trim().toLowerCase()
  const votes = Array.isArray(post.active_votes) ? post.active_votes : []
  let ownRshares = 0
  let totalRshares = 0
  for (const active of votes) {
    const rshares = Number(active?.rshares)
    if (!Number.isFinite(rshares) || rshares <= 0) continue
    totalRshares += rshares
    if (String(active?.voter || '').trim().toLowerCase() === voter) ownRshares += rshares
  }

  let share = totalRshares > 0 ? ownRshares / totalRshares : 0
  let estimateUsd = pendingHbd * CURATION_SHARE * share

  // History vote rows have no rshares; use their estimated dollar value as a
  // fallback. The vote value is the full payout contribution, so only the
  // curator half is ours.
  if (!(estimateUsd > 0) && vote) {
    const voteUsd = Math.abs(Number(vote.valueUsd ?? vote.impactUsd) || 0)
    if (voteUsd > 0) {
      estimateUsd = Math.min(voteUsd, pendingHbd) * CURATION_SHARE
      share = pendingHbd > 0 ? Math.min(voteUsd, pendingHbd) / pendingHbd : 0
    }
  }

  if (!(estimateUsd > 0)) return null

  const rate = Number(hiveUsd) > 0 ? Number(hiveUsd) : 0
  return {
    pendingHbd: round(pendingHbd),
    share: round(share),
    estimateUsd: round(estimateUsd),
    estimateHp: round(rate > 0 ? estimateUsd / rate : 0),
    ownRshares,
    totalRshares
  }
}

/**
 * Daily buckets for finalized curation rewards.
 *
 * Missing days are filled with zeroes so the chart keeps a stable width.
 * Rewards outside the requested window are ignored.
 */
export function buildCurationTimeline (rewards, { days = 30, now = Date.now() } = {}) {
  const requested = Number(days)
  const span = Number.isFinite(requested) && requested > 0 ? Math.min(365, Math.floor(requested)) : 30
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const end = Date.UTC(
    new Date(nowMs).getUTCFullYear(),
    new Date(nowMs).getUTCMonth(),
    new Date(nowMs).getUTCDate()
  )
  const buckets = new Map()
  for (let offset = span - 1; offset >= 0; offset -= 1) {
    const date = new Date(end - offset * DAY_MS).toISOString().slice(0, 10)
    buckets.set(date, { date, hp: 0, usd: 0, count: 0 })
  }

  for (const row of Array.isArray(rewards) ? rewards : []) {
    if (!row || !row.timestamp) continue
    const date = new Date(row.timestamp).toISOString().slice(0, 10)
    const bucket = buckets.get(date)
    if (!bucket) continue
    bucket.hp += Number(row.rewardHp) || 0
    bucket.usd += Number(row.rewardUsd) || 0
    bucket.count += 1
  }

  const list = [...buckets.values()].map(bucket => ({
    ...bucket,
    hp: round(bucket.hp),
    usd: round(bucket.usd)
  }))
  return {
    buckets: list,
    maxHp: list.reduce((max, bucket) => Math.max(max, bucket.hp), 0),
    totalHp: round(list.reduce((sum, bucket) => sum + bucket.hp, 0)),
    totalUsd: round(list.reduce((sum, bucket) => sum + bucket.usd, 0)),
    totalCount: list.reduce((sum, bucket) => sum + bucket.count, 0)
  }
}

/**
 * Combine finalized curation rewards with estimates for upvotes that are still
 * maturing.
 *
 * `rewards` is raw history, `votes` is the upvote rows loaded by the votes page
 * (or one page of vote history in the wallet), `targetPosts` is the map of
 * author/permlink to post records, and `account` supplies the effective HP for
 * the annualised estimate.
 */
export function buildCurationTracker ({
  rewards = [],
  votes = [],
  targetPosts = {},
  globalProps = null,
  hiveUsd = 0,
  account = null,
  now = Date.now(),
  windowDays = 30
} = {}) {
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const requestedDays = Number(windowDays)
  const days = Number.isFinite(requestedDays) && requestedDays > 0 ? requestedDays : 30
  const cutoff = nowMs - days * DAY_MS
  const rate = Number(hiveUsd) > 0 ? Number(hiveUsd) : 0
  const curator = String(account?.name || '').trim().toLowerCase()

  const normalized = (Array.isArray(rewards) ? rewards : [])
    .map(entry => normalizeCurationReward(entry, { globalProps, hiveUsd: rate }))
    .filter(row => row && row.timestamp && row.timestamp >= cutoff)
    .sort((a, b) => b.timestamp - a.timestamp || (Number(b.index) || 0) - (Number(a.index) || 0))

  const finalized = summarizeCurationRewards(normalized, { hiveUsd: rate })

  const finalizedByTarget = new Map()
  for (const row of normalized) {
    const current = finalizedByTarget.get(row.target)
    if (!current) {
      finalizedByTarget.set(row.target, { ...row, count: 1 })
      continue
    }
    current.rewardVests = round(current.rewardVests + row.rewardVests)
    current.rewardHp = round(current.rewardHp + row.rewardHp)
    current.rewardUsd = round(current.rewardUsd + row.rewardUsd)
    current.count += 1
    if (row.timestamp > current.timestamp) current.timestamp = row.timestamp
  }

  const votesByTarget = new Map()
  const candidateTargets = new Set()
  const payoutCutoff = nowMs - PAYOUT_WINDOW_MS
  for (const vote of Array.isArray(votes) ? votes : []) {
    const target = vote?.target || (vote?.author && vote?.permlink ? vote.author + '/' + vote.permlink : '')
    if (!target) continue
    if (!votesByTarget.has(target)) votesByTarget.set(target, [])
    votesByTarget.get(target).push(vote)
    if (finalizedByTarget.has(target)) continue
    const time = Number(vote?.time) || 0
    // A vote without a timestamp cannot be placed in the payout window, so keep
    // it as a candidate rather than hiding a possible pending reward.
    if (!time || time >= payoutCutoff) candidateTargets.add(target)
  }

  const pendingRows = []
  for (const [target, targetVotes] of votesByTarget) {
    if (finalizedByTarget.has(target)) continue
    const post = targetPosts?.[target]
    if (!post) continue
    const estimate = estimatePendingCuration(post, {
      username: curator || targetVotes[0]?.voter,
      hiveUsd: rate,
      now: nowMs,
      vote: targetVotes[0]
    })
    if (!estimate) continue
    const [author, permlink] = target.split('/')
    pendingRows.push({
      target,
      author,
      permlink,
      title: String(post.title || target),
      created: post.created || null,
      timestamp: timestamp(post.created),
      votes: targetVotes.length,
      ...estimate
    })
  }

  pendingRows.sort((a, b) => b.estimateHp - a.estimateHp || b.estimateUsd - a.estimateUsd)

  const pending = {
    count: pendingRows.length,
    posts: pendingRows.length,
    // Maturing targets the caller's vote page covers, and how many of them the
    // caller actually hydrated for an estimate. When `sampled < candidates` the
    // pending total is a sample, not the full payout window.
    candidates: candidateTargets.size,
    sampled: pendingRows.length,
    complete: pendingRows.length >= candidateTargets.size,
    pendingHbd: round(pendingRows.reduce((sum, row) => sum + row.pendingHbd, 0)),
    estimateHp: round(pendingRows.reduce((sum, row) => sum + row.estimateHp, 0)),
    estimateUsd: round(pendingRows.reduce((sum, row) => sum + row.estimateUsd, 0)),
    rows: pendingRows
  }

  const finalizedPosts = [...finalizedByTarget.values()].map(row => ({
    target: row.target,
    author: row.author,
    permlink: row.permlink,
    title: String(targetPosts?.[row.target]?.title || row.target),
    time: row.timestamp,
    rewardHp: row.rewardHp,
    rewardUsd: row.rewardUsd,
    count: row.count,
    pending: false
  }))
  const pendingPosts = pendingRows.map(row => ({
    target: row.target,
    author: row.author,
    permlink: row.permlink,
    title: row.title,
    time: row.timestamp,
    rewardHp: row.estimateHp,
    rewardUsd: row.estimateUsd,
    count: row.votes,
    pending: true
  }))
  const sortValue = row => (row.rewardUsd > 0 ? row.rewardUsd : row.rewardHp)
  const topPosts = [...finalizedPosts, ...pendingPosts]
    .sort((a, b) => sortValue(b) - sortValue(a) || (b.time || 0) - (a.time || 0))

  const effectiveHp = vestsToHp(accountEffectiveVests(account), globalProps)
  const apr = effectiveHp > 0 && finalized.rewardHp > 0
    ? round((finalized.rewardHp * (365 / days) / effectiveHp) * 100, 2)
    : null

  return {
    windowDays: days,
    rewards: normalized,
    finalized,
    pending,
    totalHp: round(finalized.rewardHp + pending.estimateHp),
    totalUsd: round(finalized.rewardUsd + pending.estimateUsd),
    topPosts,
    timeline: buildCurationTimeline(normalized, { days, now: nowMs }),
    apr,
    aprLabel: apr === null ? '' : '~' + apr.toFixed(1) + '% APR (estimate)',
    hasData: Boolean(normalized.length || pendingRows.length)
  }
}
