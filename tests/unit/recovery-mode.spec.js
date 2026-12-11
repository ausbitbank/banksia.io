import { describe, expect, it } from 'vitest'
import {
  endRecoveryMode,
  readRecoveryMode,
  recoveryModeSendDecision,
  recoveryModeSummary,
  startRecoveryMode
} from '../../src/services/recovery/recoveryMode'

function memoryStorage () {
  const values = new Map()
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}

describe('recovery mode', () => {
  it('starts and ends per account without leaking to another account', () => {
    const storage = memoryStorage()
    expect(startRecoveryMode('@Alice', { note: '  suspicious   login ', now: 1700000000000 }, storage)).toBe(true)
    expect(readRecoveryMode('alice', storage)).toEqual({
      active: true,
      startedAt: 1700000000000,
      note: 'suspicious login'
    })
    expect(readRecoveryMode('bob', storage).active).toBe(false)

    expect(endRecoveryMode('alice', storage)).toBe(true)
    expect(readRecoveryMode('alice', storage).active).toBe(false)
  })

  it('pauses auto-send but still allows an explicit reviewed send', () => {
    expect(recoveryModeSendDecision({ active: false, auto: true })).toMatchObject({ allowed: true })
    expect(recoveryModeSendDecision({ active: true, auto: true })).toMatchObject({
      allowed: false,
      reason: expect.stringContaining('Auto-send is paused')
    })
    expect(recoveryModeSendDecision({ active: true, auto: false })).toMatchObject({
      allowed: true,
      requiresReview: true
    })
  })

  it('summarises the active incident state', () => {
    expect(recoveryModeSummary({ active: false })).toBeNull()
    expect(recoveryModeSummary({ active: true, startedAt: 1, note: 'note' })).toMatchObject({
      active: true,
      label: 'Recovery mode',
      note: 'note'
    })
  })
})
