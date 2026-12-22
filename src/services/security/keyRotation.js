// Guided key rotation planning. It never touches owner authority and never
// stores a private key. The caller keeps generated material in memory only.

import { validateAuthority, cloneAuthority, authorityEquals, HIVE_PUBLIC_KEY_RE } from 'src/services/recovery/recoveryOperations'
import { buildAccountUpdate } from 'src/services/recovery/recoveryOperations'
import { createRandomKeypair } from 'src/services/keyTools'
import { preflightAuthorityChange, authoritySatisfaction } from './authorityPreflight'

const ROTATABLE = new Set(['active', 'posting', 'memo'])

function accountKeys (account) {
  const keys = []
  for (const permission of ['owner', 'active', 'posting']) {
    for (const row of Array.isArray(account?.[permission]?.key_auths) ? account[permission].key_auths : []) {
      if (row?.[0]) keys.push(String(row[0]))
    }
  }
  if (account?.memo_key) keys.push(String(account.memo_key))
  return keys
}

export function rotationIsFresh (account, publicKey) {
  return Boolean(publicKey) && !accountKeys(account).includes(publicKey)
}

export function buildKeyRotation ({ account, permission, oldKey, privateKey, publicKey } = {}) {
  const perm = String(permission || '').trim().toLowerCase()
  if (!ROTATABLE.has(perm)) throw new Error('Only active, posting and memo keys can be rotated. Owner changes use the owner workflow.')
  if (!account || typeof account !== 'object' || !account.name) throw new Error('The account is not loaded.')
  const pub = String(publicKey || '').trim()
  const priv = String(privateKey || '').trim()
  if (!HIVE_PUBLIC_KEY_RE.test(pub)) throw new Error('The replacement keypair did not return a valid public key.')
  if (!priv) throw new Error('The replacement keypair did not return a private key.')
  if (!rotationIsFresh(account, pub)) throw new Error('The replacement public key is already used by this account. Generate a fresh keypair.')
  if (perm === 'memo') {
    const oldMemo = String(oldKey || account.memo_key || '').trim()
    if (!oldMemo || oldMemo !== String(account.memo_key || '').trim()) throw new Error('Choose the current memo key to rotate.')
    if (oldMemo === pub) throw new Error('The new memo key is unchanged.')
    const operation = buildAccountUpdate({ account, memoKey: pub })
    if (operation?.[1]?.owner !== undefined) throw new Error('A key rotation must never include owner authority.')
    const preflight = {
      valid: true,
      blocked: false,
      requiresConfirmation: false,
      risk: 'safe',
      permission: 'memo',
      label: 'Memo',
      before: { threshold: 0, totalWeight: 0, satisfied: true, margin: 0, keyCount: 0, accountCount: 0, singleMemberWeight: 0 },
      after: { threshold: 0, totalWeight: 0, satisfied: true, margin: 0, keyCount: 0, accountCount: 0, singleMemberWeight: 0 },
      errors: [],
      warnings: [{
        code: 'memo-rotation',
        severity: 'warning',
        message: 'This memo key rotation is queued for explicit active approval. Verify the account_update carries your current active authority before signing; owner authority is not included.'
      }]
    }
    return {
      account: account.name,
      permission: 'memo',
      oldKey: oldMemo,
      publicKey: pub,
      privateKey: priv,
      threshold: 0,
      weight: 1,
      operation,
      before: { memo_key: account.memo_key },
      after: { memo_key: pub },
      ownerUntouched: true,
      warnings: preflight.warnings.map(row => row.message),
      preflight
    }
  }

  const current = account?.[perm]
  if (!current || typeof current !== 'object') throw new Error('That permission is not available.')
  const old = String(oldKey || '').trim()
  if (!HIVE_PUBLIC_KEY_RE.test(old)) throw new Error('Choose an existing ' + perm + ' key to rotate.')
  const keyAuths = Array.isArray(current.key_auths) ? current.key_auths : []
  const existing = keyAuths.find(row => String(row?.[0] || '') === old)
  if (!existing) throw new Error('That key is not in the current ' + perm + ' authority.')
  const weight = Number(existing[1]) || 1
  const nextAuthority = cloneAuthority(current)
  nextAuthority.key_auths = nextAuthority.key_auths
    .filter(row => String(row?.[0] || '') !== old)
    .concat([[pub, weight]])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  try {
    validateAuthority(nextAuthority, { label: perm + ' authority', accountName: account.name })
  } catch (error) {
    throw new Error(error?.message || 'The rotated authority is not valid.', { cause: error })
  }
  const nextAccount = { ...account, [perm]: nextAuthority }
  if (!authorityEquals(account.owner, nextAccount.owner)) throw new Error('A key rotation must never modify owner authority.')
  const operation = buildAccountUpdate({ account, [perm]: nextAuthority })
  if (operation?.[1]?.owner !== undefined) throw new Error('A key rotation must never include owner authority.')
  const preflight = preflightAuthorityChange({ account, permission: perm, operation })
  if (preflight.blocked) throw new Error(preflight.errors[0] || 'The rotated authority is not valid.')
  const beforeSat = authoritySatisfaction(current)
  const afterSat = authoritySatisfaction(nextAuthority)
  if (afterSat.threshold !== beforeSat.threshold) throw new Error('The rotated authority must preserve its threshold.')
  const warnings = [
    'This replaces the existing ' + perm + ' key and removes its old signing path once broadcast.',
    'Save the new private key offline before signing and broadcasting the queued update.',
    'Owner authority is not included and cannot be changed by this rotation.'
  ]
  return {
    account: account.name,
    permission: perm,
    oldKey: old,
    publicKey: pub,
    privateKey: priv,
    threshold: nextAuthority.weight_threshold,
    weight,
    operation,
    before: { authority: cloneAuthority(current), satisfaction: beforeSat },
    after: { authority: cloneAuthority(nextAuthority), satisfaction: afterSat },
    ownerUntouched: true,
    warnings,
    preflight: {
      ...preflight,
      warnings: [...preflight.warnings, ...warnings.map(message => ({ code: 'rotation', severity: 'warning', message }))]
    }
  }
}

export async function planKeyRotation ({ account, permission, oldKey, generate = createRandomKeypair } = {}) {
  const keypair = await generate()
  return buildKeyRotation({ account, permission, oldKey, ...keypair })
}

/** True when the new key is on-chain and the old key is no longer the selected role. */
export function rotationIsLive (plan, chainAccount) {
  if (!plan || !chainAccount) return false
  if (plan.permission === 'memo') return String(chainAccount.memo_key || '') === plan.publicKey
  const auth = chainAccount[plan.permission]
  const keys = (Array.isArray(auth?.key_auths) ? auth.key_auths : []).map(row => String(row?.[0] || ''))
  return keys.includes(plan.publicKey) && !keys.includes(plan.oldKey)
}

export function rotationMatchesAccount (plan, account) {
  if (!plan || !account) return false
  if (plan.permission === 'memo') return String(account.memo_key || '') === plan.publicKey
  const auth = account[plan.permission]
  const keys = (Array.isArray(auth?.key_auths) ? auth.key_auths : []).map(row => String(row?.[0] || ''))
  return keys.includes(plan.publicKey) && !keys.includes(plan.oldKey) && Number(auth?.weight_threshold) === Number(plan.threshold)
}

export function keychainRotationKeys (plan, { active = '', posting = '', memo = '' } = {}) {
  if (!plan) throw new Error('Create a rotation plan first.')
  const keys = { active: String(active || '').trim(), posting: String(posting || '').trim(), memo: String(memo || '').trim() }
  keys[plan.permission] = plan.privateKey
  if (!keys.active || !keys.posting || !keys.memo) throw new Error('Active, posting and memo private keys are required for Hive Keychain.')
  return keys
}
