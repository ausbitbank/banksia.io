import { describe, expect, it } from 'vitest'
import {
  GOVERNANCE_VOTE_SNAPSHOT_KEY,
  governanceVoteReminder,
  loadGovernanceVoteSnapshot,
  recordGovernanceVoteSnapshot
} from '../../src/services/governance/governanceVoteReminder'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0)
const SENTINEL = '1969-12-31T23:59:59'

function memoryStorage () {
  const rows = new Map()
  return {
    rows,
    getItem: key => (rows.has(key) ? rows.get(key) : null),
    setItem: (key, value) => rows.set(key, String(value)),
    removeItem: key => rows.delete(key)
  }
}

function account (overrides = {}) {
  return {
    name: 'alice',
    witness_votes: ['good-witness'],
    proxy: '',
    ...overrides
  }
}

describe('governanceVoteReminder', () => {
  it('reminds while the real expiry is inside the renewal window', () => {
    const storage = memoryStorage()
    const row = account({
      governance_vote_expiration_ts: new Date(NOW + 10 * DAY_MS).toISOString()
    })

    recordGovernanceVoteSnapshot(row, { now: NOW, storage })
    const reminder = governanceVoteReminder(row, { now: NOW, storage })

    expect(reminder.state).toBe('expiring')
    expect(reminder.daysLeft).toBe(10)
    expect(reminder.witnessCount).toBe(1)
  })

  it('stays quiet while the expiry is far away', () => {
    const storage = memoryStorage()
    const row = account({
      governance_vote_expiration_ts: new Date(NOW + 90 * DAY_MS).toISOString()
    })

    recordGovernanceVoteSnapshot(row, { now: NOW, storage })

    expect(governanceVoteReminder(row, { now: NOW, storage }).state).toBe('none')
  })

  it('reports an already-past timestamp as expired', () => {
    const storage = memoryStorage()
    const row = account({
      governance_vote_expiration_ts: new Date(NOW - DAY_MS).toISOString()
    })

    recordGovernanceVoteSnapshot(row, { now: NOW, storage })
    const reminder = governanceVoteReminder(row, { now: NOW, storage })

    expect(reminder.state).toBe('expired')
    expect(reminder.expiresAt).toBe(NOW - DAY_MS)
  })

  it('still reports expiry after the chain resets the timestamp and clears votes', () => {
    const storage = memoryStorage()
    const voted = account({
      governance_vote_expiration_ts: new Date(NOW - DAY_MS).toISOString(),
      witness_votes: ['one', 'two']
    })
    recordGovernanceVoteSnapshot(voted, { now: NOW, storage })

    const reset = account({ governance_vote_expiration_ts: SENTINEL, witness_votes: [] })
    recordGovernanceVoteSnapshot(reset, { now: NOW, storage })
    const reminder = governanceVoteReminder(reset, { now: NOW, storage })

    expect(reminder.state).toBe('expired')
    expect(reminder.witnessCount).toBe(2)
    expect(reminder.expiresAt).toBe(NOW - DAY_MS)
  })

  it('does not invent an expired reminder for an account that never voted', () => {
    const storage = memoryStorage()
    const row = account({ governance_vote_expiration_ts: SENTINEL, witness_votes: [] })

    recordGovernanceVoteSnapshot(row, { now: NOW, storage })

    expect(governanceVoteReminder(row, { now: NOW, storage }).state).toBe('none')
    expect(loadGovernanceVoteSnapshot(row, storage)).toBeNull()
  })

  it('forgets a recorded expiry when the user removes all witness votes', () => {
    const storage = memoryStorage()
    const cleared = account({
      governance_vote_expiration_ts: new Date(NOW + 10 * DAY_MS).toISOString(),
      witness_votes: []
    })
    recordGovernanceVoteSnapshot(cleared, { now: NOW, storage })

    const reset = account({ governance_vote_expiration_ts: SENTINEL, witness_votes: [] })
    recordGovernanceVoteSnapshot(reset, { now: NOW, storage })

    expect(governanceVoteReminder(reset, { now: NOW, storage }).state).toBe('none')
  })

  it('replaces the snapshot when the user renews', () => {
    const storage = memoryStorage()
    const expired = account({
      governance_vote_expiration_ts: new Date(NOW - DAY_MS).toISOString()
    })
    recordGovernanceVoteSnapshot(expired, { now: NOW, storage })

    const renewed = account({
      governance_vote_expiration_ts: new Date(NOW + 300 * DAY_MS).toISOString(),
      witness_votes: ['one', 'two', 'three']
    })
    recordGovernanceVoteSnapshot(renewed, { now: NOW, storage })

    expect(governanceVoteReminder(renewed, { now: NOW, storage }).state).toBe('none')
    expect(loadGovernanceVoteSnapshot(renewed, storage)).toMatchObject({
      expiresAt: NOW + 300 * DAY_MS,
      witnessCount: 3
    })
  })

  it('keeps snapshots isolated per account', () => {
    const storage = memoryStorage()
    const alice = account({
      name: 'alice',
      governance_vote_expiration_ts: new Date(NOW - DAY_MS).toISOString()
    })
    const bob = account({
      name: 'bob',
      governance_vote_expiration_ts: SENTINEL,
      witness_votes: []
    })

    recordGovernanceVoteSnapshot(alice, { now: NOW, storage })

    expect(governanceVoteReminder(bob, { now: NOW, storage }).state).toBe('none')
    expect(JSON.parse(storage.rows.get(GOVERNANCE_VOTE_SNAPSHOT_KEY))).toHaveProperty('alice')
  })
})
