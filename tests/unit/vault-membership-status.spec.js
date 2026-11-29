import { describe, expect, it } from 'vitest'

import {
  dayOffset,
  membershipDay,
  membershipSummary,
  relativeDayLabel
} from '../../src/pages/subscriptions.vue'
import { formatVaultDate, grantAccessLabel } from '../../src/components/blog/VaultPaywall.vue'

const NOW = Date.parse('2026-11-29T12:00:00Z')

function plan (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'membership',
    product: 'alice/membership',
    status: 'active',
    hasOpenTransfer: false,
    accessUntil: '',
    nextPayment: '',
    ...overrides
  }
}

describe('membership date copy', () => {
  it('formats chain timestamps as short UTC dates', () => {
    expect(membershipDay('2026-12-28T09:30:00Z')).toBe('28 Dec 2026')
    expect(membershipDay('2026-12-28T09:30:00')).toBe('28 Dec 2026')
    expect(membershipDay('')).toBe('')
    expect(membershipDay('not-a-date')).toBe('')
    expect(formatVaultDate('2026-12-28T09:30:00Z')).toBe('28 Dec 2026')
  })

  it('counts whole calendar days and phrases them in plain language', () => {
    expect(dayOffset('2026-12-28T09:30:00Z', NOW)).toBe(29)
    expect(dayOffset('2026-11-26T09:30:00Z', NOW)).toBe(-3)
    expect(dayOffset('', NOW)).toBeNull()

    expect(relativeDayLabel('2026-11-29T23:00:00Z', NOW)).toBe('today')
    expect(relativeDayLabel('2026-11-30T01:00:00Z', NOW)).toBe('tomorrow')
    expect(relativeDayLabel('2026-11-28T01:00:00Z', NOW)).toBe('yesterday')
    expect(relativeDayLabel('2026-12-11T09:00:00Z', NOW)).toBe('in 12 days')
    expect(relativeDayLabel('2026-11-26T09:00:00Z', NOW)).toBe('3 days ago')
    expect(relativeDayLabel('', NOW)).toBe('')
  })
})

describe('membershipSummary', () => {
  it('says the membership ended and offers a renewal', () => {
    const summary = membershipSummary(plan({
      status: 'expired',
      accessUntil: '2026-11-26T10:00:00Z'
    }), NOW)

    expect(summary).toMatchObject({
      tone: 'ended',
      title: 'Membership ended',
      renew: true,
      renewLabel: 'Renew membership'
    })
    expect(summary.note).toContain('Access ended 3 days ago (26 Nov 2026).')
    expect(summary.note).toContain('Renew to keep reading.')
  })

  it('treats a cancelled plan with access left as a rejoin action', () => {
    const summary = membershipSummary(plan({
      status: 'canceled',
      accessUntil: '2026-12-11T10:00:00Z'
    }), NOW)

    expect(summary).toMatchObject({
      tone: 'warning',
      title: 'Canceled',
      renew: true,
      renewLabel: 'Rejoin membership'
    })
    expect(summary.note).toBe('Access ends in 12 days (11 Dec 2026). Rejoin to keep your membership.')
  })

  it('asks a cancelled member to rejoin after access has ended', () => {
    const summary = membershipSummary(plan({
      status: 'canceled',
      accessUntil: '2026-11-26T10:00:00Z'
    }), NOW)

    expect(summary.title).toBe('Membership ended')
    expect(summary.renewLabel).toBe('Rejoin membership')
    expect(summary.note).toContain('You canceled this membership.')
    expect(summary.note).toContain('Rejoin to keep reading.')
  })

  it('says an open recurring transfer renews', () => {
    const summary = membershipSummary(plan({
      hasOpenTransfer: true,
      accessUntil: '2026-12-28T10:00:00Z',
      nextPayment: '2026-12-28T10:00:00Z'
    }), NOW)

    expect(summary).toMatchObject({
      tone: 'active',
      title: 'Renews on 28 Dec 2026',
      renew: false
    })
    expect(summary.note).toBe('Your recurring payment keeps access open.')
  })

  it('warns when an open recurring transfer is due within seven days', () => {
    const summary = membershipSummary(plan({
      hasOpenTransfer: true,
      accessUntil: '2026-12-02T10:00:00Z',
      nextPayment: '2026-12-02T10:00:00Z'
    }), NOW)

    expect(summary.tone).toBe('warning')
    expect(summary.title).toBe('Renews soon — 2 Dec 2026')
    expect(summary.note).toContain('due in 3 days')
  })

  it('says access ends with no renewal scheduled', () => {
    const summary = membershipSummary(plan({
      accessUntil: '2026-12-11T10:00:00Z'
    }), NOW)

    expect(summary).toMatchObject({
      tone: 'active',
      title: 'Access ends 11 Dec 2026',
      renew: false
    })
    expect(summary.note).toBe('No renewal is scheduled.')
  })

  it('warns and offers renewal when access ends within seven days', () => {
    const summary = membershipSummary(plan({
      accessUntil: '2026-12-02T10:00:00Z'
    }), NOW)

    expect(summary).toMatchObject({
      tone: 'warning',
      title: 'Ends soon',
      renew: true,
      renewLabel: 'Renew membership'
    })
    expect(summary.note).toBe('Access ends in 3 days (2 Dec 2026). No renewal is scheduled.')
  })

  it('falls back to a neutral active state without dates', () => {
    const summary = membershipSummary(plan(), NOW)
    expect(summary).toEqual({
      tone: 'active',
      title: 'Active',
      note: 'No renewal is scheduled.',
      renew: false,
      renewLabel: ''
    })
  })
})

describe('grantAccessLabel', () => {
  it('describes the access end date of an unlocked post', () => {
    expect(grantAccessLabel('2026-12-27T12:00:00Z', NOW)).toEqual({
      tone: 'active',
      text: 'Access ends 27 Dec 2026'
    })
  })

  it('flags grants that end within seven days', () => {
    expect(grantAccessLabel('2026-12-02T12:00:00Z', NOW)).toEqual({
      tone: 'soon',
      text: 'Access ends in 3 days — 2 Dec 2026'
    })
    expect(grantAccessLabel('2026-11-30T12:00:00Z', NOW)).toEqual({
      tone: 'soon',
      text: 'Access ends tomorrow — 30 Nov 2026'
    })
  })

  it('describes an ended grant and ignores missing dates', () => {
    expect(grantAccessLabel('2026-11-26T12:00:00Z', NOW)).toEqual({
      tone: 'ended',
      text: 'Access ended 26 Nov 2026'
    })
    expect(grantAccessLabel('', NOW)).toBeNull()
  })
})
