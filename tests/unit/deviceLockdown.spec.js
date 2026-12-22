import { describe, expect, it, vi } from 'vitest'
import { lockDownDevice } from '../../src/services/security/deviceLockdown'

function setup (overrides = {}) {
  const calls = []
  const smartlock = {
    allAccounts: vi.fn(() => ['alice', 'bob']),
    lockAllAccounts: vi.fn(async () => { calls.push('smartlock') }),
    ...overrides.smartlock
  }
  const vault = {
    lockAll: vi.fn(() => { calls.push('vault'); return 2 }),
    ...overrides.vault
  }
  const hiveStore = {
    user: { username: 'alice' },
    startRecoveryMode: vi.fn(note => { calls.push(['recovery', note]) }),
    ...overrides.hiveStore
  }
  const clearSessions = vi.fn(() => { calls.push('hiveauth'); return 2 })
  const listSessionMetadata = vi.fn(() => [{ account: 'alice' }, { account: 'bob' }])
  return { calls, smartlock, vault, hiveStore, clearSessions, listSessionMetadata }
}

describe('device lockdown', () => {
  it('locks every local subsystem without any chain operation', async () => {
    const { calls, smartlock, vault, hiveStore, clearSessions, listSessionMetadata } = setup()
    const result = await lockDownDevice({
      smartlock,
      vault,
      hiveStore,
      pauseRecoveryMode: true,
      clearSessions,
      listSessionMetadata
    })

    expect(result.ok).toBe(true)
    expect(result.outcomes.map(row => [row.id, row.ok])).toEqual([
      ['smartlock', true],
      ['hiveauth', true],
      ['vault', true],
      ['recovery', true]
    ])
    expect(calls.indexOf('smartlock')).toBeLessThan(calls.indexOf('hiveauth'))
    expect(calls.find(entry => Array.isArray(entry))).toEqual(['recovery', 'Device lock'])
    expect(smartlock.lockAllAccounts).toHaveBeenCalledTimes(1)
    expect(smartlock.lockAccount).toBeUndefined()
    expect(vault.lockAll).toHaveBeenCalledTimes(1)
    expect(clearSessions).toHaveBeenCalledTimes(1)
    expect(hiveStore.startRecoveryMode).toHaveBeenCalledWith('Device lock')
    expect(JSON.stringify(result)).not.toMatch(/private|token|password/i)
  })

  it('keeps going when one subsystem fails and reports each outcome', async () => {
    const { vault, smartlock, hiveStore } = setup({
      smartlock: { lockAllAccounts: vi.fn(async () => { throw new Error('storage blocked') }) }
    })
    const clearSessions = vi.fn(() => { throw new Error('session storage blocked') })
    const result = await lockDownDevice({
      smartlock,
      vault,
      hiveStore,
      pauseRecoveryMode: false,
      clearSessions,
      listSessionMetadata: () => []
    })

    expect(result.ok).toBe(false)
    expect(result.outcomes.find(row => row.id === 'smartlock')).toMatchObject({ ok: false, detail: 'storage blocked' })
    expect(result.outcomes.find(row => row.id === 'hiveauth')).toMatchObject({ ok: false, detail: 'session storage blocked' })
    expect(result.outcomes.find(row => row.id === 'vault')).toMatchObject({ ok: true })
    expect(result.outcomes.some(row => row.id === 'recovery')).toBe(false)
    expect(vault.lockAll).toHaveBeenCalledTimes(1)
    expect(hiveStore.startRecoveryMode).not.toHaveBeenCalled()
  })

  it('falls back to per-account locks when bulk SmartLock locking is unavailable', async () => {
    const lockAccount = vi.fn(async () => {})
    const smartlock = { allAccounts: () => ['alice', 'bob'], lockAccount }
    delete smartlock.lockAllAccounts
    const result = await lockDownDevice({
      smartlock,
      vault: { lockAll: () => 0 },
      clearSessions: () => 0,
      listSessionMetadata: () => []
    })

    expect(lockAccount.mock.calls).toEqual([['alice'], ['bob']])
    expect(result.outcomes.find(row => row.id === 'smartlock')).toMatchObject({ ok: true })
  })
})
