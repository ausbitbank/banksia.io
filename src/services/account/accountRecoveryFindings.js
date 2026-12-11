// Recovery findings derived from authorities, exposure and history.

import { normalizeAuthority } from '../authority'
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
      'Owner authority changed in the last 30 days',
      'The owner authority was updated ' + relativeDays(window.ownerUpdateMs, at) + '. If this was not you, use the recovery window now.',
      'open-owner-timeline',
      'owner',
      'shield'
    ))
  }

  if (window.status === 'window-open') {
    findings.push(finding(
      'recovery-window-open',
      window.daysLeft !== null && window.daysLeft <= 7 ? 'warning' : 'info',
      'Recovery window is open',
      'A previous owner authority is still eligible for another ' + Math.max(1, Math.ceil(window.daysLeft || 0)) + ' day' + (Math.ceil(window.daysLeft || 0) === 1 ? '' : 's') + '. Keep that old owner key available if you may need to recover.',
      'open-recovery-window',
      'owner',
      'lock_clock'
    ))
  }

  if (window.status === 'window-missing' && window.changedRecently) {
    findings.push(finding(
      'recovery-window-missing',
      'critical',
      'No previous owner authority is available',
      'The owner authority changed recently, but the chain returned no eligible previous owner authority. Account recovery may not be possible from this state.',
      'explain-recovery',
      'owner',
      'gpp_bad'
    ))
  }

  if (request) {
    findings.push(finding(
      'recovery-request-active',
      request.expired ? 'warning' : 'critical',
      request.expired ? 'A recovery request just expired' : 'A recovery request is active',
      request.expired
        ? 'The 24-hour request window has closed. Ask the recovery account to file a fresh request if recovery is still needed.'
        : 'A recovery request exists for this account. It expires in about ' + Math.max(1, Math.ceil(request.hoursLeft || 0)) + ' hour' + (Math.ceil(request.hoursLeft || 0) === 1 ? '' : 's') + '. Verify it with your recovery account.',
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
      'No explicit recovery account',
      'Without a listed recovery account, the top-voted witness at request time becomes the trustee. Set a trusted account you can actually contact.',
      'change-recovery-account',
      'owner',
      'person_alert'
    ))
  } else if (recoveryName === name) {
    findings.push(finding(
      'recovery-account-self',
      'critical',
      'The recovery account is this account',
      'An account cannot recover itself through the recovery flow. Set a separate trusted account.',
      'change-recovery-account',
      'owner',
      'gpp_bad'
    ))
  } else if (health.present && health.activeRecently === false) {
    findings.push(finding(
      'recovery-account-inactive',
      'warning',
      'The recovery account may be inactive',
      '@' + recoveryName + ' has no recent public activity (' + health.label.toLowerCase() + '). Confirm you can still reach its owner.',
      'change-recovery-account',
      'owner',
      'person_off'
    ))
  }

  if (pendingChange?.pending) {
    findings.push(finding(
      'recovery-account-pending',
      'warning',
      'Recovery account change is pending',
      'The recovery account is scheduled to become @' + pendingChange.recoveryAccount + ' in about ' + Math.max(1, Math.ceil(pendingChange.daysLeft || 0)) + ' days. Confirm this was you.',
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
      'This account was recovered before',
      'The last on-chain recovery was ' + relativeDays(lastRecoveryMs, at) + '. Review the current authorities if that was not recent.',
      'open-owner-timeline',
      'owner',
      'history'
    ))
  }

  if (pendingDeclineRights) {
    findings.push(finding(
      'voting-rights-pending',
      'warning',
      'Voting rights decline is pending',
      'Voting rights become permanently disabled after the 30-day delay. This was signed with owner authority.',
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
      'Owner authority includes an account',
      'An account authority on owner can take full control without a key. Use a key you control offline instead.',
      'edit-owner-authority',
      'owner',
      'group'
    ))
  }
  if (normalizeAuthority(account.active).accounts.length) {
    findings.push(finding(
      'active-account-authority',
      'warning',
      'Active authority includes an account',
      'That account can move funds and change active/posting permissions.',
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
      'A key is shared across accounts',
      shortKey(reference.key) + ' is used by ' + reference.accounts.length + ' accounts: ' + reference.accounts.map(item => '@' + item).join(', ') + '. A leak affects every account that shares it.',
      'review-key-reuse',
      '',
      'content_copy'
    ))
  }

  if (baseline?.fingerprint && baseline?.currentFingerprint && baseline.fingerprint !== baseline.currentFingerprint) {
    findings.push(finding(
      'authority-baseline-mismatch',
      'critical',
      'Authorities do not match your trusted baseline',
      'The owner, active, posting or memo authority changed since you marked this account as trusted. Review the timeline before signing anything.',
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
        'Authority changed outside this browser',
        'The most recent authority change is not in this browser’s local record. That can be normal if you use another tool, but verify it was you.',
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
        'Witness signing is disabled',
        'The null signing key is published, so this witness cannot sign blocks.',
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
        'The witness signing key is shared',
        'The block signing key is also used by another account authority. Rotate it and separate the keys.',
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
      'This account appears on a public warning list',
      warningList.matches.map(match => match.title).join(', ') + '. A warning is informational, not proof of compromise.',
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
