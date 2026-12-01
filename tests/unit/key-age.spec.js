import { describe, expect, it } from 'vitest'
import {
  DAY_MS,
  clearKeyAgeReminder,
  dismissKeyAgeReminders,
  keyAgeNeedsAttention,
  keyAgeReport,
  loadKeyAgeReminder,
  markKeyAgeReviewed,
  snoozeKeyAgeReminders
} from '../../src/services/keyAge'

function memoryStorage () {
  const values = new Map()
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}

const NOW = Date.parse('2026-12-01T00:00:00Z')

function event (permission, yearsAgo, txId = 'tx-' + permission) {
  const at = NOW - yearsAgo * 365 * DAY_MS
  return {
    kind: 'authority',
    fields: [permission],
    timestampMs: at,
    txId
  }
}

describe('key age report', () => {
  it('derives owner, active, posting and memo ages from the authority history', () => {
    const report = keyAgeReport({
      account: { created: '2018-01-01T00:00:00' },
      timeline: [
        event('owner', 0.2),
        event('active', 1.2),
        event('posting', 2.5),
        event('memo_key', 0.1)
      ],
      now: NOW
    })
    expect(report.rows.map(row => row.id)).toEqual(['owner', 'active', 'posting', 'memo_key'])
    expect(report.rows.find(row => row.id === 'owner').status).toBe('fresh')
    expect(report.rows.find(row => row.id === 'active').status).toBe('review')
    expect(report.rows.find(row => row.id === 'posting').status).toBe('stale')
    expect(report.attention.map(row => row.id)).toEqual(['active', 'posting'])
    expect(report.note).toMatch(/never rotates a key automatically/)
  })

  it('falls back to last_owner_update and reports unknown ages honestly', () => {
    const report = keyAgeReport({
      account: { last_owner_update: new Date(NOW - 400 * DAY_MS).toISOString() },
      timeline: [],
      now: NOW
    })
    expect(report.rows.find(row => row.id === 'owner')).toMatchObject({ status: 'review', txId: '' })
    expect(report.rows.find(row => row.id === 'posting').status).toBe('unknown')
    expect(report.rows.find(row => row.id === 'posting').advice).toMatch(/could not be established/)
    expect(report.hasUnknown).toBe(true)
  })

  it('includes a witness signing key only for witnesses', () => {
    const report = keyAgeReport({
      account: {},
      timeline: [],
      witness: { last_signing_key_update: new Date(NOW - 800 * DAY_MS).toISOString() },
      now: NOW
    })
    expect(report.rows.find(row => row.id === 'witness')).toMatchObject({ status: 'stale' })
    expect(keyAgeReport({ account: {}, timeline: [], now: NOW }).rows.some(row => row.id === 'witness')).toBe(false)
  })

  it('honours custom thresholds', () => {
    const report = keyAgeReport({
      account: {},
      timeline: [event('owner', 0.5)],
      now: NOW,
      reviewDays: 100,
      staleDays: 200
    })
    expect(report.rows.find(row => row.id === 'owner').status).toBe('review')
  })
})

describe('key age reminders', () => {
  it('snoozes, reviews and clears the reminder per account', () => {
    const storage = memoryStorage()
    expect(snoozeKeyAgeReminders('alice', { days: 30, now: NOW }, storage)).toBe(true)
    expect(loadKeyAgeReminder('alice', storage).snoozedUntil).toBe(NOW + 30 * DAY_MS)

    markKeyAgeReviewed('alice', 'fp1', { now: NOW }, storage)
    expect(loadKeyAgeReminder('alice', storage)).toMatchObject({ reviewedAt: NOW, dismissedFingerprint: 'fp1' })

    expect(clearKeyAgeReminder('alice', storage)).toBe(true)
    expect(loadKeyAgeReminder('alice', storage)).toEqual({ snoozedUntil: 0, dismissedFingerprint: '', reviewedAt: 0 })
  })

  it('suppresses attention while snoozed or dismissed for the current authorities', () => {
    const report = keyAgeReport({ account: {}, timeline: [event('owner', 3)], now: NOW })
    expect(keyAgeNeedsAttention(report, null, { fingerprint: 'fp1', now: NOW })).toBe(true)
    expect(keyAgeNeedsAttention(report, { snoozedUntil: NOW + DAY_MS }, { fingerprint: 'fp1', now: NOW })).toBe(false)
    expect(keyAgeNeedsAttention(report, { dismissedFingerprint: 'fp1' }, { fingerprint: 'fp1', now: NOW })).toBe(false)
    // A changed authority fingerprint re-opens the reminder.
    expect(keyAgeNeedsAttention(report, { dismissedFingerprint: 'fp1' }, { fingerprint: 'fp2', now: NOW })).toBe(true)
    expect(dismissKeyAgeReminders('alice', 'fp1', memoryStorage())).toBe(true)
  })
})
