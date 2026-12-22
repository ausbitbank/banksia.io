// Compare a voter's witness ballot with another account or the top-20 set.
//
// The comparison is informational: it lists shared, only-mine and only-target
// slots plus health warnings, and can plan explicit addition operations. It
// never queues anything by itself.

import {
  CONSENSUS_WITNESSES,
  MAX_WITNESS_VOTES,
  SCHEDULED_WITNESSES,
  witnessHealth,
  witnessStatus,
  witnessVoteQueueItem
} from '../witness/witnesses'

function normName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export function normalizeWitnessBallot (votes) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(votes) ? votes : []) {
    const name = normName(item)
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

/** The top-20 witnesses by approval, as account names. */
export function consensusWitnessBallot (witnesses, limit = CONSENSUS_WITNESSES - 1) {
  const cap = Math.max(1, Math.min(MAX_WITNESS_VOTES, Number(limit) || SCHEDULED_WITNESSES))
  return (Array.isArray(witnesses) ? witnesses : [])
    .slice()
    .sort((a, b) => {
      const diff = (Number(b?.votes) || 0) - (Number(a?.votes) || 0)
      if (diff !== 0) return diff
      return String(a?.owner || '').localeCompare(String(b?.owner || ''))
    })
    .slice(0, cap)
    .map(witness => normName(witness?.owner))
    .filter(Boolean)
}

function warningsFor (witness, options) {
  if (!witness) return []
  if (Array.isArray(witness.health)) {
    return witness.health.filter(item => item.severity !== 'info')
  }
  return witnessHealth(witness, options).filter(item => item.severity !== 'info')
}

function ballotRows (owners, witnessMap, options) {
  return owners.map(owner => {
    const witness = witnessMap.get(owner)
    const health = warningsFor(witness, options)
    return {
      owner,
      witness: witness || null,
      missing: !witness,
      health,
      status: witnessStatus(health),
      labels: health.map(item => item.label || item.id)
    }
  })
}

/**
 * Compare two witness ballots.
 *
 * `slots` reports how the two ballots fill the 30 available witness slots:
 * shared, only mine, only target, and empty slots for each ballot and for the
 * union. Health warnings use the same witnessHealth rules as the directory.
 */
export function compareWitnessBallots ({
  myVotes = [],
  targetVotes = [],
  witnesses = [],
  targetLabel = '',
  now = Date.now(),
  globalProps = null,
  hardforkVersion = '',
  headBlock = null
} = {}) {
  const my = normalizeWitnessBallot(myVotes)
  const target = normalizeWitnessBallot(targetVotes)
  const mySet = new Set(my)
  const targetSet = new Set(target)
  const shared = my.filter(owner => targetSet.has(owner))
  const onlyMine = my.filter(owner => !targetSet.has(owner))
  const onlyTarget = target.filter(owner => !mySet.has(owner))
  const union = new Set([...my, ...target])
  const witnessMap = new Map((Array.isArray(witnesses) ? witnesses : []).map(row => [normName(row?.owner), row]))
  const directoryAvailable = Array.isArray(witnesses) && witnesses.length > 0
  const options = {
    globalProps,
    hardforkVersion,
    headBlock,
    now,
    scheduled: null
  }

  const myRows = ballotRows(my, witnessMap, options)
  const targetRows = ballotRows(target, witnessMap, options)
  const sharedRows = ballotRows(shared, witnessMap, options)
  const myHealthWarnings = myRows.filter(row => row.health.length > 0)
  const targetHealthWarnings = targetRows.filter(row => row.health.length > 0)
  const targetDormant = directoryAvailable ? targetRows.filter(row => row.missing) : []

  const warnings = []
  if (!directoryAvailable) {
    warnings.push('Witness health data is unavailable, so ballot warnings cannot be checked.')
  }
  if (targetDormant.length) {
    warnings.push('Target ballot includes ' + targetDormant.length + ' account' + (targetDormant.length === 1 ? '' : 's') + ' not in the current witness directory.')
  }
  if (onlyTarget.some(owner => {
    const row = targetRows.find(item => item.owner === owner)
    return row && row.health.some(item => item.severity === 'critical')
  })) {
    warnings.push('At least one target-only witness has a critical health warning.')
  }
  if (my.length >= MAX_WITNESS_VOTES && onlyTarget.length) {
    warnings.push('Your witness ballot is full (30/30). Remove a vote before adding another witness.')
  }

  return {
    targetLabel,
    myVotes: my,
    targetVotes: target,
    shared,
    onlyMine,
    onlyTarget,
    rows: {
      shared: sharedRows,
      onlyMine: myRows.filter(row => !targetSet.has(row.owner)),
      onlyTarget: targetRows.filter(row => !mySet.has(row.owner))
    },
    myHealthWarnings,
    targetHealthWarnings,
    targetDormant: targetDormant.map(row => row.owner),
    warnings,
    directoryAvailable,
    slots: {
      total: MAX_WITNESS_VOTES,
      shared: shared.length,
      onlyMine: onlyMine.length,
      onlyTarget: onlyTarget.length,
      union: union.size,
      emptyForMe: Math.max(0, MAX_WITNESS_VOTES - my.length),
      emptyForTarget: Math.max(0, MAX_WITNESS_VOTES - target.length),
      emptyInBoth: Math.max(0, MAX_WITNESS_VOTES - union.size)
    }
  }
}

/**
 * Turn a chosen set of target-only witnesses into explicit queue items.
 * Already-voted and over-limit selections are skipped and reported.
 */
export function planWitnessAdditions ({
  myVotes = [],
  targetVotes = [],
  selected = [],
  username = ''
} = {}) {
  const voter = normName(username)
  const my = normalizeWitnessBallot(myVotes)
  const mySet = new Set(my)
  const targetSet = new Set(normalizeWitnessBallot(targetVotes))
  const chosen = normalizeWitnessBallot(selected)
  const slotsLeft = Math.max(0, MAX_WITNESS_VOTES - my.length)
  const owners = []
  const skippedAlreadyVoted = []
  const skippedNotInTarget = []
  const skippedOverLimit = []
  for (const owner of chosen) {
    if (mySet.has(owner)) {
      skippedAlreadyVoted.push(owner)
      continue
    }
    if (!targetSet.has(owner)) {
      skippedNotInTarget.push(owner)
      continue
    }
    if (owners.length >= slotsLeft) {
      skippedOverLimit.push(owner)
      continue
    }
    owners.push(owner)
  }
  const items = voter ? owners.map(owner => witnessVoteQueueItem(voter, owner, true)) : []
  return {
    username: voter,
    owners,
    items,
    slotsLeft,
    skippedAlreadyVoted,
    skippedNotInTarget,
    skippedOverLimit
  }
}
