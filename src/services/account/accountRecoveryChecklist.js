// Recovery readiness level and checklist.

import { normalizeAuthority } from '../authority'
import {
  describeAuthority,
  normalizeAccountName,
  normalizePendingRecoveryChange,
  normalizeRecoveryRequest,
  recoveryAccountHealth,
  recoveryWindow
} from './accountRecoveryHistory'


export function recoveryLevel (findings = []) {
  const list = Array.isArray(findings) ? findings : []
  if (list.some(item => item.severity === 'critical')) return 'urgent'
  if (list.some(item => item.severity === 'warning')) return 'review'
  return 'low'
}

export function recoveryLevelLabel (level) {
  if (level === 'urgent') return 'Urgent signals'
  if (level === 'review') return 'Review suggested'
  if (level === 'unknown') return 'Could not check'
  return 'No recovery warnings'
}

function checklistItem (id, status, label, detail, action = '') {
  return { id, status, label, detail, action }
}

/**
 * A readiness checklist. The result is deliberately modest: it describes what
 * is observable, not whether the owner still has a private key.
 */
export function recoveryChecklist ({
  account = null,
  ownerHistory = [],
  recoveryRequest = null,
  pendingRecoveryChange = null,
  recoveryAccount = null,
  baseline = null,
  ownerVerification = null,
  exposures = null,
  keyReferences = [],
  withdrawRoutes = null,
  witness = null,
  now = Date.now()
} = {}) {
  if (!account) return { items: [], ok: 0, warn: 0, bad: 0, unknown: 0, total: 0, label: 'Not checked' }
  const at = Number(now) || Date.now()
  const items = []
  const owner = normalizeAuthority(account.owner)
  const active = normalizeAuthority(account.active)
  const posting = normalizeAuthority(account.posting)
  const ownerKeys = new Set(owner.keys.map(row => row.key))
  const activeKeys = new Set(active.keys.map(row => row.key))
  const postingKeys = new Set(posting.keys.map(row => row.key))
  const window = recoveryWindow({ account, ownerHistory, now: at })
  const health = recoveryAccountHealth(recoveryAccount, { now: at })
  const request = normalizeRecoveryRequest(recoveryRequest, { now: at })
  const pending = normalizePendingRecoveryChange(pendingRecoveryChange, { now: at })
  const recoveryName = normalizeAccountName(account.recovery_account)

  items.push(checklistItem(
    'owner-present',
    owner.keys.length || owner.accounts.length ? 'ok' : 'bad',
    'Owner authority exists',
    owner.keys.length || owner.accounts.length
      ? describeAuthority(account.owner).summary
      : 'No owner key or account is set. Authority changes may be impossible.'
  ))

  const shared = [...ownerKeys].filter(key => activeKeys.has(key) || postingKeys.has(key))
  items.push(checklistItem(
    'owner-separate',
    shared.length ? 'warn' : 'ok',
    'Owner key is separate',
    shared.length ? 'A key is reused across owner and another permission.' : 'Owner uses a distinct key.'
  ))

  items.push(checklistItem(
    'recovery-account',
    !recoveryName ? 'warn' : recoveryName === normalizeAccountName(account.name) ? 'bad' : 'ok',
    'Recovery account is set',
    !recoveryName
      ? 'No explicit trustee. The top witness at request time becomes the fallback.'
      : recoveryName === normalizeAccountName(account.name)
        ? 'The account is its own recovery account, which disables the recovery flow.'
        : '@' + recoveryName + ' is the listed trustee.'
  ))

  items.push(checklistItem(
    'recovery-account-active',
    health.activeRecently === null ? 'unknown' : health.activeRecently ? 'ok' : 'warn',
    'Recovery account looks reachable',
    health.present ? health.label + (health.daysSinceActive === null ? '' : ' · ' + Math.round(health.daysSinceActive) + ' days since public activity') : 'Recovery account data was not loaded.'
  ))

  items.push(checklistItem(
    'recovery-request',
    request && !request.expired ? 'warn' : 'ok',
    'No unexpected recovery request',
    request && !request.expired
      ? 'A request expires in about ' + Math.max(1, Math.ceil(request.hoursLeft || 0)) + ' hours.'
      : 'No active recovery request.'
  ))

  items.push(checklistItem(
    'recovery-change',
    pending?.pending ? 'warn' : 'ok',
    'No pending recovery account change',
    pending?.pending
      ? 'Scheduled to change to @' + pending.recoveryAccount + ' in about ' + Math.ceil(pending.daysLeft || 0) + ' days.'
      : 'No pending recovery account change.'
  ))

  items.push(checklistItem(
    'owner-window',
    window.status === 'window-missing' ? 'bad' : window.status === 'window-open' ? 'warn' : 'ok',
    'Previous owner authority is available',
    window.status === 'window-open'
      ? 'An old owner authority remains eligible for another ' + Math.max(1, Math.ceil(window.daysLeft || 0)) + ' days.'
      : window.status === 'window-missing'
        ? 'No previous owner authority was returned. Recovery may not be possible.'
        : 'No recent owner change needs a recovery window.'
  ))

  items.push(checklistItem(
    'baseline',
    baseline?.fingerprint ? 'ok' : 'warn',
    'Authority baseline saved',
    baseline?.fingerprint
      ? 'A trusted public authority fingerprint is stored in this browser.'
      : 'Mark the current authorities as trusted after reviewing them.'
  ))

  items.push(checklistItem(
    'owner-drill',
    ownerVerification?.at ? 'ok' : 'unknown',
    'Owner key possession proven',
    ownerVerification?.at
      ? 'A signed challenge was verified on this device. It proves the key was held at that time, not that it is still held now.'
      : 'Run the recovery drill to prove you still hold an owner key without revealing it.'
  ))

  const reused = keyReferences.filter(reference => reference.reused)
  items.push(checklistItem(
    'key-reuse',
    keyReferences.length === 0 ? 'unknown' : reused.length ? 'warn' : 'ok',
    'Keys are not shared across accounts',
    keyReferences.length === 0
      ? 'Key reuse was not checked.'
      : reused.length
        ? reused.length + ' key' + (reused.length === 1 ? ' is' : 's are') + ' shared with another account.'
        : 'No key reuse was found across the checked keys.'
  ))

  items.push(checklistItem(
    'draining',
    exposures?.checked === false ? 'unknown' : exposures?.count ? 'warn' : 'ok',
    'No obvious draining mechanism',
    exposures?.checked === false
      ? 'At least one exposure check failed, so open orders, recurring transfers or savings withdrawals cannot be ruled out.'
      : exposures?.count
        ? exposures.count + ' open mechanism' + (exposures.count === 1 ? '' : 's') + ' could still move or influence funds.'
        : 'No power-down, open recurring transfer, order or savings withdrawal was found.'
  ))

  const ownerName = normalizeAccountName(account.name)
  const routes = Array.isArray(withdrawRoutes) ? withdrawRoutes : null
  const externalRoutes = routes
    ? routes.filter(route => Number(route?.percent) > 0 && normalizeAccountName(route?.to_account || route?.to) !== ownerName)
    : []
  items.push(checklistItem(
    'withdraw-routes',
    routes === null ? 'unknown' : externalRoutes.length ? 'warn' : 'ok',
    'Withdrawal routes point to you',
    routes === null
      ? 'Withdrawal routes were not read.'
      : externalRoutes.length
        ? externalRoutes.map(route => (Number(route.percent) / 100) + '% to @' + normalizeAccountName(route.to_account || route.to)).join(', ') + ' would receive the Hive Power withdrawal.'
        : 'No withdrawal route sends Hive Power to another account.'
  ))

  if (witness) {
    const disabled = witness.signing_key === 'STM1111111111111111111111111111111114T1Anm'
    items.push(checklistItem(
      'witness-signing',
      disabled ? 'bad' : 'ok',
      'Witness signing key is healthy',
      disabled ? 'The null signing key is published.' : 'A block signing key is configured.'
    ))
  }

  const summary = items.reduce((acc, item) => {
    acc[item.status] += 1
    return acc
  }, { ok: 0, warn: 0, bad: 0, unknown: 0 })

  return {
    items,
    ...summary,
    total: items.length,
    label: summary.bad
      ? 'Action needed'
      : summary.warn
        ? 'Review suggested'
        : summary.unknown
          ? 'Partly checked'
          : 'Checklist clear'
  }
}
