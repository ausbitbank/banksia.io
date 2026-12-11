// Verification of the optional owner-key proof inside a recovery request.
//
// The account owner signs a canonical text with a key they still hold. The
// trustee verifies the recoverable signature against the current owner
// authority or a previous owner authority that is still inside Hive's 30-day
// recovery window.

import { recoveryRequestChallenge } from './recoveryPacket'
import { verifyRecoveryChallenge } from './recoveryDrill'
import { describeAuthority } from '../account/accountRecovery'

function authorityKey (authority) {
  return JSON.stringify({
    threshold: Number(authority?.weight_threshold) || 0,
    keys: Array.isArray(authority?.key_auths) ? authority.key_auths : [],
    accounts: Array.isArray(authority?.account_auths) ? authority.account_auths : []
  })
}

/**
 * Candidate authorities a trustee can use to verify the proof. Current owner
 * comes first; eligible previous authorities follow with their remaining days.
 */
export function recoveryProofAuthorities ({ account = null, ownerHistory = [] } = {}) {
  const rows = []
  const seen = new Set()
  const add = (authority, source, label, detail = '') => {
    if (!authority) return
    const key = authorityKey(authority)
    if (seen.has(key)) return
    seen.add(key)
    rows.push({ authority, source, label, detail: detail || describeAuthority(authority).summary })
  }

  add(account?.owner, 'current-owner', 'Current owner authority')
  const history = Array.isArray(ownerHistory) ? ownerHistory : []
  for (const entry of history) {
    if (!entry?.eligible) continue
    const days = Math.max(1, Math.ceil(Number(entry.daysLeft) || 0))
    add(
      entry.previousOwnerAuthority,
      'previous-owner',
      'Previous owner authority',
      describeAuthority(entry.previousOwnerAuthority).summary + ' · ' + days + ' day' + (days === 1 ? '' : 's') + ' left'
    )
  }
  return rows
}

/**
 * Verify the packet's `s` signature against the candidate authorities.
 * Returns `missing`, `verified`, or `invalid` so the UI never equates an
 * unverified packet with a forged one.
 */
export async function verifyRecoveryPacketProof ({ packet = null, account = null, ownerHistory = [] } = {}) {
  const authorities = recoveryProofAuthorities({ account, ownerHistory })
  if (!packet?.s) {
    return { state: 'missing', reason: 'no-proof', authorities, checked: 0, matchedKey: '', source: '', label: '' }
  }

  let challenge
  try {
    challenge = recoveryRequestChallenge(packet)
  } catch {
    return { state: 'invalid', reason: 'bad-challenge', authorities, checked: 0, matchedKey: '', source: '', label: '' }
  }

  let checked = 0
  for (const candidate of authorities) {
    checked += 1
    const result = await verifyRecoveryChallenge({
      challenge,
      signature: packet.s,
      authority: candidate.authority
    })
    if (result.valid) {
      return {
        state: 'verified',
        reason: '',
        authorities,
        checked,
        matchedKey: result.matchedKey,
        source: candidate.source,
        label: candidate.label
      }
    }
  }

  return {
    state: 'invalid',
    reason: authorities.length ? 'no-match' : 'no-authority',
    authorities,
    checked,
    matchedKey: '',
    source: '',
    label: ''
  }
}
