import { describe, expect, it } from 'vitest'
import { formatCommitment, formatRecurrence, recurrenceLabel } from '../../src/services/shop/shopFormat'

describe('shop recurrence formatting', () => {
  it('prefers whole days, then whole hours', () => {
    expect(formatRecurrence(24)).toBe('1 day')
    expect(formatRecurrence(730)).toBe('30.4 days')
    expect(formatRecurrence(168)).toBe('7 days')
    expect(formatRecurrence(36)).toBe('36 hours')
    expect(formatRecurrence(30)).toBe('30 hours')
    expect(formatRecurrence(0)).toBe('')
    expect(recurrenceLabel(730)).toBe('every 30.4 days')
  })

  it('formats a total commitment without changing the ticker', () => {
    expect(formatCommitment(25, 12, 'HBD')).toBe('300.000 HBD')
    expect(formatCommitment(0.001, 2, 'HIVE')).toBe('0.002 HIVE')
    expect(formatCommitment(0, 2, 'HBD')).toBe('')
  })
})
