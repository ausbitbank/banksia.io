// Preflight checks for permission edits before they enter the signing queue.
//
// Additions are checked with the same authority validator the recovery tools
// use. Removals and reused keys require explicit confirmation because an
// active-authority update that drops a signing path can lock the account out.

import {
  validateAuthority,
  HIVE_PUBLIC_KEY_RE
} from 'src/services/recovery/recoveryOperations'
import { normalizeAuthority } from 'src/services/authority'
import { validateAccountName } from 'src/services/hive/hiveNames'

const PERMISSIONS = ['owner', 'active', 'posting']
const LABELS = { owner: 'Owner', active: 'Active', posting: 'Posting' }

export function authoritySatisfaction (authority) {
  const normalized = normalizeAuthority(authority)
  const threshold = Number(authority?.weight_threshold) || 0
  const totalWeight = [...normalized.keys, ...normalized.accounts]
    .reduce((sum, entry) => sum + (Number(entry.weight) || 0), 0)
  return {
    threshold,
    totalWeight,
    satisfied: threshold > 0 && totalWeight >= threshold,
    margin: totalWeight - threshold,
    keyCount: normalized.keys.length,
    accountCount: normalized.accounts.length,
    singleMemberWeight: Math.max(0, ...normalized.keys.map(row => row.weight), ...normalized.accounts.map(row => row.weight))
  }
}

function authorityKeys (authority) {
  return (Array.isArray(authority?.key_auths) ? authority.key_auths : [])
    .map(row => String(row?.[0] || ''))
    .filter(Boolean)
}

function authorityAccounts (authority) {
  return (Array.isArray(authority?.account_auths) ? authority.account_auths : [])
    .map(row => String(row?.[0] || '').toLowerCase())
    .filter(Boolean)
}

function changedEntries (before = [], after = [], keyName) {
  const left = new Map(before.map(row => [String(row?.[0] || ''), Number(row?.[1]) || 0]))
  const right = new Map(after.map(row => [String(row?.[0] || ''), Number(row?.[1]) || 0]))
  const removed = [...left.keys()].filter(key => !right.has(key))
  const added = [...right.keys()].filter(key => !left.has(key))
  const changed = [...right.keys()].filter(key => left.has(key) && left.get(key) !== right.get(key))
  return {
    [keyName + 'Removed']: removed,
    [keyName + 'Added']: added,
    [keyName + 'Changed']: changed
  }
}

function reusedKeys (account, permission, proposed) {
  const warnings = []
  const proposedKeys = authorityKeys(proposed)
  for (const other of PERMISSIONS) {
    if (other === permission) continue
    const otherKeys = other === 'owner' || other === 'active' || other === 'posting'
      ? authorityKeys(account?.[other])
      : []
    const shared = proposedKeys.filter(key => otherKeys.includes(key))
    if (shared.length) {
      warnings.push({
        code: 'key-reuse',
        severity: 'warning',
        message: 'A key in the proposed ' + LABELS[permission] + ' authority is already used by ' + LABELS[other] + '. Reusing a key widens what a single leak can sign.'
      })
    }
  }
  const memoKey = String(account?.memo_key || '')
  if (memoKey && proposedKeys.includes(memoKey)) {
    warnings.push({
      code: 'key-reuse-memo',
      severity: 'warning',
      message: 'A key in the proposed ' + LABELS[permission] + ' authority is already used as the memo key. Reusing a key widens what a single leak can decrypt or sign.'
    })
  }
  return warnings
}

/**
 * Evaluate a proposed `account_update` operation against the current account.
 * Returns a pure decision the UI can display and use to gate queueing.
 */
export function preflightAuthorityChange ({ account, permission, operation } = {}) {
  const perm = String(permission || '').trim().toLowerCase()
  const label = LABELS[perm] || 'Authority'
  const errors = []
  const warnings = []

  if (!account || typeof account !== 'object' || !account.name) {
    return {
      valid: false,
      blocked: true,
      requiresConfirmation: false,
      risk: 'blocked',
      permission: perm,
      before: null,
      after: null,
      errors: ['The account is not loaded.'],
      warnings: []
    }
  }
  if (perm === 'owner') {
    return {
      valid: false,
      blocked: true,
      requiresConfirmation: false,
      risk: 'blocked',
      permission: perm,
      before: authoritySatisfaction(account.owner),
      after: authoritySatisfaction(account.owner),
      errors: ['Owner authority is read-only in Banksia.'],
      warnings: []
    }
  }
  if (perm !== 'active' && perm !== 'posting') {
    errors.push('Only active and posting authorities can be queued here.')
  }
  if (!Array.isArray(operation) || operation[0] !== 'account_update' || !operation[1] || typeof operation[1] !== 'object') {
    errors.push('That authority change is not a valid account update.')
  }

  const body = operation?.[1] || {}
  const current = account?.[perm]
  const proposed = body?.[perm] || current
  const before = authoritySatisfaction(current)
  let after = authoritySatisfaction(proposed)

  let currentValid = true
  if (!errors.length) {
    try {
      validateAuthority(current, { label: label + ' authority', accountName: account.name })
    } catch {
      currentValid = false
    }
    try {
      const canonical = validateAuthority(proposed, { label: label + ' authority', accountName: account.name })
      after = authoritySatisfaction(canonical)
    } catch (error) {
      if (currentValid) {
        errors.push(error?.message || label + ' authority is not valid.')
      } else {
        // Existing test/legacy fixtures may contain placeholder keys. Validate
        // every entry the change introduces or alters instead of blocking on
        // untouched legacy entries the node accepted.
        const currentRows = new Map()
        for (const row of [...(Array.isArray(current?.key_auths) ? current.key_auths : []), ...(Array.isArray(current?.account_auths) ? current.account_auths : [])]) {
          currentRows.set(String(row?.[0] || ''), Number(row?.[1]) || 0)
        }
        for (const row of Array.isArray(proposed?.key_auths) ? proposed.key_auths : []) {
          const key = String(row?.[0] || '')
          const weight = Number(row?.[1]) || 0
          if (currentRows.has(key) && currentRows.get(key) === weight) continue
          if (!key || !HIVE_PUBLIC_KEY_RE.test(key)) errors.push(label + ' contains an invalid Hive public key.')
          if (!Number.isInteger(weight) || weight < 1 || weight > 65535) errors.push(label + ' key weight must be between 1 and 65535.')
        }
        for (const row of Array.isArray(proposed?.account_auths) ? proposed.account_auths : []) {
          const name = String(row?.[0] || '').toLowerCase()
          const weight = Number(row?.[1]) || 0
          if (currentRows.has(String(row?.[0] || '')) && currentRows.get(String(row?.[0] || '')) === weight) continue
          const nameError = validateAccountName(name)
          if (nameError) errors.push(label + ' account: ' + nameError)
          if (name === String(account.name).toLowerCase()) errors.push(label + ' cannot delegate to the account itself.')
          if (!Number.isInteger(weight) || weight < 1 || weight > 65535) errors.push(label + ' account weight must be between 1 and 65535.')
        }
        const seenKeys = new Set()
        for (const row of Array.isArray(proposed?.key_auths) ? proposed.key_auths : []) {
          const key = String(row?.[0] || '')
          if (seenKeys.has(key)) errors.push(label + ' contains a duplicate key entry.')
          seenKeys.add(key)
        }
        const seenAccounts = new Set()
        for (const row of Array.isArray(proposed?.account_auths) ? proposed.account_auths : []) {
          const name = String(row?.[0] || '')
          if (seenAccounts.has(name)) errors.push(label + ' contains a duplicate account entry.')
          seenAccounts.add(name)
        }
        // Drop the raw validator text; delta-specific messages above are used.
        if (!errors.length) after = authoritySatisfaction(proposed)
      }
    }
  }

  if (!errors.length) {
    const keyChanges = changedEntries(current?.key_auths, proposed?.key_auths, 'key')
    const accountChanges = changedEntries(current?.account_auths, proposed?.account_auths, 'account')
    const removedKeys = keyChanges.keyRemoved
    const removedAccounts = accountChanges.accountRemoved
    const addedKeys = keyChanges.keyAdded
    const changedWeights = [...keyChanges.keyChanged, ...accountChanges.accountChanged]

    if (removedKeys.length || removedAccounts.length) {
      warnings.push({
        code: 'removal',
        severity: 'critical',
        message: 'This change removes ' + (removedKeys.length + removedAccounts.length) + ' existing authority entry. Confirm you still have another signing path before queueing.'
      })
    }
    if (changedWeights.length) {
      warnings.push({
        code: 'weight-change',
        severity: 'warning',
        message: 'This change alters the weight of an existing authority entry. Confirm the new threshold can still be reached.'
      })
    }
    if (!after.satisfied) {
      errors.push(label + ' threshold ' + after.threshold + ' cannot be met by total weight ' + after.totalWeight + '.')
    }
    const selfDelegation = authorityAccounts(proposed).includes(String(account.name).toLowerCase())
    if (selfDelegation) {
      errors.push(label + ' authority cannot delegate to the account itself.')
    }
    warnings.push(...reusedKeys(account, perm, proposed))
    if (changedWeights.length && removedKeys.length === 0 && addedKeys.length === 0) {
      warnings.push({
        code: 'readd-existing-key',
        severity: 'warning',
        message: 'An existing authority entry was replaced with a new weight. Review the change before queueing.'
      })
    }
    const addedExistingAccount = accountChanges.accountAdded
      .filter(name => authorityAccounts(current).includes(name))
    if (addedExistingAccount.length) {
      warnings.push({
        code: 'account-weight-change',
        severity: 'warning',
        message: 'An existing account authority is being updated. Confirm the new weight is intended.'
      })
    }
    if (after.satisfied && after.margin <= 0 && after.totalWeight === after.threshold && removedKeys.length === 0 && changedWeights.length === 0) {
      warnings.push({
        code: 'no-threshold-margin',
        severity: 'info',
        message: 'The new total weight exactly meets the threshold for ' + label + '.'
      })
    }
  }

  const blocked = errors.length > 0
  const requiresConfirmation = !blocked && warnings.some(row => row.severity === 'critical' || row.severity === 'warning')
  const risk = blocked ? 'blocked' : requiresConfirmation ? 'confirm' : 'safe'
  return {
    valid: !blocked,
    blocked,
    requiresConfirmation,
    risk,
    permission: perm,
    label,
    before,
    after,
    errors,
    warnings,
    operations: operation ? [operation] : []
  }
}

export function preflightMessage (preflight) {
  const lines = []
  if (preflight?.before && preflight?.after) {
    lines.push(
      preflight.label + ' threshold ' + preflight.before.threshold + ' / ' + preflight.before.totalWeight + ' weight → ' +
      preflight.after.threshold + ' / ' + preflight.after.totalWeight + ' weight'
    )
    lines.push('Threshold met before: ' + (preflight.before.satisfied ? 'yes' : 'no') + '; after: ' + (preflight.after.satisfied ? 'yes' : 'no') + '.')
  }
  for (const row of preflight?.warnings || []) lines.push(row.message)
  for (const error of preflight?.errors || []) lines.push(error)
  return lines.join('\n')
}
