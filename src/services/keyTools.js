// Local key generation helpers used by the recovery page and witness settings.
//
// These functions generate key material in the browser. They never persist it.
// The caller is responsible for showing it once, warning the user, and clearing
// component state after use.

import { createPassword, generateKeys, generateRandomKeypair, toPublicKey } from './hive/hiveTx'
import { validateAccountName } from './hive/hiveNames'
import { HIVE_PUBLIC_KEY_RE, DISABLED_WITNESS_SIGNING_KEY } from './recovery/recoveryOperations'
import { normalizeAuthority } from './authority'

function accountName (value) {
  const name = String(value || '').trim().replace(/^@/, '').toLowerCase()
  const error = validateAccountName(name)
  if (error) throw new Error(error)
  return name
}

/// Parse a public-key list from an array or newline/comma separated text.
/// Duplicates are rejected because an authority with the same key twice hides
/// a copy-paste mistake and is not satisfiable the way the user expects.
export function normalisePublicKeyList (value) {
  const rows = Array.isArray(value)
    ? value
    : String(value || '').split(/[\s,;]+/)
  const keys = []
  for (const row of rows) {
    const key = String(row || '').trim()
    if (!key) continue
    if (!HIVE_PUBLIC_KEY_RE.test(key)) throw new Error('“' + key + '” is not a valid Hive public key.')
    if (keys.includes(key)) throw new Error('The same public key was entered more than once.')
    keys.push(key)
  }
  return keys
}

/**
 * Generate a fresh random keypair. This is deliberately independent of the
 * account name and password so a new owner or signing key is not reusable as a
 * password-derived account key.
 */
export async function createRandomKeypair ({ generate = generateRandomKeypair } = {}) {
  const pair = await generate()
  const privateKey = String(pair?.privateKey || '').trim()
  const publicKey = String(pair?.publicKey || '').trim()
  if (!privateKey) throw new Error('The key generator did not return a private key.')
  if (!HIVE_PUBLIC_KEY_RE.test(publicKey)) throw new Error('The key generator returned an invalid public key.')
  if (publicKey === DISABLED_WITNESS_SIGNING_KEY) throw new Error('The key generator returned the disabled signing key.')
  return {
    privateKey,
    publicKey,
    createdAt: Date.now(),
    warnings: []
  }
}

/**
 * Generate a fresh witness signing keypair. A block signing key should not be
 * reusable as an account key.
 */
export async function createWitnessSigningKeypair ({ generate = generateRandomKeypair } = {}) {
  return createRandomKeypair({ generate })
}

export async function verifyKeypair (privateKey, publicKey, { publicKeyFor = toPublicKey } = {}) {
  const derived = await publicKeyFor(String(privateKey || '').trim())
  return {
    valid: derived === String(publicKey || '').trim(),
    derived
  }
}

function accountPublicKeys (account) {
  const keys = []
  for (const permission of ['owner', 'active', 'posting']) {
    for (const entry of normalizeAuthority(account?.[permission]).keys) {
      if (!keys.includes(entry.key)) keys.push(entry.key)
    }
  }
  const memo = String(account?.memo_key || '').trim()
  if (memo && !keys.includes(memo)) keys.push(memo)
  return keys
}

/**
 * Warnings for a proposed witness signing key. `keyReferences` is the output of
 * `keyReferencesSummary`; `account` is the witness account.
 */
export function witnessSigningKeyWarnings ({ publicKey, account = null, keyReferences = [] } = {}) {
  const key = String(publicKey || '').trim()
  const warnings = []
  if (!key) return warnings
  if (key === DISABLED_WITNESS_SIGNING_KEY) {
    warnings.push({
      id: 'disabled-key',
      severity: 'critical',
      message: 'This is the null signing key. The witness will not be able to sign blocks.'
    })
  }
  if (account && accountPublicKeys(account).includes(key)) {
    warnings.push({
      id: 'account-key-reuse',
      severity: 'critical',
      message: 'This key is already used by an account authority. A block signing key must be independent.'
    })
  }
  const reference = keyReferences.find(row => row.key === key)
  if (reference?.accounts?.length) {
    warnings.push({
      id: 'key-references',
      severity: reference.reused || reference.accounts.length > 1 ? 'critical' : 'warning',
      message: 'This key is already referenced by ' + reference.accounts.map(name => '@' + name).join(', ') + '.'
    })
  }
  return warnings
}

/**
 * Generate a password-derived account key set locally. The returned private
 * keys must be shown once and never stored by Banksia.
 */
export async function createAccountKeySet (username, {
  password = '',
  passwordFactory = createPassword,
  keyFactory = generateKeys
} = {}) {
  const name = accountName(username)
  const masterPassword = String(password || '').trim() || await passwordFactory()
  const generated = await keyFactory(name, masterPassword)
  if (!generated?.privateKeys || !generated?.publicKeys) {
    throw new Error('The key generator returned an incomplete account key set.')
  }
  return {
    username: name,
    password: masterPassword,
    privateKeys: generated.privateKeys,
    publicKeys: generated.publicKeys,
    owner: generated.owner,
    active: generated.active,
    posting: generated.posting,
    memoKey: generated.memo_key
  }
}
