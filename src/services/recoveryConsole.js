// Pure information architecture for the recovery console.
//
// The recovery page has to serve a calm checkup, an active incident and a
// trustee opening a request link. This module decides which mode the visitor is
// in, which tab should open first, and which single action the page should lead
// with. It contains no Vue and no DOM so every rule is unit tested.

export const RECOVERY_CONSOLE_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'review', label: 'Review' },
  { id: 'recover', label: 'Recover' },
  { id: 'harden', label: 'Harden' }
]

export const RECOVERY_CONSOLE_MODE_LABELS = {
  checkup: 'Checkup',
  incident: 'Incident',
  trustee: 'Trustee'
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
  'open-owner-timeline': 'Review timeline',
  'open-recovery-window': 'Review recovery steps',
  'review-recovery-request': 'Review request',
  'change-recovery-account': 'Change recovery account',
  'review-recovery-account-change': 'Review pending change',
  'review-voting-rights': 'Review voting rights',
  'edit-owner-authority': 'Prepare owner change',
  'edit-active-authority': 'Edit active authority',
  'review-key-reuse': 'Review key reuse',
  'explain-recovery': 'See recovery options',
  'open-safety': 'Open safety check',
  'witness-settings': 'Open witness settings',
  'cancel-powerdown': 'Stop power-down',
  'review-recurring': 'Review recurring transfers',
  'review-orders': 'Review open orders',
  'review-savings': 'Review savings withdrawals',
  'review-withdraw-routes': 'Review withdrawal routes',
  'clear-proxy': 'Clear voting proxy',
  'mark-baseline': 'Mark authorities trusted',
  'open-key-age': 'Review key age',
  'open-owner-drill': 'Run owner key drill'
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
  return ACTION_LABELS[action] || 'Review'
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
        title: 'A recovery request is active',
        detail: 'Review the request and confirm it is the one you intended to file.',
        label: 'Review the request',
        action: 'review-recovery-request',
        tab: 'recover',
        anchor: 'recovery-trustee',
        tone: 'critical'
      }
    }
    return {
      title: hasIncomingPacket ? 'Verify this trustee request' : 'Verify and file a trustee request',
      detail: hasIncomingPacket
        ? 'Check the comparison code and owner proof, then file the request with your active key.'
        : 'Create a public request link, verify the owner proof and file it with your active key.',
      label: 'Open trustee request',
      action: 'review-recovery-request',
      tab: 'recover',
      anchor: 'recovery-trustee',
      tone: 'info'
    }
  }

  if (normalised === 'incident') {
    if (activeRequest) {
      const next = actionForFinding(find('recovery-request-active'), 'Review the request')
      if (next) return next
    }
    const mismatch = find('authority-baseline-mismatch')
    if (mismatch) return actionForFinding(mismatch, 'Review authority changes')
    const critical = list.find(finding => finding.severity === 'critical')
    if (critical) {
      return actionForFinding(critical) || {
        title: critical.label,
        detail: critical.detail,
        label: 'Review urgent signal',
        action: '',
        tab: 'review',
        anchor: 'recovery-findings',
        tone: 'critical'
      }
    }
    if (recoveryMode) {
      return {
        title: 'Recovery mode is on',
        detail: 'Auto-send is paused. Review the recovery steps and finish the incident before changing keys.',
        label: 'Review recovery steps',
        action: 'open-recovery-window',
        tab: 'recover',
        anchor: 'recovery-trustee',
        tone: 'warning'
      }
    }
    const warning = list.find(finding => finding.severity === 'warning')
    if (warning) return actionForFinding(warning, 'Review suggested action')
    return {
      title: 'No urgent signal found',
      detail: 'Nothing critical is visible right now. Review the authority timeline before you relax.',
      label: 'Review the timeline',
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
      title: 'Prove you still hold an owner key',
      detail: 'Run the local recovery drill. It verifies a signature against your owner authority without exposing the key.',
      label: 'Run owner key drill',
      action: 'open-owner-drill',
      tab: 'recover',
      anchor: 'recovery-drill',
      tone: 'info'
    }
  }
  if (!baseline?.fingerprint && isSelf) {
    return {
      title: 'Save a trusted authority baseline',
      detail: 'Mark the current public authorities as trusted so a later change is visible immediately.',
      label: 'Mark authorities trusted',
      action: 'mark-baseline',
      tab: 'harden',
      anchor: 'recovery-baseline',
      tone: 'info'
    }
  }
  if (keyAge?.hasAttention) {
    return {
      title: 'Some keys have not changed in a long time',
      detail: 'Review the owner, active, posting and memo ages. Banksia recommends only; it never rotates a key.',
      label: 'Review key age',
      action: 'open-key-age',
      tab: 'review',
      anchor: 'recovery-key-age',
      tone: 'warning'
    }
  }
  return {
    title: 'No urgent action',
    detail: 'Keep a recent owner key, a trustee you can reach and an offline backup. Review key hygiene when convenient.',
    label: 'Review key hygiene',
    action: 'open-key-age',
    tab: 'review',
    anchor: 'recovery-key-age',
    tone: 'low'
  }
}

export function recoveryModeLabel (mode) {
  return RECOVERY_CONSOLE_MODE_LABELS[normaliseMode(mode)]
}
