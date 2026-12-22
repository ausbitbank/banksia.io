import { describe, expect, it } from 'vitest'
import {
  buildRenewalIcs,
  renewalIcsFileName,
  renewalStatus
} from '../../src/services/governance/governanceRenewal'

const NOW = Date.parse('2026-12-22T00:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000

function hiveTime (timestamp) {
  return new Date(timestamp).toISOString().slice(0, 19)
}

function account (overrides = {}) {
  return {
    name: 'alice',
    witness_votes: ['bob', 'carol'],
    proxy: '',
    governance_vote_expiration_ts: hiveTime(NOW + 20 * DAY_MS),
    ...overrides
  }
}

function proposal (id, overrides = {}) {
  return {
    id,
    subject: 'Proposal ' + id,
    status: 'active',
    start_date: '2026-12-01T00:00:00',
    end_date: '2027-06-01T00:00:00',
    total_votes: '1000000',
    ...overrides
  }
}

describe('renewalStatus', () => {
  it('summarises expiring witness and proposal ballots with explicit operations', () => {
    const status = renewalStatus({
      account: account(),
      proposals: [
        proposal(10),
        proposal(11, { end_date: '2026-12-01T00:00:00' })
      ],
      votedProposalIds: new Set([10, 11, 99]),
      now: NOW
    })

    expect(status.available).toBe(true)
    expect(status.state).toBe('expiring')
    expect(status.daysLeft).toBe(20)
    expect(status.proxy).toBe('')
    expect(status.witness.count).toBe(2)
    expect(status.witness.operation.available).toBe(true)
    expect(status.witness.operation.items).toHaveLength(2)
    expect(status.witness.operation.items[0][2][0]).toBe('account_witness_vote')
    expect(status.witness.operation.items[0][2][1]).toMatchObject({ account: 'alice', witness: 'bob', approve: true })
    expect(status.proposals.available).toBe(true)
    expect(status.proposals.activeIds).toEqual([10])
    expect(status.proposals.dormantIds).toEqual([11, 99])
    expect(status.proposals.operation.available).toBe(true)
    expect(status.proposals.operation.item[2]).toEqual([
      'update_proposal_votes',
      { voter: 'alice', proposal_ids: [10], approve: true, extensions: [] }
    ])
    expect(status.warnings.some(warning => warning.id === 'expiring')).toBe(true)
    expect(status.warnings.some(warning => warning.id === 'dormant-proposals')).toBe(true)
  })

  it('reports proposal ballots as unavailable until the list is loaded', () => {
    const status = renewalStatus({
      account: account(),
      proposals: null,
      votedProposalIds: [10],
      now: NOW
    })

    expect(status.proposals.available).toBe(false)
    expect(status.proposals.operation.available).toBe(false)
    expect(status.proposals.operation.item).toBeNull()
    expect(status.proposals.operation.reason).toMatch(/unavailable|loading/i)
    expect(status.warnings.some(warning => warning.id === 'proposals-unavailable')).toBe(true)
  })

  it('disables direct renewals when a proxy controls the account', () => {
    const status = renewalStatus({
      account: account({ proxy: 'Trusted' }),
      proposals: [proposal(10)],
      votedProposalIds: [10],
      now: NOW
    })

    expect(status.proxy).toBe('trusted')
    expect(status.witness.operation.available).toBe(false)
    expect(status.witness.operation.items).toEqual([])
    expect(status.witness.operation.reason).toContain('@trusted')
    expect(status.proposals.operation.available).toBe(false)
    expect(status.proposals.operation.item).toBeNull()
    expect(status.copy.proxyNotice).toContain('@trusted')
    expect(status.warnings.some(warning => warning.id === 'proxy')).toBe(true)
  })

  it('warns when governance votes have expired', () => {
    const status = renewalStatus({
      account: account({ governance_vote_expiration_ts: hiveTime(NOW - 2 * DAY_MS) }),
      proposals: [],
      votedProposalIds: [],
      now: NOW
    })

    expect(status.state).toBe('expired')
    expect(status.warnings[0]).toMatchObject({ id: 'expired', severity: 'critical' })
    expect(status.proposals.operation.reason).toMatch(/No active proposal votes/)
  })

  it('returns an unavailable summary when signed out', () => {
    const status = renewalStatus({ account: null, now: NOW })
    expect(status.available).toBe(false)
    expect(status.account).toBe('')
    expect(status.witness.operation.available).toBe(false)
    expect(status.proposals.available).toBe(false)
    expect(status.hasBallots).toBe(false)
  })
})

describe('renewal calendar reminder', () => {
  it('builds a local .ics file without any operations', () => {
    const status = renewalStatus({
      account: account(),
      proposals: [],
      votedProposalIds: [],
      now: NOW
    })
    const ics = buildRenewalIcs(status, { now: NOW, reminderDays: 7 })

    expect(renewalIcsFileName('@Alice')).toBe('hive-governance-renewal-alice.ics')
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('BEGIN:VEVENT')
    expect(ics).toContain('SUMMARY:Hive governance votes expire for @alice')
    expect(ics).toContain('SUMMARY:Renew Hive governance votes for @alice soon')
    expect(ics).toContain('TRIGGER:-P7D')
    expect(ics).toContain('BEGIN:VALARM')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics).not.toMatch(/account_witness_vote|update_proposal_votes/)
  })

  it('returns no calendar when the expiry is unknown', () => {
    const status = renewalStatus({
      account: account({ governance_vote_expiration_ts: '1970-01-01T00:00:00' }),
      proposals: [],
      votedProposalIds: [],
      now: NOW
    })
    expect(buildRenewalIcs(status, { now: NOW })).toBe('')
  })
})
