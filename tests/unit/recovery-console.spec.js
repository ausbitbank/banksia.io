import { describe, expect, it } from 'vitest'
import {
  RECOVERY_CONSOLE_TABS,
  recoveryActionLabel,
  recoveryActionTab,
  recoveryConsoleMode,
  recoveryDefaultTab,
  recoveryFindingTab,
  recoveryModeLabel,
  recoveryNextAction,
  recoveryTabAlerts
} from '../../src/services/recovery/recoveryConsole'

const FUTURE = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString()

function finding (id, severity = 'warning', action = '') {
  return { id, severity, action, label: id, detail: id + ' detail' }
}

function request (overrides = {}) {
  return { account_to_recover: 'alice', expires: FUTURE, ...overrides }
}

describe('recovery console modes', () => {
  it('prioritises the trustee view over an incident', () => {
    expect(recoveryConsoleMode({
      incomingPacket: { a: 'alice' },
      signedIn: 'alice',
      recoveryAccount: 'trusted',
      findings: [finding('x', 'critical')]
    })).toBe('trustee')
    expect(recoveryConsoleMode({
      signedIn: 'trusted',
      recoveryAccount: 'trusted',
      findings: [finding('x', 'critical')]
    })).toBe('trustee')
  })

  it('treats an active request, recovery mode or a critical finding as an incident', () => {
    expect(recoveryConsoleMode({ request: request() })).toBe('incident')
    expect(recoveryConsoleMode({ recoveryMode: true })).toBe('incident')
    expect(recoveryConsoleMode({ findings: [finding('x', 'critical')] })).toBe('incident')
    expect(recoveryConsoleMode({ findings: [finding('x', 'warning')] })).toBe('checkup')
  })

  it('opens the tab that matches the mode', () => {
    expect(recoveryDefaultTab('trustee')).toBe('recover')
    expect(recoveryDefaultTab('incident')).toBe('review')
    expect(recoveryDefaultTab('checkup')).toBe('overview')
    expect(recoveryModeLabel('incident')).toBe('Incident')
  })
})

describe('recovery console action routing', () => {
  it('maps findings and actions to a tab', () => {
    expect(recoveryActionTab('open-owner-timeline')).toBe('review')
    expect(recoveryActionTab('review-recovery-request')).toBe('recover')
    expect(recoveryActionTab('mark-baseline')).toBe('harden')
    expect(recoveryActionTab('unknown-action')).toBe('review')

    expect(recoveryFindingTab(finding('authority-baseline-mismatch', 'critical', 'open-owner-timeline'))).toBe('review')
    expect(recoveryFindingTab(finding('recovery-request-active', 'critical', 'review-recovery-request'))).toBe('recover')
    expect(recoveryFindingTab(finding('witness-signing-disabled', 'critical', 'witness-settings'))).toBe('harden')
    expect(recoveryFindingTab(finding('exposure-powerdown', 'warning', 'cancel-powerdown'))).toBe('review')
    expect(recoveryFindingTab({ id: 'something-unknown' })).toBe('review')
  })

  it('labels known actions and falls back honestly', () => {
    expect(recoveryActionLabel('cancel-powerdown')).toBe('Stop power-down')
    expect(recoveryActionLabel('made-up')).toBe('Review')
  })

  it('counts critical and warning findings per tab', () => {
    const alerts = recoveryTabAlerts([
      finding('authority-baseline-mismatch', 'critical', 'open-owner-timeline'),
      finding('recovery-request-active', 'critical', 'review-recovery-request'),
      finding('key-reused-STM', 'warning', 'review-key-reuse'),
      finding('warning-list-match', 'info', 'open-safety'),
      finding('witness-signing-disabled', 'critical', 'witness-settings')
    ])
    expect(alerts.review).toEqual({ critical: 1, warning: 1 })
    expect(alerts.recover).toEqual({ critical: 1, warning: 0 })
    expect(alerts.harden).toEqual({ critical: 1, warning: 0 })
    expect(alerts.overview).toEqual({ critical: 0, warning: 0 })
  })
})

describe('recovery console next action', () => {
  it('leads a trustee with an active request to the request', () => {
    const next = recoveryNextAction({
      mode: 'trustee',
      request: request(),
      findings: [finding('recovery-request-active', 'critical', 'review-recovery-request')]
    })
    expect(next).toMatchObject({
      label: 'Review request',
      action: 'review-recovery-request',
      tab: 'recover',
      anchor: 'recovery-trustee'
    })
  })

  it('leads a trustee without a request into the filing workflow', () => {
    expect(recoveryNextAction({ mode: 'trustee' })).toMatchObject({
      label: 'Open trustee request',
      tab: 'recover'
    })
  })

  it('puts an active request before other incident findings', () => {
    const next = recoveryNextAction({
      mode: 'incident',
      request: request(),
      findings: [
        finding('authority-baseline-mismatch', 'critical', 'open-owner-timeline'),
        finding('recovery-request-active', 'critical', 'review-recovery-request')
      ]
    })
    expect(next.label).toBe('Review the request')
    expect(next.tab).toBe('recover')
  })

  it('prioritises a baseline mismatch over other critical findings', () => {
    const next = recoveryNextAction({
      mode: 'incident',
      findings: [
        finding('owner-account-authority', 'critical', 'edit-owner-authority'),
        finding('authority-baseline-mismatch', 'critical', 'open-owner-timeline')
      ]
    })
    expect(next.label).toBe('Review authority changes')
    expect(next.tab).toBe('review')
  })

  it('leads an incident with recovery mode on to the recovery steps', () => {
    const next = recoveryNextAction({ mode: 'incident', recoveryMode: true })
    expect(next).toMatchObject({ title: 'Recovery mode is on', tab: 'recover', anchor: 'recovery-trustee' })
  })

  it('suggests the trustee, owner drill, baseline and key age in checkup order', () => {
    const trustee = recoveryNextAction({
      mode: 'checkup',
      findings: [finding('recovery-account-missing', 'warning', 'change-recovery-account')],
      isSelf: true
    })
    expect(trustee.label).toBe('Change recovery account')

    const drill = recoveryNextAction({ mode: 'checkup', isSelf: true })
    expect(drill.label).toBe('Run owner key drill')

    const baseline = recoveryNextAction({
      mode: 'checkup',
      isSelf: true,
      ownerVerification: { at: 1 }
    })
    expect(baseline.label).toBe('Mark authorities trusted')

    const keyAge = recoveryNextAction({
      mode: 'checkup',
      ownerVerification: { at: 1 },
      baseline: { fingerprint: 'abc' },
      keyAge: { hasAttention: true }
    })
    expect(keyAge.label).toBe('Review key age')
  })

  it('does not offer self-only actions to a signed-out viewer', () => {
    const next = recoveryNextAction({ mode: 'checkup', isSelf: false })
    expect(next.label).toBe('Review key hygiene')
  })

  it('has a stable tab list for the page', () => {
    expect(RECOVERY_CONSOLE_TABS.map(tab => tab.id)).toEqual(['overview', 'review', 'recover', 'harden'])
  })
})
