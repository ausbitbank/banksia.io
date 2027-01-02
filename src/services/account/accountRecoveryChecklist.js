// Recovery readiness level and checklist.

import { normalizeAuthority } from '../authority'
import { t } from '../../i18n'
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
  if (level === 'urgent') return t('accountRecoveryChecklist.level.urgent')
  if (level === 'review') return t('authorityRiskCard.reviewSuggested')
  if (level === 'unknown') return t('accountRecoveryChecklist.level.unknown')
  return t('recoveryConsoleHero.noWarnings')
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
  if (!account) return { items: [], ok: 0, warn: 0, bad: 0, unknown: 0, total: 0, label: t('widgetNodeHealth.notChecked') }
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
    t('accountRecoveryChecklist.ownerPresent.label'),
    owner.keys.length || owner.accounts.length
      ? describeAuthority(account.owner).summary
      : t('accountRecoveryChecklist.ownerPresent.missing')
  ))

  const shared = [...ownerKeys].filter(key => activeKeys.has(key) || postingKeys.has(key))
  items.push(checklistItem(
    'owner-separate',
    shared.length ? 'warn' : 'ok',
    t('accountRecoveryChecklist.ownerSeparate.label'),
    shared.length
      ? t('accountRecoveryChecklist.ownerSeparate.reused')
      : t('accountRecoveryChecklist.ownerSeparate.distinct')
  ))

  items.push(checklistItem(
    'recovery-account',
    !recoveryName ? 'warn' : recoveryName === normalizeAccountName(account.name) ? 'bad' : 'ok',
    t('accountRecoveryChecklist.recoveryAccount.label'),
    !recoveryName
      ? t('accountRecoveryChecklist.recoveryAccount.noTrustee')
      : recoveryName === normalizeAccountName(account.name)
        ? t('accountRecoveryChecklist.recoveryAccount.self')
        : t('accountRecoveryChecklist.recoveryAccount.trustee', { account: recoveryName })
  ))

  items.push(checklistItem(
    'recovery-account-active',
    health.activeRecently === null ? 'unknown' : health.activeRecently ? 'ok' : 'warn',
    t('accountRecoveryChecklist.recoveryActive.label'),
    health.present
      ? health.daysSinceActive === null
        ? health.label
        : t('accountRecoveryChecklist.recoveryActive.withDays', {
          label: health.label,
          days: Math.round(health.daysSinceActive)
        })
      : t('accountRecoveryChecklist.recoveryActive.notLoaded')
  ))

  items.push(checklistItem(
    'recovery-request',
    request && !request.expired ? 'warn' : 'ok',
    t('accountRecoveryChecklist.recoveryRequest.label'),
    request && !request.expired
      ? t('accountRecoveryChecklist.recoveryRequest.active', {
        hours: Math.max(1, Math.ceil(request.hoursLeft || 0))
      })
      : t('accountRecoveryChecklist.recoveryRequest.none')
  ))

  items.push(checklistItem(
    'recovery-change',
    pending?.pending ? 'warn' : 'ok',
    t('accountRecoveryChecklist.recoveryChange.label'),
    pending?.pending
      ? t('accountRecoveryChecklist.recoveryChange.scheduled', {
        account: pending.recoveryAccount,
        days: Math.ceil(pending.daysLeft || 0)
      })
      : t('accountRecoveryChecklist.recoveryChange.none')
  ))

  items.push(checklistItem(
    'owner-window',
    window.status === 'window-missing' ? 'bad' : window.status === 'window-open' ? 'warn' : 'ok',
    t('accountRecoveryChecklist.ownerWindow.label'),
    window.status === 'window-open'
      ? t('accountRecoveryChecklist.ownerWindow.open', {
        days: Math.max(1, Math.ceil(window.daysLeft || 0))
      })
      : window.status === 'window-missing'
        ? t('accountRecoveryChecklist.ownerWindow.missing')
        : t('accountRecoveryChecklist.ownerWindow.none')
  ))

  items.push(checklistItem(
    'baseline',
    baseline?.fingerprint ? 'ok' : 'warn',
    t('accountRecoveryChecklist.baseline.label'),
    baseline?.fingerprint
      ? t('accountRecoveryChecklist.baseline.saved')
      : t('accountRecoveryChecklist.baseline.prompt')
  ))

  items.push(checklistItem(
    'owner-drill',
    ownerVerification?.at ? 'ok' : 'unknown',
    t('accountRecoveryChecklist.ownerDrill.label'),
    ownerVerification?.at
      ? t('accountRecoveryChecklist.ownerDrill.verified')
      : t('accountRecoveryChecklist.ownerDrill.prompt')
  ))

  const reused = keyReferences.filter(reference => reference.reused)
  items.push(checklistItem(
    'key-reuse',
    keyReferences.length === 0 ? 'unknown' : reused.length ? 'warn' : 'ok',
    t('accountRecoveryChecklist.keyReuse.label'),
    keyReferences.length === 0
      ? t('recovery.keyReuseNotChecked')
      : reused.length
        ? t('accountRecoveryChecklist.keyReuse.shared', { count: reused.length })
        : t('accountRecoveryChecklist.keyReuse.none')
  ))

  items.push(checklistItem(
    'draining',
    exposures?.checked === false ? 'unknown' : exposures?.count ? 'warn' : 'ok',
    t('accountRecoveryChecklist.draining.label'),
    exposures?.checked === false
      ? t('accountRecoveryChecklist.draining.failed')
      : exposures?.count
        ? t('accountRecoveryChecklist.draining.open', { count: exposures.count })
        : t('accountRecoveryChecklist.draining.none')
  ))

  const ownerName = normalizeAccountName(account.name)
  const routes = Array.isArray(withdrawRoutes) ? withdrawRoutes : null
  const externalRoutes = routes
    ? routes.filter(route => Number(route?.percent) > 0 && normalizeAccountName(route?.to_account || route?.to) !== ownerName)
    : []
  items.push(checklistItem(
    'withdraw-routes',
    routes === null ? 'unknown' : externalRoutes.length ? 'warn' : 'ok',
    t('accountRecoveryChecklist.routes.label'),
    routes === null
      ? t('accountRecoveryChecklist.routes.unread')
      : externalRoutes.length
        ? t('accountRecoveryChecklist.routes.external', {
          routes: externalRoutes.map(route => (Number(route.percent) / 100) + '% to @' + normalizeAccountName(route.to_account || route.to)).join(', ')
        })
        : t('accountRecoveryChecklist.routes.none')
  ))

  if (witness) {
    const disabled = witness.signing_key === 'STM1111111111111111111111111111111114T1Anm'
    items.push(checklistItem(
      'witness-signing',
      disabled ? 'bad' : 'ok',
      t('accountRecoveryChecklist.witness.label'),
      disabled
        ? t('accountRecoveryChecklist.witness.null')
        : t('accountRecoveryChecklist.witness.configured')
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
      ? t('accountRecoveryChecklist.summary.actionNeeded')
      : summary.warn
        ? t('authorityRiskCard.reviewSuggested')
        : summary.unknown
          ? t('accountRecoveryChecklist.summary.partly')
          : t('accountRecoveryChecklist.summary.clear')
  }
}
