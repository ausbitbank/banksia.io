import { describe, expect, it } from 'vitest'
import {
  STALE_PENDING_MS,
  autoIssueStatus,
  deliveryStatusFor,
  formatWait,
  memberAccessCounts,
  newMembersThisPeriod,
  nextStepFor,
  pendingWaitSummary
} from '../../src/services/vault/vaultDashboard'

const NOW = Date.parse('2026-11-28T12:00:00Z')
const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

function ago (ms) {
  return new Date(NOW - ms).toISOString()
}

describe('formatWait', () => {
  it('describes durations in plain language', () => {
    expect(formatWait(0)).toBe('')
    expect(formatWait(-1)).toBe('')
    expect(formatWait(30 * 1000)).toBe('less than a minute')
    expect(formatWait(MINUTE)).toBe('1 minute')
    expect(formatWait(25 * MINUTE)).toBe('25 minutes')
    expect(formatWait(HOUR)).toBe('1 hour')
    expect(formatWait(3 * HOUR)).toBe('3 hours')
    expect(formatWait(50 * HOUR)).toBe('2 days')
  })
})

describe('newMembersThisPeriod', () => {
  it('counts only the first payment per account in the requested month', () => {
    const payments = [
      { from: 'alice', timestamp: '2026-11-02T10:00:00Z' },
      { from: 'alice', timestamp: '2026-11-28T10:00:00Z' },
      { from: 'bob', timestamp: '2026-10-31T10:00:00Z' },
      { from: 'carol', timestamp: '2026-11-05T10:00:00Z' },
      { from: 'dave', timestamp: 'not-a-date' }
    ]
    expect(newMembersThisPeriod(payments, '2026-11')).toBe(2)
    expect(newMembersThisPeriod(payments, '2026-10')).toBe(1)
    expect(newMembersThisPeriod(payments, '2026-12')).toBe(0)
    expect(newMembersThisPeriod(payments, '')).toBe(0)
  })
})

describe('pendingWaitSummary', () => {
  it('reports nothing when no member is pending', () => {
    const summary = pendingWaitSummary([
      { pending: false, account: 'bob', lastPayment: ago(HOUR) }
    ], { now: NOW })
    expect(summary).toMatchObject({ count: 0, oldestMs: 0, label: '', stale: false })
  })

  it('measures the oldest pending payment and flags a long wait', () => {
    const summary = pendingWaitSummary([
      { pending: true, account: 'bob', lastPayment: ago(30 * MINUTE) },
      { pending: true, account: 'carol', lastPayment: ago(3 * HOUR) },
      { pending: false, account: 'dave', lastPayment: ago(5 * HOUR) }
    ], { now: NOW })
    expect(summary.count).toBe(2)
    expect(summary.oldestAccount).toBe('carol')
    expect(summary.oldestMs).toBe(3 * HOUR)
    expect(summary.label).toBe('3 hours')
    expect(summary.stale).toBe(true)
  })

  it('does not flag a wait below the stale threshold', () => {
    const summary = pendingWaitSummary([
      { pending: true, account: 'bob', lastPayment: ago(STALE_PENDING_MS - MINUTE) }
    ], { now: NOW })
    expect(summary.stale).toBe(false)
  })

  it('ignores missing or future timestamps instead of inventing a wait', () => {
    const summary = pendingWaitSummary([
      { pending: true, account: 'bob' },
      { pending: true, account: 'carol', lastPayment: new Date(NOW + HOUR).toISOString() }
    ], { now: NOW })
    expect(summary.count).toBe(2)
    expect(summary.oldestMs).toBe(0)
    expect(summary.label).toBe('')
    expect(summary.stale).toBe(false)
  })
})

describe('memberAccessCounts', () => {
  it('separates locked-out members from valid grants that renew soon', () => {
    const counts = memberAccessCounts([
      { account: 'missing', pending: true, grantStatus: 'missing' },
      { account: 'expired', pending: true, grantStatus: 'expired' },
      { account: 'renewing', pending: true, grantStatus: 'valid' },
      { account: 'fine', pending: false, grantStatus: 'valid' }
    ])
    expect(counts).toEqual({ waiting: 2, expiring: 1, due: 3 })
  })

  it('ignores blocked and no-longer-active members', () => {
    const counts = memberAccessCounts([
      { account: 'blocked', pending: true, grantStatus: 'missing', blocked: true, active: true },
      { account: 'lapsed', pending: true, grantStatus: 'expired', active: false },
      { account: 'active', pending: true, grantStatus: 'valid', active: true }
    ])
    expect(counts).toEqual({ waiting: 0, expiring: 1, due: 1 })
  })
})

describe('nextStepFor', () => {
  const owner = {
    configured: true,
    isOwner: true,
    hasVault: true,
    hasPlan: true,
    subscriberCount: 1,
    autoIssue: true,
    batchSeconds: 30
  }

  it('asks the owner to unlock or import before anything else', () => {
    const step = nextStepFor({ ...owner, hasVault: false, pendingCount: 2 })
    expect(step.id).toBe('unlock')
    expect(step.title).toBe('Unlock or import your vault')
    expect(step.detail).toContain('2 members are already waiting')
    expect(step.action).toBe('unlock')
  })

  it('surfaces pending members with a give-access action', () => {
    const step = nextStepFor({ ...owner, pendingCount: 2, oldestPendingMs: 3 * HOUR })
    expect(step.id).toBe('pending')
    expect(step.title).toBe('2 members are waiting for access')
    expect(step.detail).toContain('only while this tab stays open')
    expect(step.detail).toContain('3 hours')
    expect(step.detail).not.toContain('background')
    expect(step.tone).toBe('warning')
    expect(step.actionLabel).toBe('Give access now')
  })

  it('is honest when auto-issue is off', () => {
    const step = nextStepFor({ ...owner, autoIssue: false, pendingCount: 1 })
    expect(step.detail).toContain('Automatic access is off')
    expect(step.detail).toContain('until you do')
    expect(step.action).toBe('issue')
  })

  it('credits the relay instead of warning that nobody will issue access', () => {
    const waiting = nextStepFor({ ...owner, relayActive: true, autoIssue: false, pendingCount: 2 })
    expect(waiting.detail).toContain('Your relay is set up')
    expect(waiting.detail).not.toContain('nobody will issue')

    const ready = nextStepFor({ ...owner, relayActive: true, autoIssue: false, pendingCount: 0 })
    expect(ready.detail).toContain('Your relay watches')
    expect(ready.detail).not.toContain('Automatic access is off')
  })

  it('tells a blog with no payments to share the membership page', () => {
    const step = nextStepFor({ ...owner, pendingCount: 0, subscriberCount: 0 })
    expect(step.id).toBe('share')
    expect(step.title).toBe('Share your membership page to get your first member')
    expect(step.action).toBe('share')
  })

  it('warns instead of sharing when the membership plan cannot load', () => {
    const step = nextStepFor({ ...owner, hasPlan: false, pendingCount: 0, subscriberCount: 0 })
    expect(step.id).toBe('plan')
    expect(step.tone).toBe('warning')
    expect(step.action).toBe('')
  })

  it('settles into an up-to-date state when everyone has access', () => {
    const step = nextStepFor({ ...owner, pendingCount: 0 })
    expect(step.id).toBe('ready')
    expect(step.tone).toBe('ok')
    expect(step.action).toBe('')
  })

  it('explains read-only and unconfigured dashboards without offering owner actions', () => {
    expect(nextStepFor({ ...owner, isOwner: false }).id).toBe('readonly')
    expect(nextStepFor({ ...owner, configured: false }).id).toBe('setup')
  })
})

describe('deliveryStatusFor', () => {
  it('describes a healthy relay as automatic without mentioning the tab watcher', () => {
    const summary = deliveryStatusFor({
      relayConfigured: true,
      relayAccount: 'ausbit-relay',
      service: { state: 'on', tone: 'positive' },
      health: { tone: 'positive', label: 'Healthy' }
    })
    expect(summary).toMatchObject({ relay: true, tone: 'positive', label: 'Automatic access via relay' })
    expect(summary.detail).toContain('@ausbit-relay')
    expect(summary.detail).toContain('even when this tab is closed')
  })

  it('surfaces relay payment, refresh and unhealthy states at the top', () => {
    expect(deliveryStatusFor({
      relayConfigured: true,
      service: { state: 'payment', tone: 'warning', detail: 'The last relay payment was short.' }
    })).toMatchObject({ tone: 'warning', label: 'Relay payment needed' })

    expect(deliveryStatusFor({
      relayConfigured: true,
      service: { state: 'refresh', tone: 'warning' }
    }).label).toBe('Automatic access — refresh needed')

    const unhealthy = deliveryStatusFor({
      relayConfigured: true,
      service: { state: 'on', tone: 'positive' },
      health: { tone: 'negative', label: 'Relay reports a problem' }
    })
    expect(unhealthy.tone).toBe('negative')
    expect(unhealthy.detail).toContain('relay reports a problem')
  })

  it('falls back to the tab watcher or manual access without a relay', () => {
    expect(deliveryStatusFor({ autoIssue: true, hasVault: true })).toMatchObject({
      relay: false,
      tone: 'info',
      label: 'Access is watched by this tab'
    })
    expect(deliveryStatusFor({ autoIssue: true, hasVault: false }).tone).toBe('warning')
    expect(deliveryStatusFor({ autoIssue: false })).toMatchObject({
      tone: 'neutral',
      label: 'Access is manual'
    })
  })
})

describe('autoIssueStatus', () => {
  const base = { enabled: true, hasVault: true, hasPlan: true, batchSeconds: 30 }

  it('says access is off and explains the consequence', () => {
    const status = autoIssueStatus({ ...base, enabled: false })
    expect(status.running).toBe(false)
    expect(status.label).toBe('Automatic access is off')
    expect(status.detail).toContain('Give access now')
  })

  it('describes the tab watcher as a backup when a relay is active', () => {
    const status = autoIssueStatus({ ...base, enabled: false, relayActive: true })
    expect(status.label).toBe('Backup watcher is off')
    expect(status.detail).toContain('relay already handles')
    expect(status.detail).not.toContain('Nothing is issued')
  })

  it('pauses visibly when the vault is locked', () => {
    const status = autoIssueStatus({ ...base, hasVault: false })
    expect(status.running).toBe(false)
    expect(status.label).toContain('vault locked')
  })

  it('reports running, watching and background states', () => {
    expect(autoIssueStatus(base).label).toBe('On — watching for new payments')
    expect(autoIssueStatus({ ...base, pendingCount: 1 }).label).toBe('On — queueing access now')
    const background = autoIssueStatus({ ...base, visible: false })
    expect(background.running).toBe(true)
    expect(background.label).toContain('background tab')
  })

  it('does not promise background issuing to a read-only viewer', () => {
    const status = autoIssueStatus({ ...base, isOwner: false })
    expect(status.running).toBe(false)
    expect(status.label).toBe('Read-only view')
  })
})
