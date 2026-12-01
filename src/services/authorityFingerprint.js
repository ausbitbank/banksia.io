// Stable public-authority fingerprints.
//
// A fingerprint is a SHA-256 of the sorted owner/active/posting/memo authority
// state. It contains no private data and lets the recovery page detect a change
// against a trusted baseline without scanning history first.

import { normalizeAuthority } from './authority'

function canonicalAuthority (authority) {
  const normalized = normalizeAuthority(authority)
  return {
    weight_threshold: normalized.weight_threshold,
    key_auths: [...normalized.keys]
      .map(entry => [entry.key, entry.weight])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    account_auths: [...normalized.accounts]
      .map(entry => [entry.account, entry.weight])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  }
}

/**
 * Canonical JSON for one account's public authority state. Account names and
 * memo keys are included so two accounts with the same key set still produce
 * different fingerprints.
 */
export function authorityFingerprintPayload (account = {}) {
  return JSON.stringify({
    account: String(account?.name || '').trim().toLowerCase(),
    owner: canonicalAuthority(account?.owner),
    active: canonicalAuthority(account?.active),
    posting: canonicalAuthority(account?.posting),
    memo_key: String(account?.memo_key || '')
  })
}

/** Every unique public key on the account, in permission order. */
export function authorityPublicKeys (account = {}) {
  const keys = []
  for (const permission of ['owner', 'active', 'posting']) {
    const normalized = normalizeAuthority(account?.[permission])
    for (const entry of normalized.keys) {
      if (!keys.includes(entry.key)) keys.push(entry.key)
    }
  }
  const memo = String(account?.memo_key || '').trim()
  if (memo && !keys.includes(memo)) keys.push(memo)
  return keys
}

function fallbackHash (text) {
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/**
 * Async because Web Crypto is the normal path. The FNV fallback keeps the
 * service usable in tests or environments without subtle crypto, and is
 * explicitly short rather than pretending to be a full SHA-256.
 */
export async function authorityFingerprint (account = {}) {
  const payload = authorityFingerprintPayload(account)
  const bytes = new TextEncoder().encode(payload)
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : null
  if (!subtle) {
    const short = fallbackHash(payload)
    return { hash: short, short, payload, full: false }
  }
  const digest = await subtle.digest('SHA-256', bytes)
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  return {
    hash,
    short: hash.slice(0, 16),
    payload,
    full: true
  }
}

export function fingerprintMatches (baseline, fingerprint) {
  if (!baseline?.hash || !fingerprint?.hash) return false
  return String(baseline.hash) === String(fingerprint.hash)
}

/** A compact public-key list suitable for a printed recovery card. */
export function authorityCardSummary (account = {}) {
  return ['owner', 'active', 'posting'].map(permission => {
    const described = normalizeAuthority(account?.[permission])
    return {
      permission,
      threshold: described.weight_threshold,
      keys: described.keys.map(entry => ({ key: entry.key, weight: entry.weight })),
      accounts: described.accounts.map(entry => ({ account: entry.account, weight: entry.weight }))
    }
  }).concat({
    permission: 'memo',
    threshold: 1,
    keys: account?.memo_key ? [{ key: account.memo_key, weight: 1 }] : [],
    accounts: []
  })
}
