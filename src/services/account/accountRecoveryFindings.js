// Recovery findings derived from authorities, exposure and history.

import { normalizeAuthority } from '../authority'
import { t } from '../../i18n'
import {
  RECOVERY_WINDOW_MS,
  SEVERITY_ORDER,
  normalizeAccountName,
  normalizePendingRecoveryChange,
  normalizeRecoveryRequest,
  parseChainTime,
  recoveryAccountHealth,
  recoveryWindow,
  relativeDays,
  shortKey
} from './accountRecoveryHistory'

function finding (id, severity, label, detail, action = '', authority = '', icon = 'info') {
  return { id, severity, label, detail, action, authority, icon }
}

export function recoveryFindings ({
  account = null,
  ownerHistory = [],
  recoveryRequest = null,
  pendingRecoveryChange = null,
  pendingDeclineRights = false,
  recoveryAccount = null,
  baseline = null,
  timeline = [],
  exposures = null,
  keyReferences = [],
  witness = null,
  warningList = null,
  knownChanges = [],
  now = Date.now()
} = {}) {
  if (!account) return []
  const at = Number(now) || Date.now()
  const name = normalizeAccountName(account.name)
  const findings = []
  const window = recoveryWindow({ account, ownerHistory, now: at })
  const request = normalizeRecoveryRequest(recoveryRequest, { now: at })
  const pendingChange = normalizePendingRecoveryChange(pendingRecoveryChange, { now: at })
  const health = recoveryAccountHealth(recoveryAccount, { now: at })
  const recentLimit = at - RECOVERY_WINDOW_MS

  if (window.changedRecently) {
    findings.push(finding(
      'owner-change-recent',
      'warning',
      t('accountRecoveryFindings.ownerRecent.title'),
      t('accountRecoveryFindings.ownerRecent.detail', { time: relativeDays(window.ownerUpdateMs, at) }),
      'open-owner-timeline',
      'owner',
      'shield'
    ))
  }

  if (window.status === 'window-open') {
    findings.push(finding(
      'recovery-window-open',
      window.daysLeft !== null && window.daysLeft <= 7 ? 'warning' : 'info',
      t('accountRecoveryFindings.windowOpen.title'),
      t('accountRecoveryFindings.windowOpen.detail', {
        count: Math.max(1, Math.ceil(window.daysLeft || 0)),
        days: Math.max(1, Math.ceil(window.daysLeft || 0))
      }),
      'open-recovery-window',
      'owner',
      'lock_clock'
    ))
  }

  if (window.status === 'window-missing' && window.changedRecently) {
    findings.push(finding(
      'recovery-window-missing',
      'critical',
      t('accountRecoveryFindings.windowMissing.title'),
      t('accountRecoveryFindings.windowMissing.detail'),
      'explain-recovery',
      'owner',
      'gpp_bad'
    ))
  }

  if (request) {
    findings.push(finding(
      'recovery-request-active',
      request.expired ? 'warning' : 'critical',
      request.expired
        ? t('accountRecoveryFindings.request.expiredTitle')
        : t('accountRecoveryFindings.request.activeTitle'),
      request.expired
        ? t('accountRecoveryFindings.request.expiredDetail')
        : t('accountRecoveryFindings.request.activeDetail', {
          count: Math.max(1, Math.ceil(request.hoursLeft || 0)),
          hours: Math.max(1, Math.ceil(request.hoursLeft || 0))
        }),
      'review-recovery-request',
      'none',
      'support_agent'
    ))
  }

  const recoveryName = normalizeAccountName(account.recovery_account)
  if (!recoveryName) {
    findings.push(finding(
      'recovery-account-missing',
      'warning',
      t('recoveryAccountCard.noExplicit'),
      t('accountRecoveryFindings.recoveryAccountMissing.detail'),
      'change-recovery-account',
      'owner',
      'person_alert'
    ))
  } else if (recoveryName === name) {
    findings.push(finding(
      'recovery-account-self',
      'critical',
      t('accountRecoveryFindings.recoveryAccountSelf.title'),
      t('accountRecoveryFindings.recoveryAccountSelf.detail'),
      'change-recovery-account',
      'owner',
      'gpp_bad'
    ))
  } else if (health.present && health.activeRecently === false) {
    findings.push(finding(
      'recovery-account-inactive',
      'warning',
      t('accountRecoveryFindings.recoveryAccountInactive.title'),
      t('accountRecoveryFindings.recoveryAccountInactive.detail', {
        account: recoveryName,
        health: health.label.toLowerCase()
      }),
      'change-recovery-account',
      'owner',
      'person_off'
    ))
  }

  if (pendingChange?.pending) {
    findings.push(finding(
      'recovery-account-pending',
      'warning',
      t('accountRecoveryFindings.recoveryAccountPending.title'),
      t('accountRecoveryFindings.recoveryAccountPending.detail', {
        account: pendingChange.recoveryAccount,
        days: Math.max(1, Math.ceil(pendingChange.daysLeft || 0))
      }),
      'review-recovery-account-change',
      'owner',
      'swap_horiz'
    ))
  }

  const lastRecoveryMs = parseChainTime(account.last_account_recovery)
  if (lastRecoveryMs !== null) {
    findings.push(finding(
      'account-recovered',
      'info',
      t('accountRecoveryFindings.recovered.title'),
      t('accountRecoveryFindings.recovered.detail', { time: relativeDays(lastRecoveryMs, at) }),
      'open-owner-timeline',
      'owner',
      'history'
    ))
  }

  if (pendingDeclineRights) {
    findings.push(finding(
      'voting-rights-pending',
      'warning',
      t('accountRecoveryFindings.declineRights.title'),
      t('accountRecoveryFindings.declineRights.detail'),
      'review-voting-rights',
      'owner',
      'how_to_vote'
    ))
  }

  const owner = normalizeAuthority(account.owner)
  if (owner.accounts.length) {
    findings.push(finding(
      'owner-account-authority',
      'critical',
      t('accountRecoveryFindings.ownerAccount.title'),
      t('accountRecoveryFindings.ownerAccount.detail'),
      'edit-owner-authority',
      'owner',
      'group'
    ))
  }
  if (normalizeAuthority(account.active).accounts.length) {
    findings.push(finding(
      'active-account-authority',
      'warning',
      t('accountRecoveryFindings.activeAccount.title'),
      t('accountRecoveryFindings.activeAccount.detail'),
      'edit-active-authority',
      'active',
      'group'
    ))
  }

  for (const reference of keyReferences) {
    if (!reference?.reused) continue
    findings.push(finding(
      'key-reused-' + reference.key,
      'warning',
      t('accountRecoveryFindings.keyReuse.title'),
      t('accountRecoveryFindings.keyReuse.detail', {
        key: shortKey(reference.key),
        count: reference.accounts.length,
        accounts: reference.accounts.map(item => '@' + item).join(', ')
      }),
      'review-key-reuse',
      '',
      'content_copy'
    ))
  }

  if (baseline?.fingerprint && baseline?.currentFingerprint && baseline.fingerprint !== baseline.currentFingerprint) {
    findings.push(finding(
      'authority-baseline-mismatch',
      'critical',
      t('accountRecoveryFindings.baseline.title'),
      t('accountRecoveryFindings.baseline.detail'),
      'open-owner-timeline',
      'owner',
      'fingerprint'
    ))
  }

  if (knownChanges.length) {
    const recentAuthority = timeline.find(event => event.kind === 'authority' && event.timestampMs >= recentLimit)
    if (recentAuthority && !knownChanges.some(row => row.txId && row.txId === recentAuthority.txId)) {
      findings.push(finding(
        'authority-outside-browser',
        'warning',
        t('accountRecoveryFindings.outsideBrowser.title'),
        t('accountRecoveryFindings.outsideBrowser.detail'),
        'open-owner-timeline',
        'owner',
        'travel_explore'
      ))
    }
  }

  for (const item of exposures?.items || []) {
    findings.push(finding(
      'exposure-' + item.id,
      item.severity,
      item.label,
      item.detail,
      item.action,
      item.authority,
      'warning_amber'
    ))
  }

  if (witness) {
    if (witness.signing_key === 'STM1111111111111111111111111111111114T1Anm') {
      findings.push(finding(
        'witness-signing-disabled',
        'critical',
        t('accountRecoveryFindings.witnessDisabled.title'),
        t('accountRecoveryFindings.witnessDisabled.detail'),
        'witness-settings',
        'active',
        'key_off'
      ))
    }
    const witnessReuse = keyReferences.find(reference => reference.key === witness.signing_key && reference.reused)
    if (witnessReuse) {
      findings.push(finding(
        'witness-signing-reused',
        'critical',
        t('accountRecoveryFindings.witnessReuse.title'),
        t('accountRecoveryFindings.witnessReuse.detail'),
        'witness-settings',
        'active',
        'content_copy'
      ))
    }
  }

  if (warningList?.hasWarnings) {
    findings.push(finding(
      'warning-list-match',
      'info',
      t('accountRecoveryFindings.warningList.title'),
      t('accountRecoveryFindings.warningList.detail', {
        matches: warningList.matches.map(match => match.title).join(', ')
      }),
      'open-safety',
      '',
      'flag'
    ))
  }

  return findings.sort((a, b) => {
    const severity = (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
    return severity || String(a.label).localeCompare(String(b.label))
  })
}
