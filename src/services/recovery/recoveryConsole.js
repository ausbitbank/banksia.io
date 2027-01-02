// Pure information architecture for the recovery console.
//
// The recovery page has to serve a calm checkup, an active incident and a
// trustee opening a request link. This module decides which mode the visitor is
// in, which tab should open first, and which single action the page should lead
// with. It contains no Vue and no DOM so every rule is unit tested.

import { t } from '../../i18n'

export const RECOVERY_CONSOLE_TABS = [
  { id: 'overview', get label () { return t('accountHeader.tabOverview') } },
  { id: 'review', get label () { return t('recoveryFindingsCard.review') } },
  { id: 'recover', get label () { return t('recoveryConsole.tab.recover') } },
  { id: 'harden', get label () { return t('recoveryConsole.tab.harden') } }
]

export const RECOVERY_CONSOLE_MODE_LABELS = {
  get checkup () { return t('recoveryConsole.mode.checkup') },
  get incident () { return t('recoveryConsole.mode.incident') },
  get trustee () { return t('recoveryAccountCard.eyebrow') }
}

/**
 * Where an action lives. `anchor` is the element to scroll to after switching
 * tabs. Actions without an anchor route away from this page.
 */
export const RECOVERY_ACTION_TARGETS = {
  'open-owner-timeline': { tab: 'review', anchor: 'authority-timeline' },
  'open-recovery-window': { tab: 'recover', anchor: 'recovery-trustee' },
  'review-recovery-request': { tab: 'recover', anchor: 'recovery-trustee' },
  'change-recovery-account': { tab: 'recover', anchor: 'recovery-owner' },
  'review-recovery-account-change': { tab: 'recover', anchor: 'recovery-owner' },
  'review-voting-rights': { tab: 'recover', anchor: 'recovery-trustee' },
  'edit-owner-authority': { tab: 'recover', anchor: 'recovery-owner' },
  'review-key-reuse': { tab: 'review', anchor: 'recovery-key-reuse' },
  'explain-recovery': { tab: 'overview', anchor: 'recovery-explainer' },
  'cancel-powerdown': { tab: 'review', anchor: 'recovery-panic' },
  'review-recurring': { tab: 'review', anchor: 'recovery-panic' },
  'review-orders': { tab: 'review', anchor: 'recovery-panic' },
  'review-savings': { tab: 'review', anchor: 'recovery-panic' },
  'review-withdraw-routes': { tab: 'review', anchor: 'recovery-panic' },
  'clear-proxy': { tab: 'review', anchor: 'recovery-panic' },
  'mark-baseline': { tab: 'harden', anchor: 'recovery-baseline' },
  'open-key-age': { tab: 'review', anchor: 'recovery-key-age' },
  'open-owner-drill': { tab: 'recover', anchor: 'recovery-drill' },
  'review-notifications': { tab: 'harden', anchor: 'recovery-notifications' }
}

const ACTION_LABELS = {
  get 'open-owner-timeline' () { return t('recoveryConsole.action.openOwnerTimeline') },
  get 'open-recovery-window' () { return t('recoveryConsole.action.openRecoveryWindow') },
  get 'review-recovery-request' () { return t('recoveryConsole.action.reviewRecoveryRequest') },
  get 'change-recovery-account' () { return t('recoveryConsole.action.changeRecoveryAccount') },
  get 'review-recovery-account-change' () { return t('recoveryConsole.action.reviewRecoveryAccountChange') },
  get 'review-voting-rights' () { return t('recoveryConsole.action.reviewVotingRights') },
  get 'edit-owner-authority' () { return t('recoveryConsole.action.editOwnerAuthority') },
  get 'edit-active-authority' () { return t('recoveryConsole.action.editActiveAuthority') },
  get 'review-key-reuse' () { return t('recoveryConsole.action.reviewKeyReuse') },
  get 'explain-recovery' () { return t('recoveryConsole.action.explainRecovery') },
  get 'open-safety' () { return t('recoveryConsole.action.openSafety') },
  get 'witness-settings' () { return t('recoveryConsole.action.witnessSettings') },
  get 'cancel-powerdown' () { return t('recoveryConsole.action.cancelPowerdown') },
  get 'review-recurring' () { return t('recoveryConsole.action.reviewRecurring') },
  get 'review-orders' () { return t('recoveryConsole.action.reviewOrders') },
  get 'review-savings' () { return t('recoveryConsole.action.reviewSavings') },
  get 'review-withdraw-routes' () { return t('recoveryConsole.action.reviewWithdrawRoutes') },
  get 'clear-proxy' () { return t('recoveryConsole.action.clearProxy') },
  get 'mark-baseline' () { return t('recoveryConsole.action.markBaseline') },
  get 'open-key-age' () { return t('recoveryConsole.action.openKeyAge') },
  get 'open-owner-drill' () { return t('recoveryConsole.action.openOwnerDrill') }
}

const FINDING_TAB_FALLBACK = {
  'owner-change-recent': 'review',
  'recovery-window-open': 'recover',
  'recovery-window-missing': 'recover',
  'recovery-request-active': 'recover',
  'recovery-account-missing': 'recover',
  'recovery-account-self': 'recover',
  'recovery-account-inactive': 'recover',
  'recovery-account-pending': 'recover',
  'account-recovered': 'review',
  'voting-rights-pending': 'recover',
  'owner-account-authority': 'review',
  'active-account-authority': 'review',
  'authority-baseline-mismatch': 'review',
  'authority-outside-browser': 'review',
  'warning-list-match': 'review'
}

function normaliseMode (mode) {
  return RECOVERY_CONSOLE_MODE_LABELS[mode] ? mode : 'checkup'
}

export function recoveryActionTab (action = '') {
  return RECOVERY_ACTION_TARGETS[action]?.tab || 'review'
}

export function recoveryActionLabel (action = '') {
  return ACTION_LABELS[action] || t('recoveryFindingsCard.review')
}

export function recoveryFindingTab (finding = {}) {
  const target = RECOVERY_ACTION_TARGETS[finding?.action]
  if (target) return target.tab
  if (FINDING_TAB_FALLBACK[finding?.id]) return FINDING_TAB_FALLBACK[finding.id]
  if (String(finding?.id || '').startsWith('exposure-')) return 'review'
  if (String(finding?.id || '').startsWith('witness-')) return 'harden'
  return 'review'
}

/** Count the critical and warning findings hidden behind each tab. */
export function recoveryTabAlerts (findings = []) {
  const alerts = Object.fromEntries(RECOVERY_CONSOLE_TABS.map(tab => [tab.id, { critical: 0, warning: 0 }]))
  for (const finding of Array.isArray(findings) ? findings : []) {
    const severity = finding?.severity
    if (severity !== 'critical' && severity !== 'warning') continue
    const tab = recoveryFindingTab(finding)
    if (!alerts[tab]) continue
    alerts[tab][severity] += 1
  }
  return alerts
}

/**
 * Trustee wins over incident: a signed-in trustee with a packet should see the
 * filing workflow even if the account has other warnings. An incident is any
 * active recovery request, an active recovery-mode session, or a critical
 * finding. Everything else is a checkup.
 */
export function recoveryConsoleMode ({
  incomingPacket = null,
  signedIn = '',
  recoveryAccount = '',
  recoveryMode = false,
  findings = [],
  request = null
} = {}) {
  const trustee = String(recoveryAccount || '').trim().replace(/^@/, '').toLowerCase()
  const viewer = String(signedIn || '').trim().replace(/^@/, '').toLowerCase()
  if (incomingPacket || (trustee && viewer && viewer === trustee)) return 'trustee'
  if (recoveryMode || (request && !request.expired)) return 'incident'
  if ((Array.isArray(findings) ? findings : []).some(finding => finding?.severity === 'critical')) return 'incident'
  return 'checkup'
}

export function recoveryDefaultTab (mode = 'checkup') {
  const normalised = normaliseMode(mode)
  if (normalised === 'trustee') return 'recover'
  if (normalised === 'incident') return 'review'
  return 'overview'
}

function actionForFinding (finding, label) {
  if (!finding) return null
  const target = RECOVERY_ACTION_TARGETS[finding.action] || {}
  return {
    title: finding.label,
    detail: finding.detail,
    label: label || recoveryActionLabel(finding.action),
    action: finding.action || '',
    tab: recoveryFindingTab(finding),
    anchor: target.anchor || '',
    tone: finding.severity || 'info'
  }
}

/**
 * Choose the single next action. The page shows this in the hero; every other
 * feature stays reachable through the tabs.
 */
export function recoveryNextAction ({
  mode = 'checkup',
  findings = [],
  request = null,
  ownerVerification = null,
  baseline = null,
  keyAge = null,
  isSelf = false,
  recoveryMode = false,
  hasIncomingPacket = false
} = {}) {
  const normalised = normaliseMode(mode)
  const list = Array.isArray(findings) ? findings : []
  const find = id => list.find(finding => finding.id === id)
  const activeRequest = request && !request.expired

  if (normalised === 'trustee') {
    if (activeRequest) {
      return actionForFinding(find('recovery-request-active')) || {
        title: t('recoveryConsole.next.trusteeActiveTitle'),
        detail: t('recoveryConsole.next.trusteeActiveDetail'),
        label: t('recoveryConsole.next.reviewRequest'),
        action: 'review-recovery-request',
        tab: 'recover',
        anchor: 'recovery-trustee',
        tone: 'critical'
      }
    }
    return {
      title: hasIncomingPacket
        ? t('recoveryConsole.next.trusteeIncomingTitle')
        : t('recoveryConsole.next.trusteeFileTitle'),
      detail: hasIncomingPacket
        ? t('recoveryConsole.next.trusteeIncomingDetail')
        : t('recoveryConsole.next.trusteeFileDetail'),
      label: t('recoveryConsole.next.openTrusteeRequest'),
      action: 'review-recovery-request',
      tab: 'recover',
      anchor: 'recovery-trustee',
      tone: 'info'
    }
  }

  if (normalised === 'incident') {
    if (activeRequest) {
      const next = actionForFinding(find('recovery-request-active'), t('recoveryConsole.next.reviewRequest'))
      if (next) return next
    }
    const mismatch = find('authority-baseline-mismatch')
    if (mismatch) return actionForFinding(mismatch, t('recoveryConsole.next.reviewAuthorityChanges'))
    const critical = list.find(finding => finding.severity === 'critical')
    if (critical) {
      return actionForFinding(critical) || {
        title: critical.label,
        detail: critical.detail,
        label: t('recoveryConsole.next.reviewUrgent'),
        action: '',
        tab: 'review',
        anchor: 'recovery-findings',
        tone: 'critical'
      }
    }
    if (recoveryMode) {
      return {
        title: t('recoveryConsole.next.recoveryModeTitle'),
        detail: t('recoveryConsole.next.recoveryModeDetail'),
        label: t('recoveryConsole.action.openRecoveryWindow'),
        action: 'open-recovery-window',
        tab: 'recover',
        anchor: 'recovery-trustee',
        tone: 'warning'
      }
    }
    const warning = list.find(finding => finding.severity === 'warning')
    if (warning) return actionForFinding(warning, t('recoveryConsole.next.reviewSuggested'))
    return {
      title: t('recoveryConsole.next.noUrgentTitle'),
      detail: t('recoveryConsole.next.noUrgentDetail'),
      label: t('recoveryConsole.next.reviewTimeline'),
      action: 'open-owner-timeline',
      tab: 'review',
      anchor: 'authority-timeline',
      tone: 'low'
    }
  }

  const trusteeIssue = find('recovery-account-missing') || find('recovery-account-self') || find('recovery-account-inactive')
  if (trusteeIssue) return actionForFinding(trusteeIssue)
  if (!ownerVerification?.at && isSelf) {
    return {
      title: t('recoveryConsole.next.ownerDrillTitle'),
      detail: t('recoveryConsole.next.ownerDrillDetail'),
      label: t('recoveryConsole.action.openOwnerDrill'),
      action: 'open-owner-drill',
      tab: 'recover',
      anchor: 'recovery-drill',
      tone: 'info'
    }
  }
  if (!baseline?.fingerprint && isSelf) {
    return {
      title: t('recoveryConsole.next.baselineTitle'),
      detail: t('recoveryConsole.next.baselineDetail'),
      label: t('recoveryConsole.action.markBaseline'),
      action: 'mark-baseline',
      tab: 'harden',
      anchor: 'recovery-baseline',
      tone: 'info'
    }
  }
  if (keyAge?.hasAttention) {
    return {
      title: t('recoveryConsole.next.keyAgeTitle'),
      detail: t('recoveryConsole.next.keyAgeDetail'),
      label: t('recoveryConsole.action.openKeyAge'),
      action: 'open-key-age',
      tab: 'review',
      anchor: 'recovery-key-age',
      tone: 'warning'
    }
  }
  return {
    title: t('recoveryConsole.next.noActionTitle'),
    detail: t('recoveryConsole.next.noActionDetail'),
    label: t('recoveryConsole.next.reviewHygiene'),
    action: 'open-key-age',
    tab: 'review',
    anchor: 'recovery-key-age',
    tone: 'low'
  }
}

export function recoveryModeLabel (mode) {
  return RECOVERY_CONSOLE_MODE_LABELS[normaliseMode(mode)]
}
