import { describe, expect, it } from 'vitest'
import {
  MAX_MONITOR_SNAPSHOTS,
  clearMonitorHistory,
  loadMonitorHistory,
  monitorSinceLastVisit,
  monitorTrend,
  recordMonitorSnapshot,
  snapshotWitnessState
} from '../../src/services/witness/witnessMonitorHistory'
import {
  loadWitnessPreferences,
  saveWitnessPreferences,
  setWitnessPreference
} from '../../src/services/witness/witnessPreferences'

function memoryStorage () {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key),
    clear: () => map.clear()
  }
}

function snapshot (at, overrides = {}) {
  return {
    at,
    approvalHp: 1000,
    rank: 11,
    totalMissed: 5,
    lastConfirmed: 100,
    feedAt: '2026-12-03T06:00:00',
    feedRate: 0.034,
    version: '1.28.9',
    signingKey: 'STM-key',
    producerRewards: 10,
    voterCount: 1000,
    ...overrides
  }
}

describe('witness monitor history', () => {
  it('stores snapshots per account and loads them oldest-first', () => {
    const storage = memoryStorage()
    recordMonitorSnapshot('alice', snapshot(1000), { storage, force: true })
    recordMonitorSnapshot('alice', snapshot(2000), { storage, force: true })
    expect(loadMonitorHistory('alice', storage)).toHaveLength(2)
    expect(loadMonitorHistory('bob', storage)).toEqual([])
  })

  it('replaces the newest snapshot inside the six-hour window', () => {
    const storage = memoryStorage()
    recordMonitorSnapshot('alice', snapshot(1000), { storage, force: true })
    recordMonitorSnapshot('alice', snapshot(2000), { storage })
    expect(loadMonitorHistory('alice', storage)).toHaveLength(1)
  })

  it('caps the number of local snapshots', () => {
    const storage = memoryStorage()
    for (let index = 0; index < MAX_MONITOR_SNAPSHOTS + 10; index += 1) {
      recordMonitorSnapshot('alice', snapshot(index * 10000000), { storage, force: true })
    }
    expect(loadMonitorHistory('alice', storage)).toHaveLength(MAX_MONITOR_SNAPSHOTS)
  })

  it('computes since-last-visit deltas', () => {
    const history = [snapshot(1000), snapshot(2000)]
    const current = snapshot(3000, {
      approvalHp: 1200,
      rank: 9,
      totalMissed: 8,
      feedAt: '2026-12-03T08:00:00',
      version: '1.29.0',
      signingKey: 'STM-new',
      voterCount: 1120
    })
    const since = monitorSinceLastVisit(history, current)
    expect(since).toMatchObject({
      available: true,
      approvalDeltaHp: 200,
      rankDelta: 2,
      missedDelta: 3,
      voterDelta: 120,
      feedChanged: true,
      versionChanged: true,
      keyChanged: true
    })
  })

  it('reports an unavailable comparison on the first visit', () => {
    expect(monitorSinceLastVisit([], snapshot(1000))).toMatchObject({ available: false })
  })

  it('builds a trend from snapshots', () => {
    const trend = monitorTrend([snapshot(1000), snapshot(2000, { approvalHp: 1200, rank: 9 })])
    expect(trend.available).toBe(true)
    expect(trend.approvalDeltaHp).toBe(200)
    expect(trend.rankDelta).toBe(2)
  })

  it('builds a snapshot from witness, rank and feed state', () => {
    const value = snapshotWitnessState({
      witness: {
        owner: 'alice',
        total_missed: 7,
        last_confirmed_block_num: 100,
        last_hbd_exchange_update: '2026-12-03T06:00:00',
        running_version: '1.28.9',
        signing_key: 'STM-key'
      },
      rankInfo: { approvalHp: 1234, activeRank: 10 },
      feed: { rate: 0.034 },
      producerRewards: 12,
      at: 1000
    })
    expect(value).toMatchObject({
      at: 1000,
      approvalHp: 1234,
      rank: 10,
      totalMissed: 7,
      feedRate: 0.034,
      producerRewards: 12
    })
  })

  it('clears only the requested account history', () => {
    const storage = memoryStorage()
    recordMonitorSnapshot('alice', snapshot(1000), { storage, force: true })
    recordMonitorSnapshot('bob', snapshot(1000), { storage, force: true })
    clearMonitorHistory('alice', storage)
    expect(loadMonitorHistory('alice', storage)).toEqual([])
    expect(loadMonitorHistory('bob', storage)).toHaveLength(1)
  })
})

describe('witness preferences', () => {
  it('normalises defaults and persists per account', () => {
    const storage = memoryStorage()
    const prefs = saveWitnessPreferences('alice', {
      feedTargetHours: 0,
      alertsEnabled: 1,
      monthlyCostUsd: -5,
      rpcUrl: '  https://api.example  ',
      rotationChecklist: { generated: 1, published: 0 }
    }, storage)

    expect(prefs.feedTargetHours).toBe(1)
    expect(prefs.alertsEnabled).toBe(true)
    expect(prefs.monthlyCostUsd).toBe(0)
    expect(prefs.rpcUrl).toBe('https://api.example')
    expect(prefs.rotationChecklist).toEqual({ generated: true, published: false })
    expect(loadWitnessPreferences('alice', storage)).toEqual(prefs)
    expect(loadWitnessPreferences('bob', storage).monthlyCostUsd).toBe(0)
  })

  it('updates one known preference without dropping the rest', () => {
    const storage = memoryStorage()
    saveWitnessPreferences('alice', { feedTargetHours: 6, monthlyCostUsd: 25 }, storage)
    const next = setWitnessPreference('alice', loadWitnessPreferences('alice', storage), 'alertsEnabled', true, storage)
    expect(next.feedTargetHours).toBe(6)
    expect(next.monthlyCostUsd).toBe(25)
    expect(next.alertsEnabled).toBe(true)
  })
})
