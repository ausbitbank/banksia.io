import { describe, expect, it } from 'vitest'
import {
  addHll,
  applyAnalyticsEvent,
  decodeHll,
  emptyAnalytics,
  encodeHll,
  emptyHll,
  estimateHll,
  summariseAnalytics
} from '../../deploy/analytics/aggregate.mjs'

const NOW = Date.parse('2026-12-02T12:00:00Z')

function event (overrides = {}) {
  return {
    day: '2026-12-02',
    host: 'banksia.io',
    account: 'alice',
    post: 'hello',
    ref: 'twitter.com',
    visitor: 'visitor-1',
    ...overrides
  }
}

describe('analytics HLL', () => {
  it('estimates unique visitors and ignores duplicates', () => {
    const hll = emptyHll()
    for (let index = 0; index < 1000; index++) addHll(hll, 'visitor-' + index)
    const first = estimateHll(hll)
    expect(first).toBeGreaterThan(850)
    expect(first).toBeLessThan(1150)

    for (let index = 0; index < 1000; index++) addHll(hll, 'visitor-' + index)
    expect(Math.abs(estimateHll(hll) - first)).toBeLessThanOrEqual(20)
  })

  it('round-trips through base64 and rejects a malformed register set', () => {
    const hll = emptyHll()
    addHll(hll, 'one')
    expect(estimateHll(decodeHll(encodeHll(hll)))).toBe(1)
    expect(estimateHll(decodeHll('not-a-real-register-set'))).toBe(0)
  })
})

describe('analytics aggregation', () => {
  it('counts views, posts and referrers', () => {
    const state = emptyAnalytics()
    expect(applyAnalyticsEvent(state, event(), { now: NOW })).toBe(true)
    expect(applyAnalyticsEvent(state, event(), { now: NOW })).toBe(true)

    const row = state.days['2026-12-02'].accounts.alice
    expect(row.views).toBe(2)
    expect(row.posts.hello.views).toBe(2)
    expect(row.refs['twitter.com']).toBe(2)
    expect(state.days['2026-12-02'].hosts['banksia.io']).toBe(2)
  })

  it('prunes days outside the retention window', () => {
    const state = emptyAnalytics()
    state.days['2026-01-01'] = { accounts: {}, hosts: {} }
    applyAnalyticsEvent(state, event(), { now: NOW, retentionDays: 30 })
    expect(state.days['2026-01-01']).toBeUndefined()
    expect(state.days['2026-12-02']).toBeTruthy()
  })

  it('summarises a range with zero-filled days and top lists', () => {
    const state = emptyAnalytics()
    applyAnalyticsEvent(state, event({ day: '2026-12-02' }), { now: NOW })
    applyAnalyticsEvent(state, event({ day: '2026-12-02', post: 'other', ref: 'direct', visitor: 'visitor-2' }), { now: NOW })
    applyAnalyticsEvent(state, event({ day: '2026-12-01', post: 'hello', visitor: 'visitor-3' }), { now: NOW })

    const summary = summariseAnalytics(state, 'alice', { days: 3, now: NOW })
    expect(summary).toMatchObject({
      account: 'alice',
      days: 3,
      views: 3,
      uniqueMode: 'daily-hll'
    })
    expect(summary.series).toHaveLength(3)
    expect(summary.posts[0]).toEqual({ post: 'hello', views: 2 })
    expect(summary.referrers[0]).toEqual({ host: 'twitter.com', views: 2 })
    expect(summary.series[summary.series.length - 1].day).toBe('2026-12-02')
  })

  it('returns an empty summary for an unknown account', () => {
    const summary = summariseAnalytics(emptyAnalytics(), 'nobody', { days: 7, now: NOW })
    expect(summary).toMatchObject({ views: 0, uniques: 0, posts: [], referrers: [] })
    expect(summary.series).toHaveLength(7)
  })
})
