// Pure builders and validators for owner-capable recovery operations.
//
// These functions never sign and never hold a key. They produce the exact
// `[name, body]` operation for an external owner-key tool and for the signing
// queue where the authority is active.

import { normalizeAuthority } from '../authority'
import { validateAccountName } from '../hive/hiveNames'
import { t } from '../../i18n'

export const HIVE_PUBLIC_KEY_RE = /^STM[1-9A-HJ-NP-Za-km-z]{45,52}$/
export const MAX_AUTHORITY_MEMBERS = 40
export const MAX_AUTHORITY_WEIGHT = 65535
export const DISABLED_WITNESS_SIGNING_KEY = 'STM1111111111111111111111111111111114T1Anm'

const LABEL_KEYS = {
  Account: 'recoveryOperations.label.account',
  'New recovery account': 'recoveryOperations.label.newRecoveryAccount',
  'Recovery account': 'recoveryOperations.label.recoveryAccount',
  'Account to recover': 'recoveryOperations.label.accountToRecover',
  'Destination account': 'recoveryOperations.label.destinationAccount',
  Witness: 'recoveryOperations.label.witness',
  Authority: 'recoveryOperations.label.authority',
  'Owner authority': 'recoveryOperations.label.ownerAuthority',
  'Active authority': 'recoveryOperations.label.activeAuthority',
  'Posting authority': 'recoveryOperations.label.postingAuthority',
  'New owner authority': 'recoveryOperations.label.newOwnerAuthority',
  'Recent owner authority': 'recoveryOperations.label.recentOwnerAuthority',
  Key: 'recoveryOperations.label.key',
  'Key weight': 'recoveryOperations.label.keyWeight',
  'Account weight': 'recoveryOperations.label.accountWeight'
}

function labelText (label) {
  const key = LABEL_KEYS[label]
  return key ? t(key) : label
}

function accountName (value, label = 'Account') {
  const name = String(value || '').trim().replace(/^@/, '').toLowerCase()
  const error = validateAccountName(name)
  if (error) throw new Error(t('recoveryOperations.invalidAccountName', { label: labelText(label), error }))
  return name
}

function integerWeight (value, label) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1 || number > MAX_AUTHORITY_WEIGHT) {
    throw new Error(t('recoveryOperations.integerWeight', {
      label: labelText(label),
      max: MAX_AUTHORITY_WEIGHT
    }))
  }
  return number
}

function normalizePairs (pairs = [], validateKey, label) {
  const rows = Array.isArray(pairs) ? pairs : []
  const seen = new Set()
  const result = []
  for (const row of rows) {
    const value = String(Array.isArray(row) ? row[0] : row?.value || '').trim()
    const weight = integerWeight(Array.isArray(row) ? row[1] : row?.weight ?? 1, label + ' weight')
    validateKey(value, label)
    if (seen.has(value)) {
      throw new Error(t('recoveryOperations.duplicateEntry', { label: labelText(label) }))
    }
    seen.add(value)
    result.push([value, weight])
  }
  result.sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  return result
}

/**
 * Validate and canonicalise one authority object.
 *
 * `allowEmpty` is only for the threshold-zero authority used to cancel a
 * recovery request. Normal permissions must never be empty.
 */
export function validateAuthority (authority, {
  label = 'Authority',
  accountName: ownerName = '',
  allowEmpty = false
} = {}) {
  if (!authority || typeof authority !== 'object' || Array.isArray(authority)) {
    throw new Error(t('recoveryOperations.authorityObject', { label: labelText(label) }))
  }
  const threshold = Number(authority.weight_threshold)
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > MAX_AUTHORITY_WEIGHT) {
    throw new Error(t('recoveryOperations.thresholdRange', {
      label: labelText(label),
      max: MAX_AUTHORITY_WEIGHT
    }))
  }
  if (!allowEmpty && threshold < 1) {
    throw new Error(t('recoveryOperations.thresholdMin', { label: labelText(label) }))
  }

  const keyAuths = normalizePairs(
    authority.key_auths,
    value => {
      if (!HIVE_PUBLIC_KEY_RE.test(value)) {
        throw new Error(t('recoveryOperations.invalidAuthorityKey', { label: labelText(label) }))
      }
    },
    'Key'
  )
  const accountAuths = normalizePairs(
    authority.account_auths,
    (value, fieldLabel) => {
      const error = validateAccountName(value)
      if (error) {
        throw new Error(t('recoveryOperations.invalidAccountName', {
          label: labelText(fieldLabel),
          error
        }))
      }
      if (ownerName && value === ownerName) {
        throw new Error(t('recoveryOperations.selfDelegation', { label: labelText(label) }))
      }
    },
    'Account'
  )

  if (keyAuths.length + accountAuths.length > MAX_AUTHORITY_MEMBERS) {
    throw new Error(t('recoveryOperations.maxMembers', {
      label: labelText(label),
      max: MAX_AUTHORITY_MEMBERS
    }))
  }
  if (!allowEmpty && keyAuths.length + accountAuths.length === 0) {
    throw new Error(t('recoveryOperations.needsMember', { label: labelText(label) }))
  }

  const total = [...keyAuths, ...accountAuths].reduce((sum, row) => sum + row[1], 0)
  if (threshold > total) {
    throw new Error(t('recoveryOperations.thresholdUnmet', {
      label: labelText(label),
      threshold,
      total
    }))
  }

  return {
    weight_threshold: threshold,
    key_auths: keyAuths,
    account_auths: accountAuths
  }
}

export function authorityFromPublicKey (publicKey, weight = 1, threshold = 1) {
  return validateAuthority({
    weight_threshold: threshold,
    key_auths: [[publicKey, weight]],
    account_auths: []
  })
}

export function cloneAuthority (authority) {
  return {
    weight_threshold: Number(authority?.weight_threshold) || 0,
    key_auths: (Array.isArray(authority?.key_auths) ? authority.key_auths : []).map(row => [String(row[0]), Number(row[1]) || 0]),
    account_auths: (Array.isArray(authority?.account_auths) ? authority.account_auths : []).map(row => [String(row[0]), Number(row[1]) || 0])
  }
}

export function authorityEquals (left, right) {
  const canonical = value => {
    const normalized = normalizeAuthority(value)
    return JSON.stringify({
      threshold: normalized.weight_threshold,
      keys: normalized.keys.map(row => [row.key, row.weight]).sort((a, b) => a[0].localeCompare(b[0])),
      accounts: normalized.accounts.map(row => [row.account, row.weight]).sort((a, b) => a[0].localeCompare(b[0]))
    })
  }
  return canonical(left) === canonical(right)
}

/**
 * Build an `account_update` operation.
 *
 * Only the permissions supplied by the caller are sent. `memo_key` and
 * `json_metadata` are echoed from the current account when not supplied so a
 * permission-only change never wipes unrelated public metadata.
 */
export function buildAccountUpdate ({ account = null, owner, active, posting, memoKey, jsonMetadata } = {}) {
  const name = accountName(account?.name || account, 'Account')
  const body = { account: name }
  if (owner !== undefined) body.owner = validateAuthority(owner, { label: 'Owner authority', accountName: name })
  if (active !== undefined) body.active = validateAuthority(active, { label: 'Active authority', accountName: name })
  if (posting !== undefined) body.posting = validateAuthority(posting, { label: 'Posting authority', accountName: name })

  const memo = memoKey !== undefined ? String(memoKey || '').trim() : String(account?.memo_key || '').trim()
  if (!memo) throw new Error(t('recoveryOperations.memoRequired'))
  if (!HIVE_PUBLIC_KEY_RE.test(memo)) throw new Error(t('recoveryOperations.invalidMemoKey'))
  body.memo_key = memo
  body.json_metadata = jsonMetadata !== undefined
    ? String(jsonMetadata || '')
    : String(account?.json_metadata || '')

  if (owner === undefined && active === undefined && posting === undefined && memoKey === undefined) {
    throw new Error(t('recoveryOperations.noChanges'))
  }
  return ['account_update', body]
}

export function buildChangeRecoveryAccount ({ account, newRecoveryAccount } = {}) {
  const name = accountName(account?.name || account, 'Account')
  const recovery = accountName(newRecoveryAccount, 'New recovery account')
  if (name === recovery) throw new Error(t('recoveryOperations.selfRecovery'))
  return ['change_recovery_account', {
    account_to_recover: name,
    new_recovery_account: recovery,
    extensions: []
  }]
}

export function buildRequestAccountRecovery ({ recoveryAccount, accountToRecover, newOwnerAuthority } = {}) {
  const recovery = accountName(recoveryAccount, 'Recovery account')
  const target = accountName(accountToRecover, 'Account to recover')
  if (recovery === target) throw new Error(t('recoveryOperations.selfRecover'))
  return ['request_account_recovery', {
    recovery_account: recovery,
    account_to_recover: target,
    new_owner_authority: validateAuthority(newOwnerAuthority, {
      label: 'New owner authority',
      accountName: target
    }),
    extensions: []
  }]
}

export function buildCancelRecoveryRequest ({ recoveryAccount, accountToRecover } = {}) {
  const recovery = accountName(recoveryAccount, 'Recovery account')
  const target = accountName(accountToRecover, 'Account to recover')
  if (recovery === target) throw new Error(t('recoveryOperations.selfRecover'))
  return ['request_account_recovery', {
    recovery_account: recovery,
    account_to_recover: target,
    new_owner_authority: {
      weight_threshold: 0,
      key_auths: [],
      account_auths: []
    },
    extensions: []
  }]
}

export function buildRecoverAccount ({ accountToRecover, newOwnerAuthority, recentOwnerAuthority } = {}) {
  const target = accountName(accountToRecover, 'Account to recover')
  return ['recover_account', {
    account_to_recover: target,
    new_owner_authority: validateAuthority(newOwnerAuthority, {
      label: 'New owner authority',
      accountName: target
    }),
    recent_owner_authority: validateAuthority(recentOwnerAuthority, {
      label: 'Recent owner authority',
      accountName: target
    }),
    extensions: []
  }]
}

export function buildWithdrawVestingCancel (account) {
  const name = accountName(account?.name || account, 'Account')
  return ['withdraw_vesting', {
    account: name,
    vesting_shares: '0.000000 VESTS'
  }]
}

export function buildClearWitnessProxy (account) {
  const name = accountName(account?.name || account, 'Account')
  return ['account_witness_proxy', {
    account: name,
    proxy: ''
  }]
}

/**
 * Set one vesting withdrawal route. Cancelling a route is the same operation
 * with `percent: 0`; Hive treats an empty route set as "send everything to the
 * account itself".
 */
export function buildSetWithdrawVestingRoute ({ account, toAccount, percent, autoVest = false } = {}) {
  const from = accountName(account?.name || account, 'Account')
  const to = accountName(toAccount, 'Destination account')
  const value = Number(percent)
  if (!Number.isInteger(value) || value < 0 || value > 10000) {
    throw new Error(t('recoveryOperations.routePercentRange'))
  }
  return ['set_withdraw_vesting_route', {
    from_account: from,
    to_account: to,
    percent: value,
    auto_vest: Boolean(autoVest)
  }]
}

export function buildCancelWithdrawVestingRoute (account, route = {}) {
  return buildSetWithdrawVestingRoute({
    account,
    toAccount: route.to_account || route.to,
    percent: 0,
    autoVest: route.auto_vest
  })
}

export function buildAccountWitnessVote (account, witness, approve = false) {
  const name = accountName(account?.name || account, 'Account')
  const target = accountName(witness, 'Witness')
  return ['account_witness_vote', {
    account: name,
    witness: target,
    approve: Boolean(approve)
  }]
}

export function buildWitnessSigningKeyUpdate ({ account, signingKey } = {}) {
  const name = accountName(account?.name || account, 'Account')
  const key = String(signingKey || '').trim()
  if (!HIVE_PUBLIC_KEY_RE.test(key)) throw new Error(t('recoveryOperations.invalidSigningKey'))
  return ['witness_update', {
    owner: name,
    url: String(account?.url || ''),
    block_signing_key: key,
    props: account?.props || {},
    fee: '0.000 HIVE'
  }]
}

/**
 * Number of signatures an authority needs in the simple key-only case. It is a
 * display aid; account authorities and multisig recursion still need a real
 * wallet or chain simulation.
 */
export function signatureSummary (authority) {
  const normalized = normalizeAuthority(authority)
  return {
    threshold: normalized.weight_threshold,
    keyCount: normalized.keyCount,
    accountCount: normalized.accountCount,
    totalWeight: normalized.totalWeight,
    simple: normalized.accountCount === 0,
    label: normalized.accountCount
      ? t('recoveryOperations.signature.accountAuthority')
      : normalized.keyCount === 1 && normalized.weight_threshold <= normalized.topKeyWeight
        ? t('recoveryOperations.signature.oneKey')
        : t('recoveryOperations.signature.multipleKeys')
  }
}
