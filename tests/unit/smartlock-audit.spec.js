import { describe, expect, it } from 'vitest'
import { smartlockSessionLabel, summariseSmartlockAccounts } from '../../src/services/smartlockAudit'

const NOW = 1700000000000

describe('SmartLock device review', () => {
  it('lists stored accounts and permission presence without key material', () => {
    const summary = summariseSmartlockAccounts({
      locker: {
        alice: { posting: 'ciphertext-a', active: 'ciphertext-b' },
        bob: { posting: 'ciphertext-c' },
        broken: null
      },
      now: NOW
    })
    expect(summary.rows.map(row => row.account)).toEqual(['alice', 'bob'])
    expect(summary.rows[0].permissionLabels).toEqual(['Posting', 'Active'])
    expect(summary.rows[0].hasMemo).toBe(false)
    expect(summary.count).toBe(2)
    expect(JSON.stringify(summary)).not.toContain('ciphertext')
    expect(summary.note).toMatch(/never a key/)
  })

  it('marks an in-memory session as unlocked only within the idle timeout', () => {
    const summary = summariseSmartlockAccounts({
      locker: { alice: { posting: 'x' }, bob: { posting: 'y' } },
      session: { alice: NOW - 60 * 1000, bob: NOW - 30 * 60 * 1000 },
      now: NOW,
      timeoutMs: 15 * 60 * 1000
    })
    expect(summary.rows.find(row => row.account === 'alice').unlocked).toBe(true)
    expect(summary.rows.find(row => row.account === 'bob').unlocked).toBe(false)
    expect(summary.unlockedCount).toBe(1)
  })

  it('labels the session honestly', () => {
    expect(smartlockSessionLabel({ unlocked: false })).toBe('Locked')
    expect(smartlockSessionLabel({ unlocked: true, idleMinutes: 0 })).toBe('Unlocked just now')
    expect(smartlockSessionLabel({ unlocked: true, idleMinutes: 4 })).toBe('Unlocked, idle 4 min')
  })
})
