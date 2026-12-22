// Delegation stress-test preview and inbound resilience summary.
//
// The dialog previews the effect of one explicit delegation change using the
// same chain rules as `availableDelegationVests` and the witness vote
// calculator. The resilience summary shows how concentrated an account's
// effective HP is on its largest inbound delegators. Nothing here queues or
// broadcasts a delegation.

import {
  availableDelegationVests,
  delegationVests,
  hpToDelegationVests,
  summarizeDelegations
} from './delegations'
import {
  accountEffectiveVests,
  MAX_WITNESS_VOTES,
  parseAmount,
  vestsToHp
} from './witness/witnesses'

function normName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function hpReady (globalProps) {
  return Boolean(
    parseAmount(globalProps?.total_vesting_shares) > 0 &&
    parseAmount(globalProps?.total_vesting_fund_hive) > 0
  )
}

function votingWeightFor (hp, account, globalProps) {
  const networkHp = parseAmount(globalProps?.total_vesting_fund_hive)
  const votesUsed = Array.isArray(account?.witness_votes) ? account.witness_votes.length : 0
  return {
    hp,
    networkHp,
    percent: networkHp > 0 ? (hp / networkHp) * 100 : 0,
    votesUsed,
    votesLeft: Math.max(0, MAX_WITNESS_VOTES - votesUsed)
  }
}

/**
 * Preview one delegation change: before/after effective HP, available
 * delegation room and voting weight. `amountHp` of zero removes the current
 * delegation to `to` when one exists.
 */
export function delegationStressPreview ({
  account = null,
  globalProps = null,
  outgoing = [],
  to = '',
  amountHp = 0,
  nowSeconds = Math.floor(Date.now() / 1000)
} = {}) {
  if (!account) {
    return {
      available: false,
      reason: 'Account data is unavailable.'
    }
  }
  const delegatee = normName(to)
  const current = delegatee
    ? (Array.isArray(outgoing) ? outgoing : []).find(row => normName(row?.delegatee) === delegatee) || null
    : null
  const currentVests = current ? delegationVests(current) : 0
  const ready = hpReady(globalProps)
  const amount = Math.max(0, Number(amountHp) || 0)
  const requestedVests = ready ? parseAmount(hpToDelegationVests(amount, globalProps)) : 0
  const deltaVests = requestedVests - currentVests
  const effectiveBeforeVests = accountEffectiveVests(account)
  const effectiveAfterVests = Math.max(0, effectiveBeforeVests - deltaVests)
  const availableBeforeVests = availableDelegationVests(account, nowSeconds)
  const availableAfterVests = Math.max(0, availableBeforeVests - deltaVests)
  const maxVests = availableBeforeVests + currentVests
  const exceedsRoom = ready && requestedVests > maxVests + 1e-6
  const effectiveHpBefore = vestsToHp(effectiveBeforeVests, globalProps)
  const effectiveHpAfter = vestsToHp(effectiveAfterVests, globalProps)
  const roomBeforeHp = vestsToHp(availableBeforeVests, globalProps)
  const roomAfterHp = vestsToHp(availableAfterVests, globalProps)
  const beforeWeight = votingWeightFor(effectiveHpBefore, account, globalProps)
  const afterWeight = votingWeightFor(effectiveHpAfter, account, globalProps)

  return {
    available: true,
    reason: '',
    ready,
    to: delegatee,
    currentDelegation: Boolean(current),
    currentVests,
    currentHp: vestsToHp(currentVests, globalProps),
    requestedVests,
    requestedHp: vestsToHp(requestedVests, globalProps),
    deltaVests,
    exceedsRoom,
    effectiveVestsBefore: effectiveBeforeVests,
    effectiveVestsAfter: effectiveAfterVests,
    effectiveHpBefore,
    effectiveHpAfter,
    effectiveHpDelta: effectiveHpAfter - effectiveHpBefore,
    roomVestsBefore: availableBeforeVests,
    roomVestsAfter: availableAfterVests,
    roomHpBefore: roomBeforeHp,
    roomHpAfter: roomAfterHp,
    roomHpDelta: roomAfterHp - roomBeforeHp,
    maxHp: vestsToHp(maxVests, globalProps),
    votingWeight: {
      before: beforeWeight,
      after: afterWeight,
      hpDelta: afterWeight.hp - beforeWeight.hp,
      percentDelta: afterWeight.percent - beforeWeight.percent
    }
  }
}

/**
 * Summarise how dependent an account's effective HP is on its largest inbound
 * delegators, and what remains if the top delegators leave.
 */
export function delegationResilience ({
  account = null,
  inbound = [],
  globalProps = null
} = {}) {
  const summary = summarizeDelegations([], inbound, globalProps, account)
  const rows = summary.inbound
  const effectiveVests = accountEffectiveVests(account)
  const effectiveHp = vestsToHp(effectiveVests, globalProps)
  const inboundVests = rows.reduce((sum, row) => sum + row.vests, 0)
  const inboundHp = vestsToHp(inboundVests, globalProps)
  const top1 = rows[0] || null
  const top3 = rows.slice(0, 3)
  const top1Vests = top1?.vests || 0
  const top3Vests = top3.reduce((sum, row) => sum + row.vests, 0)
  const effectiveDenominator = effectiveVests > 0 ? effectiveVests : 0
  const top1Share = effectiveDenominator > 0 ? Math.min(1, top1Vests / effectiveDenominator) : 0
  const top3Share = effectiveDenominator > 0 ? Math.min(1, top3Vests / effectiveDenominator) : 0
  const inboundShare = effectiveDenominator > 0 ? Math.min(1, inboundVests / effectiveDenominator) : 0
  const withoutTop1Vests = Math.max(0, effectiveVests - top1Vests)
  const withoutTop3Vests = Math.max(0, effectiveVests - top3Vests)
  const withoutTop1Hp = vestsToHp(withoutTop1Vests, globalProps)
  const withoutTop3Hp = vestsToHp(withoutTop3Vests, globalProps)
  const withoutTop1Weight = votingWeightFor(withoutTop1Hp, account, globalProps)
  const withoutTop3Weight = votingWeightFor(withoutTop3Hp, account, globalProps)

  let level = 'none'
  if (rows.length > 0 && effectiveVests > 0) {
    if (top1Share >= 0.5 || top3Share >= 0.75) level = 'high'
    else if (top1Share >= 0.25 || top3Share >= 0.5) level = 'medium'
    else level = 'low'
  }

  const warnings = []
  if (level === 'high' && top1) {
    warnings.push('High dependency: top inbound delegator @' + top1.delegator + ' supplies ' +
      Math.round(top1Share * 100) + '% of effective HP. Losing them leaves ' +
      Math.round((effectiveHp > 0 ? withoutTop1Hp / effectiveHp : 0) * 100) + '% of effective HP.')
  } else if (level === 'medium') {
    warnings.push('Moderate dependency: the top inbound delegators supply ' +
      Math.round(top3Share * 100) + '% of effective HP.')
  }
  if (rows.length > 3 && top1 && top1Share >= 0.25) {
    warnings.push('Top 3 delegators account for ' + Math.round(top3Share * 100) + '% of effective HP.')
  }

  return {
    available: Boolean(account),
    hasInbound: rows.length > 0,
    effectiveHp,
    inboundHp,
    inboundShare,
    inboundCount: rows.length,
    top1,
    top3,
    top1Share,
    top3Share,
    withoutTop1Hp,
    withoutTop3Hp,
    withoutTop1Share: effectiveHp > 0 ? withoutTop1Hp / effectiveHp : 0,
    withoutTop3Share: effectiveHp > 0 ? withoutTop3Hp / effectiveHp : 0,
    votingWeight: {
      current: votingWeightFor(effectiveHp, account, globalProps),
      withoutTop1: withoutTop1Weight,
      withoutTop3: withoutTop3Weight
    },
    level,
    warnings,
    summary
  }
}
