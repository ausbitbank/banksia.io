import { describe, expect, it } from 'vitest'
import {
  accountPublicKeys,
  activeWitnesses,
  formFromMedianProps,
  governanceExpiry,
  signingKeyReuse,
  signingKeySafety,
  witnessAlerts,
  witnessFormDiff,
  witnessProductionSummary,
  witnessPropsComparison,
  witnessRankInfo,
  witnessVersionStatus
} from '../../src/services/witness/witnessControl'
import { DISABLED_SIGNING_KEY } from '../../src/services/witness/witnesses'
import { feedStatus } from '../../src/services/witness/witnessFeed'

const GLOBAL_PROPS = {
  total_vesting_shares: '1000000000.000000 VESTS',
  total_vesting_fund_hive: '1000000.000 HIVE',
  head_block_number: 1000
}

const NOW = Date.parse('2026-12-03T12:00:00Z')

function witness (index, overrides = {}) {
  return {
    owner: 'w' + index,
    votes: String((1000 - index) * 1e9),
    signing_key: 'STM-key-' + index,
    running_version: '1.28.9',
    last_confirmed_block_num: 995,
    total_missed: 2,
    props: {
      account_creation_fee: '3.000 HIVE',
      maximum_block_size: 65536,
      hbd_interest_rate: 800,
      account_subsidy_budget: 797,
      account_subsidy_decay: 347321
    },
    hbd_exchange_rate: { base: '0.034 HBD', quote: '1.000 HIVE' },
    last_hbd_exchange_update: '2026-12-03T10:00:00',
    ...overrides
  }
}

describe('active witness rank', () => {
  it('skips disabled witnesses and shows the active and raw rank', () => {
    const witnesses = Array.from({ length: 25 }, (_, index) => witness(index))
    witnesses.splice(1, 0, witness(99, {
      owner: 'disabled',
      votes: String(999 * 1e9),
      signing_key: DISABLED_SIGNING_KEY
    }))

    expect(activeWitnesses(witnesses)).toHaveLength(25)

    const target = witnessRankInfo(witnesses, 'w19', GLOBAL_PROPS)
    expect(target).toMatchObject({
      found: true,
      rawRank: 21,
      activeRank: 20,
      inTopTwenty: true,
      inConsensus: true,
      cutoffOwner: 'w19'
    })
    expect(target.bufferHp).toBeCloseTo(0)

    const runnerUp = witnessRankInfo(witnesses, 'w20', GLOBAL_PROPS)
    expect(runnerUp).toMatchObject({
      rawRank: 22,
      activeRank: 21,
      inTopTwenty: false,
      inConsensus: true
    })
    expect(runnerUp.gapHp).toBeCloseTo(1)
  })

  it('reports a missing witness without throwing', () => {
    const info = witnessRankInfo([witness(0)], 'nobody', GLOBAL_PROPS)
    expect(info.found).toBe(false)
    expect(info.approvalHp).toBe(0)
  })
})

describe('witness property comparison', () => {
  const median = {
    account_creation_fee: '3.000 HIVE',
    maximum_block_size: 65536,
    hbd_interest_rate: 800,
    account_subsidy_budget: 797,
    account_subsidy_decay: 347321
  }

  it('marks matching props as aligned', () => {
    const result = witnessPropsComparison(witness(0).props, median)
    expect(result.allMatch).toBe(true)
    expect(result.mismatchCount).toBe(0)
    expect(result.rows).toHaveLength(5)
  })

  it('detects above and below values', () => {
    const result = witnessPropsComparison({
      ...witness(0).props,
      maximum_block_size: 131072,
      hbd_interest_rate: 700
    }, median)
    expect(result.allMatch).toBe(false)
    expect(result.rows.find(row => row.key === 'maximum_block_size').status).toBe('above')
    expect(result.rows.find(row => row.key === 'hbd_interest_rate').status).toBe('below')
  })

  it('builds form fields from median props and only reports real form changes', () => {
    expect(formFromMedianProps(median)).toEqual({
      accountCreationFee: '3.000 HIVE',
      maximumBlockSize: 65536,
      hbdInterestPercent: 8,
      subsidyBudget: 797,
      subsidyDecay: 347321
    })

    const form = {
      url: 'https://alice.example',
      signingKey: 'STM5jR9MjQeUrDJW7mM6Ru1G69Ad5y6LzqdY6PggvfCs9fV7mQydu',
      accountCreationFee: '3.000 HIVE',
      maximumBlockSize: 131072,
      hbdInterestPercent: 8,
      subsidyBudget: 797,
      subsidyDecay: 347321
    }
    const initial = { ...form, url: 'https://old.example', maximumBlockSize: 65536, signingKey: 'STM-old' }
    const diff = witnessFormDiff(form, initial)
    expect(diff.map(row => row.key)).toEqual(['url', 'signingKey', 'maximumBlockSize'])
    expect(diff.find(row => row.key === 'maximumBlockSize').to).toBe('131,072 B')
    expect(diff.find(row => row.key === 'signingKey').to).toContain('…')
  })
})

describe('witness key safety', () => {
  const account = {
    owner: { key_auths: [['STM-owner', 1]] },
    active: { key_auths: [['STM-active', 1]] },
    posting: { key_auths: [['STM-posting', 1]] },
    memo_key: 'STM-memo'
  }

  it('collects account public keys', () => {
    expect(accountPublicKeys(account)).toEqual(['STM-owner', 'STM-active', 'STM-posting', 'STM-memo'])
  })

  it('finds a signing key reused by another witness', () => {
    const witnesses = [witness(0, { signing_key: 'STM-shared' }), witness(1, { signing_key: 'STM-shared' })]
    expect(signingKeyReuse(witnesses, 'STM-shared', 'w0')).toEqual(['w1'])
    expect(signingKeyReuse(witnesses, DISABLED_SIGNING_KEY, 'w0')).toEqual([])
  })

  it('flags disabled keys, account-key reuse and shared witness keys', () => {
    const disabled = signingKeySafety({
      witness: { owner: 'alice', signing_key: DISABLED_SIGNING_KEY },
      account,
      witnesses: []
    })
    expect(disabled[0]).toMatchObject({ id: 'signing-disabled', severity: 'critical' })

    const reused = signingKeySafety({
      witness: { owner: 'alice', signing_key: 'STM-active' },
      account,
      witnesses: []
    })
    expect(reused.map(item => item.id)).toContain('account-key-reuse')

    const shared = signingKeySafety({
      witness: { owner: 'alice', signing_key: 'STM-shared' },
      account,
      witnesses: [
        { owner: 'alice', signing_key: 'STM-shared' },
        { owner: 'bob', signing_key: 'STM-shared' }
      ]
    })
    expect(shared.map(item => item.id)).toContain('witness-key-reuse')
  })
})

describe('witness production summary', () => {
  it('reports signing status, gap and recent producer rewards', () => {
    const rewards = [
      [1, { timestamp: '2026-12-03T10:00:00', block: 990, op: ['producer_reward', { producer: 'alice', vesting_shares: '1000000 VESTS' }] }],
      [2, { timestamp: '2026-12-03T11:00:00', block: 995, op: ['producer_reward', { producer: 'alice', vesting_shares: '1000000 VESTS' }] }]
    ]
    const summary = witnessProductionSummary({
      witness: { owner: 'alice', last_confirmed_block_num: 995, total_missed: 2, signing_key: 'STM-key' },
      globalProps: GLOBAL_PROPS,
      schedule: {
        current_shuffled_witnesses: ['bob', 'alice', 'carol'],
        next_shuffle_block_num: 1010,
        num_scheduled_witnesses: 21
      },
      rewards,
      scheduled: true,
      now: NOW
    })

    expect(summary.status.key).toBe('signing')
    expect(summary.gap).toBe(5)
    expect(summary.schedulePosition).toBe(2)
    expect(summary.nextShuffleIn).toBe(10)
    expect(summary.rewardCount24h).toBe(2)
    expect(summary.rewardHp24h).toBeCloseTo(2000)
    expect(summary.recentSignings).toHaveLength(2)
  })

  it('marks a backup witness as not scheduled and a disabled witness as disabled', () => {
    const standby = witnessProductionSummary({
      witness: { owner: 'alice', last_confirmed_block_num: 900, signing_key: 'STM-key' },
      globalProps: GLOBAL_PROPS,
      scheduled: false,
      now: NOW
    })
    expect(standby.status.key).toBe('standby')

    const disabled = witnessProductionSummary({
      witness: { owner: 'alice', last_confirmed_block_num: 900, signing_key: DISABLED_SIGNING_KEY },
      globalProps: GLOBAL_PROPS,
      scheduled: false,
      now: NOW
    })
    expect(disabled.status.key).toBe('disabled')
  })
})

describe('witness alerts', () => {
  it('surfaces feed, version, rank, governance and RC problems in severity order', () => {
    const witnesses = Array.from({ length: 25 }, (_, index) => witness(index))
    const account = { governance_vote_expiration_ts: '2026-12-10T00:00:00' }
    const witnessRow = witnesses[24]
    witnessRow.running_version = '1.27.0'
    witnessRow.last_hbd_exchange_update = '2026-12-01T00:00:00'
    const rankInfo = witnessRankInfo(witnesses, witnessRow.owner, GLOBAL_PROPS)
    const feed = feedStatus({ witness: witnessRow, median: 0.04, now: NOW })
    const alerts = witnessAlerts({
      witness: witnessRow,
      account,
      globalProps: GLOBAL_PROPS,
      schedule: { majority_version: '1.28.9' },
      rankInfo,
      feed,
      rc: { feedAffordable: 0 },
      governance: governanceExpiry(account, NOW),
      production: { status: { key: 'signing' }, gap: 5 },
      hardforkVersion: '1.28.0',
      feedTargetHours: 4,
      now: NOW
    })

    const ids = alerts.map(alert => alert.id)
    expect(ids).toContain('feed-due')
    expect(ids).toContain('version-mismatch')
    expect(ids).toContain('outside-top-20')
    expect(ids).toContain('governance-expiry')
    expect(ids).toContain('low-rc')
    expect(alerts[0].severity).toBe('critical')
  })

  it('reports no alerts for a healthy witness inside the elected set', () => {
    const witnesses = Array.from({ length: 25 }, (_, index) => witness(index))
    const row = witnesses[11]
    const rankInfo = {
      ...witnessRankInfo(witnesses, row.owner, GLOBAL_PROPS),
      bufferHp: 2000000
    }
    const feed = feedStatus({ witness: row, median: 0.034, now: NOW, rank: rankInfo.activeRank })
    const alerts = witnessAlerts({
      witness: row,
      globalProps: GLOBAL_PROPS,
      schedule: { majority_version: '1.28.9' },
      rankInfo,
      feed,
      rc: { feedAffordable: 10 },
      governance: { available: false, expiring: false },
      production: { status: { key: 'signing' }, gap: 2 },
      hardforkVersion: '1.28.0',
      now: NOW
    })
    expect(alerts).toEqual([])
  })
})

describe('governance expiry and version status', () => {
  it('flags governance votes expiring within 30 days', () => {
    const expiry = governanceExpiry({ governance_vote_expiration_ts: '2026-12-10T00:00:00' }, NOW)
    expect(expiry.available).toBe(true)
    expect(expiry.expiring).toBe(true)
    expect(expiry.daysLeft).toBeLessThan(30)
  })

  it('treats a missing or epoch governance timestamp as unavailable', () => {
    expect(governanceExpiry({}, NOW).available).toBe(false)
    expect(governanceExpiry({ governance_vote_expiration_ts: '1970-01-01T00:00:00' }, NOW).available).toBe(false)
  })

  it('compares running software with majority and hardfork versions', () => {
    expect(witnessVersionStatus({
      runningVersion: '1.28.9',
      majorityVersion: '1.28.9',
      hardforkVersion: '1.28.0'
    })).toMatchObject({ aligned: true, label: 'Aligned' })

    expect(witnessVersionStatus({
      runningVersion: '1.27.0',
      majorityVersion: '1.28.9',
      hardforkVersion: '1.28.0'
    })).toMatchObject({ aligned: false, color: 'orange' })
  })
})
