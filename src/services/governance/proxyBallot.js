// Preview another account's public governance ballots before setting a proxy.
//
// A Hive proxy votes with its own stake, so choosing one replaces your direct
// witness and proposal choices with the proxy's current and future ballots.
// This module compares the proxy's public ballots with the user's own and
// flags dormant votes (witnesses no longer registered or disabled, proposals
// that have expired or disappeared). It is read-only.

import { proposalPhase } from '../proposals'
import { DISABLED_SIGNING_KEY } from '../witness/witnesses'

function normName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function normNames (list) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(list) ? list : []) {
    const name = normName(item)
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

function normIds (ids) {
  if (ids === null || ids === undefined) return null
  const source = ids instanceof Set ? [...ids] : (Array.isArray(ids) ? ids : [])
  return [...new Set(source.map(Number).filter(Number.isInteger))]
}

function rowWarnings (witness, options = {}) {
  if (!witness) return []
  if (Array.isArray(witness.health)) {
    return witness.health.filter(item => item.severity !== 'info').map(item => item.label || item.id)
  }
  const warnings = []
  if (witness.signing_key === DISABLED_SIGNING_KEY) warnings.push('Signing disabled')
  if (options.hardforkVersion && witness.running_version && !String(witness.running_version).startsWith(String(options.hardforkVersion))) {
    warnings.push('Version mismatch')
  }
  return warnings
}

/**
 * Compare the proxy's public witness/proposal ballots with the voter's own.
 *
 * `proxyAccount` is the account record used for its witness ballot. Pass
 * `proxyProposalIds` as null when the proposal ballot read failed so the
 * result can report it as unavailable instead of empty.
 */
export function analyzeProxyBallots ({
  proxy = '',
  proxyAccount = null,
  proxyProposalIds = null,
  proposals = null,
  witnesses = [],
  myWitnessVotes = [],
  myProposalIds = null,
  now = new Date(),
  healthOptions = {}
} = {}) {
  const proxyName = normName(proxy || proxyAccount?.name)
  const witnessAvailable = Boolean(proxyAccount && Array.isArray(proxyAccount.witness_votes))
  const myWitness = normNames(myWitnessVotes)
  const proxyWitness = witnessAvailable ? normNames(proxyAccount.witness_votes) : []
  const mySet = new Set(myWitness)
  const proxySet = new Set(proxyWitness)
  const witnessMap = new Map((Array.isArray(witnesses) ? witnesses : []).map(row => [normName(row?.owner), row]))
  const directoryAvailable = Array.isArray(witnesses) && witnesses.length > 0

  const witnessOverlap = myWitness.filter(name => proxySet.has(name))
  const witnessOnlyProxy = witnessWitnessOnlyProxy(proxyWitness, mySet)
  const witnessOnlyMine = myWitness.filter(name => !proxySet.has(name))
  const witnessDormant = witnessAvailable
    ? proxyWitness
      .map(name => {
        const row = witnessMap.get(name)
        if (!directoryAvailable) return null
        if (!row) return { name, reason: 'No longer in the witness directory' }
        if (row.signing_key === DISABLED_SIGNING_KEY) return { name, reason: 'Signing key is disabled' }
        return null
      })
      .filter(Boolean)
    : []
  const witnessWarnings = witnessAvailable
    ? proxyWitness.map(name => {
      const row = witnessMap.get(name)
      if (!row) return null
      const warnings = rowWarnings(row, healthOptions)
      return warnings.length ? { name, warnings } : null
    }).filter(Boolean)
    : []

  const proposalAvailable = Array.isArray(proxyProposalIds)
  const myProposals = myProposalIds === null || myProposalIds === undefined ? null : normIds(myProposalIds)
  const proxyProposals = proposalAvailable ? normIds(proxyProposalIds) : []
  const myProposalSet = new Set(myProposals || [])
  const proxyProposalSet = new Set(proxyProposals)
  const proposalMap = new Map((Array.isArray(proposals) ? proposals : []).map(item => [Number(item?.id), item]))
  const proposalListAvailable = Array.isArray(proposals) && proposals.length > 0

  const proposalOverlap = myProposals === null ? [] : proxyProposals.filter(id => myProposalSet.has(id))
  const proposalOnlyProxy = myProposals === null ? proxyProposals : proxyProposals.filter(id => !myProposalSet.has(id))
  const proposalOnlyMine = myProposals === null ? [] : myProposals.filter(id => !proxyProposalSet.has(id))
  const proposalRows = proxyProposals.map(id => {
    const proposal = proposalMap.get(id)
    return {
      id,
      proposal,
      subject: proposal?.subject || (id === 0 ? 'Return proposal' : 'Proposal #' + id),
      phase: proposal ? proposalPhase(proposal, now) : 'missing',
      url: '/proposals/' + id
    }
  })
  const proposalDormant = proposalAvailable
    ? proposalRows
      .filter(row => {
        if (!proposalListAvailable) return false
        if (!row.proposal) return true
        return row.phase === 'expired'
      })
      .map(row => ({
        id: row.id,
        subject: row.subject,
        reason: !row.proposal ? 'Not in the current proposal list' : 'Proposal payment window ended'
      }))
    : []

  const warnings = []
  if (!witnessAvailable) {
    warnings.push('Witness ballot unavailable for @' + (proxyName || 'this account') + '.')
  }
  if (!proposalAvailable) {
    warnings.push('Proposal ballot unavailable for @' + (proxyName || 'this account') + '.')
  }
  if (witnessDormant.length) {
    warnings.push('Proxy ballot includes ' + witnessDormant.length + ' dormant witness vote' + (witnessDormant.length === 1 ? '' : 's') + '.')
  }
  if (proposalDormant.length) {
    warnings.push('Proxy ballot includes ' + proposalDormant.length + ' dormant proposal vote' + (proposalDormant.length === 1 ? '' : 's') + '.')
  }
  if (witnessAvailable && myWitness.length && witnessOnlyProxy.length && !witnessOverlap.length) {
    warnings.push('Proxy has no witness votes in common with your current ballot.')
  }
  if (proposalAvailable && myProposals && myProposals.length && proposalOnlyProxy.length && !proposalOverlap.length) {
    warnings.push('Proxy has no proposal votes in common with your current ballot.')
  }
  if (!myProposals) {
    // Proposal overlap cannot be measured when the signed-in ballot is not loaded.
  }

  return {
    proxy: proxyName,
    available: {
      witness: witnessAvailable,
      proposals: proposalAvailable,
      any: witnessAvailable || proposalAvailable
    },
    witness: {
      available: witnessAvailable,
      directoryAvailable,
      total: proxyWitness.length,
      votes: proxyWitness,
      overlap: witnessOverlap,
      onlyProxy: witnessOnlyProxy,
      onlyMine: witnessOnlyMine,
      dormant: witnessDormant,
      healthWarnings: witnessWarnings
    },
    proposals: {
      available: proposalAvailable,
      listAvailable: proposalListAvailable,
      total: proxyProposals.length,
      ids: proxyProposals,
      overlap: myProposals === null ? [] : proposalOverlap,
      onlyProxy: myProposals === null ? proxyProposals : proposalOnlyProxy,
      onlyMine: proposalOnlyMine,
      overlapKnown: myProposals !== null,
      dormant: proposalDormant
    },
    warnings,
    hasDormant: witnessDormant.length > 0 || proposalDormant.length > 0
  }
}

function witnessWitnessOnlyProxy (proxyWitness, mySet) {
  return proxyWitness.filter(name => !mySet.has(name))
}
