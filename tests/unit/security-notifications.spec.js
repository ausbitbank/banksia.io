import { describe, expect, it, vi } from 'vitest'
import {
  appendSecurityAlerts,
  clearSecurityAlerts,
  deliverSecurityNotification,
  detectSecurityAlerts,
  loadSecurityNotificationState,
  recordSecurityCheck,
  recoveryRequestAlertKey,
  saveSecurityNotificationPrefs,
  shouldDeliverNotification
} from '../../src/services/securityNotifications'

function memoryStorage () {
  const values = new Map()
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}

const FUTURE = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString()

function request (overrides = {}) {
  return {
    account_to_recover: 'alice',
    expires: FUTURE,
    new_owner_authority: { weight_threshold: 1, key_auths: [['STMabc', 1]], account_auths: [] },
    ...overrides
  }
}

describe('security notification state', () => {
  it('stores opt-in per account and keeps accounts separate', () => {
    const storage = memoryStorage()
    saveSecurityNotificationPrefs('@Alice', { enabled: true }, storage)
    expect(loadSecurityNotificationState('alice', storage).enabled).toBe(true)
    expect(loadSecurityNotificationState('bob', storage).enabled).toBe(false)
  })

  it('deduplicates alerts and caps the local history', () => {
    const storage = memoryStorage()
    appendSecurityAlerts('alice', [{ id: 'authority-change', key: 'a>b', title: 'Changed' }], storage)
    appendSecurityAlerts('alice', [{ id: 'authority-change', key: 'a>b', title: 'Changed' }], storage)
    expect(loadSecurityNotificationState('alice', storage).alerts).toHaveLength(1)

    for (let index = 0; index < 30; index++) {
      appendSecurityAlerts('alice', [{ id: 'authority-change', key: 'k' + index, title: 'Changed ' + index }], storage)
    }
    const alerts = loadSecurityNotificationState('alice', storage).alerts
    expect(alerts).toHaveLength(20)
    expect(alerts.at(-1).title).toBe('Changed 29')

    clearSecurityAlerts('alice', storage)
    expect(loadSecurityNotificationState('alice', storage).alerts).toEqual([])
  })
})

describe('security alert detection', () => {
  it('reports a new active recovery request once per request identity', () => {
    const first = detectSecurityAlerts({
      account: 'alice',
      request: request(),
      previous: null
    })
    expect(first.map(alert => alert.id)).toEqual(['recovery-request'])

    const again = detectSecurityAlerts({
      account: 'alice',
      request: request(),
      previous: { lastRequestKey: recoveryRequestAlertKey(request()) }
    })
    expect(again).toEqual([])
  })

  it('ignores an expired recovery request', () => {
    expect(detectSecurityAlerts({
      account: 'alice',
      request: request({ expires: new Date(Date.now() - 1000).toISOString() })
    })).toEqual([])
  })

  it('reports an authority change and a trusted-baseline mismatch', () => {
    const alerts = detectSecurityAlerts({
      account: 'alice',
      fingerprint: 'new',
      baseline: { hash: 'trusted' },
      previous: { lastFingerprint: 'trusted' }
    })
    expect(alerts.map(alert => alert.id)).toEqual(['authority-change', 'baseline-mismatch'])
  })

  it('does not re-alert when only the last check is current', () => {
    const alerts = detectSecurityAlerts({
      account: 'alice',
      fingerprint: 'same',
      previous: { lastFingerprint: 'same' }
    })
    expect(alerts).toEqual([])
  })

  it('records the checked state for the next comparison', () => {
    const storage = memoryStorage()
    recordSecurityCheck('alice', { fingerprint: 'fp1', requestKey: 'req1' }, storage)
    expect(loadSecurityNotificationState('alice', storage)).toMatchObject({
      lastFingerprint: 'fp1',
      lastRequestKey: 'req1'
    })
  })
})

describe('browser notification delivery', () => {
  it('only delivers when opted in, granted, hidden or explicitly forced', () => {
    expect(shouldDeliverNotification({ enabled: false, permission: 'granted', visibility: 'hidden' })).toBe(false)
    expect(shouldDeliverNotification({ enabled: true, permission: 'denied', visibility: 'hidden' })).toBe(false)
    expect(shouldDeliverNotification({ enabled: true, permission: 'granted', visibility: 'visible' })).toBe(false)
    expect(shouldDeliverNotification({ enabled: true, permission: 'granted', visibility: 'hidden' })).toBe(true)
    expect(shouldDeliverNotification({ enabled: true, permission: 'granted', visibility: 'visible', force: true })).toBe(true)
  })

  it('constructs a notification without private data and tolerates a blocked API', () => {
    const Ctor = vi.fn()
    const created = deliverSecurityNotification(
      { id: 'recovery-request', key: 'k', title: 'Recovery request', message: 'Open the recovery console.' },
      { NotificationCtor: Ctor, enabled: true, permission: 'granted', visibility: 'hidden' }
    )
    expect(created).toBe(true)
    expect(Ctor).toHaveBeenCalledWith('Recovery request', expect.objectContaining({
      body: 'Open the recovery console.',
      tag: expect.stringContaining('banksia-recovery-request')
    }))
    expect(JSON.stringify(Ctor.mock.calls[0])).not.toMatch(/5[HJKL][1-9A-HJ-NP-Za-km-z]{40,}/)

    expect(deliverSecurityNotification(
      { title: 'x' },
      { NotificationCtor: () => { throw new Error('blocked') }, enabled: true, permission: 'granted', visibility: 'hidden' }
    )).toBe(false)
  })
})
