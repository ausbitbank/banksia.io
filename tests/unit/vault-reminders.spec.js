import { describe, expect, it } from 'vitest'
import { buildRenewalReminder, reminderStamp } from '../../src/services/vault/vaultReminders'

describe('buildRenewalReminder', () => {
  const now = new Date('2026-12-01T00:00:00Z')

  it('builds a one-day-before calendar reminder for the next payment', () => {
    const text = buildRenewalReminder({
      account: 'bob',
      author: 'alice',
      amount: '5.000 HBD',
      nextPayment: '2026-12-28T10:00:00Z',
      url: 'https://banksia.io/subscriptions',
      now
    })

    expect(text).toContain('BEGIN:VCALENDAR')
    expect(text).toContain('DTSTART:20261228T100000Z')
    expect(text).toContain('SUMMARY:Banksia membership payment: @alice')
    expect(text).toContain('A membership payment of 5.000 HBD to @alice is scheduled.')
    expect(text).toContain('TRIGGER:-P1D')
    expect(text).toContain('UID:vault-bob-alice-2026-12-28@banksia.io')
  })

  it('falls back to the access end date and escapes text', () => {
    const text = buildRenewalReminder({
      account: 'bob',
      author: 'alice',
      accessUntil: '2026-12-30T00:00:00Z',
      url: 'https://banksia.io/subscriptions?a=1,b=2',
      now
    })

    expect(text).toContain('SUMMARY:Banksia membership access end: @alice')
    expect(text).toContain('access to @alice ends')
    expect(text).toContain('URL:https://banksia.io/subscriptions?a=1\\,b=2')
  })

  it('returns an empty string without a valid date', () => {
    expect(buildRenewalReminder({ author: 'alice' })).toBe('')
    expect(buildRenewalReminder({ nextPayment: 'not-a-date' })).toBe('')
  })
})

describe('reminderStamp', () => {
  it('formats a UTC iCalendar timestamp', () => {
    expect(reminderStamp(new Date('2026-12-01T09:08:07Z'))).toBe('20261201T090807Z')
    expect(reminderStamp('invalid')).toBe('')
  })
})
