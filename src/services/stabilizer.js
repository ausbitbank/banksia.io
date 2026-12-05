// HBD stabilizer page helpers.
//
// The stabilizer page values the three DAO-related accounts and shows the
// status of the current @hbdstabilizer funding proposal. The helpers are pure
// so the DAO value (liquid HIVE + HBD + HP) and proposal ordering stay
// consistent and testable.
import { proposalPhase } from './proposals'

export const STABILIZER_RECEIVER = 'hbdstabilizer'

const PHASE_ORDER = { active: 0, upcoming: 1, expired: 2 }

function number (value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Dollar value of an account holding HIVE, HBD and HP. HBD is treated as $1;
 * HP is valued at the same median HIVE price as liquid HIVE.
 */
export function estimatedUsdValue ({ hive = 0, hbd = 0, hp = 0, hiveUsd = 0 } = {}) {
  return (number(hive) + number(hp)) * number(hiveUsd) + number(hbd)
}

function isStabilizerProposal (proposal) {
  return String(proposal?.receiver || '').toLowerCase() === STABILIZER_RECEIVER
}

function timeOf (proposal, key) {
  const value = Date.parse(proposal?.[key] || '')
  return Number.isFinite(value) ? value : 0
}

/**
 * Stabilizer proposals ordered with the current cycle first: active, then
 * upcoming, then expired (newest proposal first within each phase).
 */
export function stabilizerProposals (proposals = [], now = new Date()) {
  return (Array.isArray(proposals) ? proposals : [])
    .filter(isStabilizerProposal)
    .sort((a, b) => {
      const rank = PHASE_ORDER[proposalPhase(a, now)] - PHASE_ORDER[proposalPhase(b, now)]
      if (rank !== 0) return rank
      const start = timeOf(b, 'start_date') - timeOf(a, 'start_date')
      if (start !== 0) return start
      return Number(b?.id || 0) - Number(a?.id || 0)
    })
}

/** The current funding proposal for @hbdstabilizer, or null when none exists. */
export function currentStabilizerProposal (proposals = [], now = new Date()) {
  return stabilizerProposals(proposals, now)[0] || null
}
