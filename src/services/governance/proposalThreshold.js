// Pure helper for the DHF proposal threshold-gap panel.
//
// Normal proposals are funded when their approval stake matches the return
// proposal's stake. The page already shows support HP; this helper adds the
// gap in HP and, when an account is signed in, what adding or removing that
// account's vote would do.

import { voteValueHp } from '../proposals'
import { accountVoteWeight, parseAmount } from '../witness/witnesses'

function numericVotes (proposal) {
  const value = Number(proposal?.total_votes)
  return Number.isFinite(value) ? value : 0
}

function hpReady (globalProps) {
  return Boolean(
    parseAmount(globalProps?.total_vesting_shares) > 0 &&
    parseAmount(globalProps?.total_vesting_fund_hive) > 0
  )
}

function effectFor ({ supportHp, thresholdHp, gapHp, voteWeightHp, voted, account, proxy }) {
  if (!account) return { available: false, reason: 'signed-out' }
  if (proxy) return { available: false, reason: 'proxy', proxy }
  if (!Number.isFinite(voteWeightHp) || voteWeightHp <= 0) {
    return { available: false, reason: 'zero-weight', voteWeightHp: 0 }
  }
  const delta = voted ? -voteWeightHp : voteWeightHp
  const supportAfterHp = Math.max(0, supportHp + delta)
  const gapAfterHp = Math.max(0, thresholdHp - supportAfterHp)
  const fundedBefore = thresholdHp > 0 ? supportHp >= thresholdHp : false
  const fundedAfter = thresholdHp > 0 ? supportAfterHp >= thresholdHp : false
  return {
    available: true,
    reason: '',
    voted,
    direction: voted ? 'remove' : 'add',
    voteWeightHp,
    supportAfterHp,
    gapAfterHp,
    gapChangeHp: gapHp - gapAfterHp,
    fundedBefore,
    fundedAfter,
    crossesThreshold: !voted && !fundedBefore && fundedAfter,
    dropsBelowThreshold: voted && fundedBefore && !fundedAfter
  }
}

/**
 * Build the threshold snapshot for one proposal.
 *
 * The return proposal itself is the threshold, so its gap is always zero and
 * no funding comparison applies.
 */
export function proposalThresholdSnapshot ({
  proposal = null,
  returnVotes = 0,
  globalProps = null,
  account = null,
  voted = false
} = {}) {
  if (!proposal) return null
  const id = Number(proposal.id)
  const isReturnProposal = id === 0
  const supportVotes = numericVotes(proposal)
  const thresholdVotes = isReturnProposal ? supportVotes : Math.max(0, Number(returnVotes) || 0)
  const ready = hpReady(globalProps)
  const supportHp = ready ? voteValueHp(proposal, globalProps) : 0
  const thresholdHp = ready ? voteValueHp({ total_votes: thresholdVotes }, globalProps) : 0
  const thresholdAvailable = isReturnProposal || thresholdVotes > 0
  const gapHp = isReturnProposal ? 0 : Math.max(0, thresholdHp - supportHp)
  const gapVotes = isReturnProposal ? 0 : Math.max(0, thresholdVotes - supportVotes)
  const funded = isReturnProposal ? true : thresholdVotes > 0 && supportVotes >= thresholdVotes
  const supportPercent = !isReturnProposal && thresholdHp > 0
    ? Math.max(0, (supportHp / thresholdHp) * 100)
    : isReturnProposal ? 100 : null

  const proxy = String(account?.proxy || '').trim().toLowerCase()
  const weight = account ? accountVoteWeight(account, globalProps) : { hp: 0 }
  const voteWeightHp = ready ? weight.hp : 0
  const effect = isReturnProposal
    ? { available: false, reason: 'return-proposal' }
    : effectFor({ supportHp, thresholdHp, gapHp, voteWeightHp, voted: Boolean(voted), account, proxy })

  return {
    proposalId: Number.isInteger(id) ? id : null,
    isReturnProposal,
    hpReady: ready,
    thresholdAvailable,
    supportVotes,
    thresholdVotes,
    supportHp,
    thresholdHp,
    gapHp,
    gapVotes,
    funded,
    supportPercent,
    progress: isReturnProposal ? 1 : (thresholdHp > 0 ? Math.min(1, supportHp / thresholdHp) : 0),
    effect
  }
}
