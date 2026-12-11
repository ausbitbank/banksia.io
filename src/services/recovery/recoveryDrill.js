// Signed owner-key recovery drill.
//
// The user signs a short public challenge with an owner key in a tool they
// trust, then pastes the signature here. Banksia recovers the public key from
// the signature and compares it with the current or a previous owner
// authority. No private key is requested, transmitted or stored.

import { validateAccountName } from '../hive/hiveNames'
import { verifyVaultPayload } from '../vault/vaultSigning'

export const RECOVERY_DRILL_VERSION = 1
const NONCE_RE = /^[a-f0-9]{8,64}$/

function randomNonce () {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : null
  if (cryptoApi?.getRandomValues) {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(8))
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  }
  return Math.random().toString(16).slice(2, 18).padEnd(16, '0')
}

function accountName (value) {
  const name = String(value || '').trim().replace(/^@/, '').toLowerCase()
  const error = validateAccountName(name)
  if (error) throw new Error(error)
  return name
}

/** Build the exact text the owner key must sign. */
export function buildRecoveryChallenge ({
  account,
  permission = 'owner',
  issuedAt = Date.now(),
  nonce = randomNonce()
} = {}) {
  const name = accountName(account)
  const at = Number(issuedAt)
  if (!Number.isFinite(at) || at <= 0) throw new Error('The recovery challenge has an invalid timestamp.')
  const value = String(nonce || '').trim().toLowerCase()
  if (!NONCE_RE.test(value)) throw new Error('The recovery challenge has an invalid nonce.')
  return 'banksia.io/recovery-drill/v' + RECOVERY_DRILL_VERSION +
    '|account=' + name +
    '|permission=' + String(permission || 'owner').toLowerCase() +
    '|issued=' + new Date(at).toISOString() +
    '|nonce=' + value
}

/** Key-based members of an owner authority. Account authorities need their own signature. */
export function recoveryChallengeKeys (authority) {
  const rows = Array.isArray(authority?.key_auths) ? authority.key_auths : []
  return rows
    .map(row => Array.isArray(row) ? String(row[0] || '') : '')
    .filter(key => /^STM/.test(key))
}

/**
 * Verify a signature against any key-based member of the selected authority.
 * Returns the winning key so the UI can record which key was proven.
 */
export async function verifyRecoveryChallenge ({
  challenge,
  signature,
  authority
} = {}) {
  const text = String(challenge || '')
  const sig = String(signature || '').trim()
  const keys = recoveryChallengeKeys(authority)
  if (!text) return { valid: false, reason: 'missing-challenge', keys, checked: 0, matchedKey: '' }
  if (!sig) return { valid: false, reason: 'missing-signature', keys, checked: 0, matchedKey: '' }
  if (!keys.length) return { valid: false, reason: 'no-key-authority', keys, checked: 0, matchedKey: '' }

  for (const key of keys) {
    if (await verifyVaultPayload({ payload: text, signature: sig, publicKey: key })) {
      return { valid: true, reason: '', keys, checked: keys.length, matchedKey: key }
    }
  }
  return { valid: false, reason: 'no-match', keys, checked: keys.length, matchedKey: '' }
}

export function recoveryChallengeIssuedAt (challenge) {
  const match = String(challenge || '').match(/\|issued=([^|]+)/)
  if (!match) return null
  const value = Date.parse(match[1])
  return Number.isFinite(value) ? value : null
}

export function recoveryChallengeAgeMinutes (challenge, now = Date.now()) {
  const issued = recoveryChallengeIssuedAt(challenge)
  if (issued === null) return null
  return Math.max(0, (Number(now) - issued) / 60000)
}
