import { describe, expect, it } from 'vitest'
import {
  FEED_DEVIATION_WARN_PERCENT,
  buildFeedPublish,
  feedDeviationPercent,
  feedPublishCliCommand,
  feedPublishQueueItem,
  feedRateLabel,
  feedStatus,
  formatFeedBase,
  hbdPerHive,
  medianHbdPerHive,
  validateFeedHbdPerHive
} from '../../src/services/witness/witnessFeed'

const WITNESS = {
  owner: 'alice',
  hbd_exchange_rate: { base: '0.034 HBD', quote: '1.000 HIVE' },
  last_hbd_exchange_update: '2026-12-03T06:00:00'
}

const NOW = Date.parse('2026-12-03T08:00:00Z')

describe('witness feed maths', () => {
  it('parses witness and median price pairs into HBD per HIVE', () => {
    expect(hbdPerHive(WITNESS.hbd_exchange_rate)).toBeCloseTo(0.034)
    expect(medianHbdPerHive({ base: '0.034 HBD', quote: '1.000 HIVE' })).toBeCloseTo(0.034)
    expect(medianHbdPerHive({ current_median_history: { base: '0.100 HBD', quote: '2.000 HIVE' } })).toBeCloseTo(0.05)
  })

  it('formats and labels feed prices', () => {
    expect(formatFeedBase(0.034)).toBe('0.034 HBD')
    expect(feedRateLabel(0.034)).toBe('0.034 HBD per 1.000 HIVE')
    expect(feedRateLabel(0)).toBe('—')
  })

  it('computes signed deviation from the median', () => {
    expect(feedDeviationPercent(0.034, 0.04)).toBeCloseTo(-15)
    expect(feedDeviationPercent(0.05, 0.04)).toBeCloseTo(25)
    expect(feedDeviationPercent(0, 0.04)).toBeNull()
  })
})

describe('witness feed validation', () => {
  it('accepts a positive price with up to three decimals', () => {
    expect(validateFeedHbdPerHive(0.034)).toMatchObject({ valid: true, value: 0.034 })
    expect(validateFeedHbdPerHive('0.1')).toMatchObject({ valid: true, value: 0.1 })
  })

  it('rejects zero, negative, too many decimals and implausible values', () => {
    expect(validateFeedHbdPerHive(0).valid).toBe(false)
    expect(validateFeedHbdPerHive(-1).valid).toBe(false)
    expect(validateFeedHbdPerHive(0.0345).valid).toBe(false)
    expect(validateFeedHbdPerHive(1001).valid).toBe(false)
  })
})

describe('witness feed queue operations', () => {
  it('builds a feed_publish operation with three-decimal HBD and one HIVE', () => {
    expect(buildFeedPublish({ publisher: 'alice', hbdPerHive: 0.034 })).toEqual([
      'feed_publish',
      {
        publisher: 'alice',
        exchange_rate: { base: '0.034 HBD', quote: '1.000 HIVE' }
      }
    ])
  })

  it('builds an active-authority queue item and a cli command', () => {
    expect(feedPublishQueueItem('alice', 0.034)).toEqual([
      'alice',
      'active',
      ['feed_publish', {
        publisher: 'alice',
        exchange_rate: { base: '0.034 HBD', quote: '1.000 HIVE' }
      }]
    ])
    expect(feedPublishCliCommand('alice', 0.034)).toContain('publish_feed "alice"')
    expect(feedPublishCliCommand('alice', 0.034)).toContain('0.034 HBD')
  })

  it('refuses to build an invalid feed', () => {
    expect(buildFeedPublish({ publisher: 'alice', hbdPerHive: 0 })).toBeNull()
    expect(feedPublishQueueItem('alice', -1)).toBeNull()
    expect(feedPublishCliCommand('', 0.034)).toBe('')
  })
})

describe('witness feed status', () => {
  it('reports a fresh, in-median feed', () => {
    const status = feedStatus({ witness: WITNESS, median: 0.034, now: NOW, rank: 11 })
    expect(status.available).toBe(true)
    expect(status.stale).toBe(false)
    expect(status.label).toBe('Fresh')
    expect(status.countsForMedian).toBe(true)
    expect(status.ageLabel).toBe('2 hours ago')
  })

  it('flags a stale feed and a feed outside the deviation band', () => {
    const stale = feedStatus({
      witness: { ...WITNESS, last_hbd_exchange_update: '2026-12-01T00:00:00' },
      median: 0.034,
      now: NOW
    })
    expect(stale.stale).toBe(true)
    expect(stale.label).toBe('Stale')

    const off = feedStatus({ witness: WITNESS, median: 0.04, now: NOW })
    expect(Math.abs(off.deviationPercent)).toBeGreaterThan(FEED_DEVIATION_WARN_PERCENT)
    expect(off.label).toBe('Off median')
  })

  it('marks the feed as missing when the rate is absent', () => {
    const status = feedStatus({ witness: { owner: 'alice' }, median: 0.034, now: NOW })
    expect(status.available).toBe(false)
    expect(status.label).toBe('No feed')
  })
})
