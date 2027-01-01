import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar, QTable } from 'quasar'
import VotesDialog from '../../src/components/VotesDialog.vue'
import {
  normalizeVotes,
  normalizeVote,
  postPayoutInfo,
  priceVotes,
  sumVoteValues
} from '../../src/services/voteBreakdown'
import { voteDirection } from '../../src/utils/vote'

const { fetchActiveVotes, fetchRewardFund, fetchMedianHistoryPrice } = vi.hoisted(() => ({
  fetchActiveVotes: vi.fn(),
  fetchRewardFund: vi.fn(),
  fetchMedianHistoryPrice: vi.fn()
}))
vi.mock('../../src/services/account/accountDownvotes', () => ({ fetchActiveVotes }))
vi.mock('../../src/services/chain/chainData', () => ({ fetchRewardFund, fetchMedianHistoryPrice }))

const global = {
  plugins: [[Quasar, {}]],
  components: { QTable },
  stubs: { RouterLink: { template: '<a><slot /></a>' } },
  directives: { 'close-popup': () => {} }
}

const rewardFund = { recent_claims: '1000000000000000', reward_balance: '50000.000 HIVE' }
const medianHistory = { base: '0.500 HBD', quote: '1.000 HIVE' }

describe('vote breakdown normalisation', () => {
  it('drops entries that cannot be rendered', () => {
    expect(normalizeVotes(undefined)).toEqual([])
    expect(normalizeVotes(null)).toEqual([])
    expect(normalizeVotes('not-a-list')).toEqual([])
    expect(normalizeVotes([null, {}, { voter: '' }, { voter: 'alice' }])).toEqual([
      { voter: 'alice', rshares: 0, percent: null, reputation: null, time: '' }
    ])
  })

  it('coerces string numbers from condenser and bridge rows', () => {
    expect(normalizeVote({ voter: 'alice', rshares: '123', percent: '5000', reputation: '42000000000000', time: '2026-01-01T00:00:00' }))
      .toEqual({ voter: 'alice', rshares: 123, percent: 5000, reputation: 42000000000000, time: '2026-01-01T00:00:00' })
  })

  it('classifies by rshares, then by percent', () => {
    expect(voteDirection({ rshares: 5 })).toBe(1)
    expect(voteDirection({ rshares: '-5' })).toBe(-1)
    expect(voteDirection({ rshares: 0, percent: -10000 })).toBe(-1)
    expect(voteDirection({ rshares: '0', percent: '0' })).toBe(0)
    expect(voteDirection(null)).toBe(0)
  })
})

describe('vote value pricing', () => {
  it('estimates signed HIVE and USD values from the reward fund', () => {
    const rows = priceVotes([
      { voter: 'alice', rshares: 20000000000 },
      { voter: 'bob', rshares: -10000000000 },
      { voter: 'carol', rshares: 0 }
    ], { rewardFund, medianHistory })

    expect(rows[0]).toMatchObject({ valueSource: 'estimate', valueHive: 1, valueUsd: 0.5, valueSort: 20000000000 })
    expect(rows[1].valueHive).toBeCloseTo(-0.5)
    expect(rows[1].valueUsd).toBeCloseTo(-0.25)
    expect(rows[2]).toMatchObject({ valueSource: 'none', valueHive: null, valueUsd: null })
  })

  it('uses the post payout share when the payout and net rshares are known', () => {
    const post = {
      pending_payout_value: '10.000 HBD',
      net_rshares: '1000',
      created: '2026-01-01T00:00:00',
      cashout_time: '2026-01-08T00:00:00'
    }
    const rows = priceVotes([
      { voter: 'alice', rshares: 500 },
      { voter: 'bob', rshares: -100 }
    ], { post, medianHistory })

    expect(rows[0]).toMatchObject({ valueSource: 'post', valueHbd: 5, valueUsd: 5 })
    expect(rows[0].valueHive).toBeCloseTo(10)
    expect(rows[1].valueUsd).toBeCloseTo(-1)
    expect(rows[1].valueHive).toBeCloseTo(-2)
    expect(postPayoutInfo(post)).toMatchObject({ totalHbd: 10, paid: false })
  })

  it('marks post-payout votes as signals and recovers net rshares for paid posts', () => {
    const post = {
      total_payout_value: '8.000 HBD',
      curator_payout_value: '2.000 HBD',
      created: '2026-01-01T00:00:00'
    }
    const rows = priceVotes([
      { voter: 'alice', rshares: 500, time: '2026-01-02T00:00:00' },
      { voter: 'bob', rshares: 500, time: '2026-01-10T00:00:00' }
    ], { post, medianHistory })

    expect(rows[0]).toMatchObject({ valueSource: 'post', valueHbd: 10, valueUsd: 10 })
    expect(rows[1]).toMatchObject({ valueSource: 'signal', valueUsd: null, valueHive: null })
    expect(sumVoteValues(rows)).toMatchObject({ count: 1 })
    expect(sumVoteValues(rows).usd).toBeCloseTo(10)
  })

  it('sums known values and leaves unavailable fields null', () => {
    const rows = [
      { valueHive: 1, valueUsd: 0.5 },
      { valueHive: -0.5, valueUsd: -0.25 },
      { valueHive: null, valueUsd: null }
    ]
    expect(sumVoteValues(rows)).toEqual({ hive: 0.5, usd: 0.25, count: 2 })
  })
})

describe('votes dialog resilience', () => {
  beforeEach(() => {
    fetchActiveVotes.mockReset()
    fetchRewardFund.mockReset().mockResolvedValue(rewardFund)
    fetchMedianHistoryPrice.mockReset().mockResolvedValue(medianHistory)
  })

  it('renders with no vote list instead of throwing', () => {
    const wrapper = mount(VotesDialog, { props: { votes: undefined }, global })
    expect(wrapper.find('.votes-dialog').exists()).toBe(true)
    expect(wrapper.text()).toContain('No votes have been cast on this post yet.')
  })

  it('ignores malformed vote rows', () => {
    const wrapper = mount(VotesDialog, {
      props: { votes: [null, { voter: 'alice', rshares: '123', percent: '5000' }] },
      global
    })
    expect(wrapper.findAll('.votes-grid__item')).toHaveLength(1)
    expect(wrapper.text()).toContain('@alice')
    expect(wrapper.text()).toContain('+50%')
  })

  it('hydrates bridge rows that lack percent and time', async () => {
    fetchActiveVotes.mockResolvedValueOnce([
      { voter: 'alice', rshares: 100, percent: 5000, reputation: null, time: '2026-01-01T00:00:00' },
      { voter: 'bob', rshares: 200, percent: 10000, reputation: null, time: '2026-01-01T01:00:00' }
    ])
    const tableStub = {
      name: 'QTable',
      props: ['rows'],
      template: '<div class="q-table-stub"><span v-for="row in rows" :key="row.voter">{{ row.voter }}:{{ row.percent }}:{{ row.time }}</span></div>'
    }
    const wrapper = mount(VotesDialog, {
      props: {
        author: 'carol',
        permlink: 'post',
        votes: [{ voter: 'alice', rshares: 100 }, { voter: 'bob', rshares: 200 }]
      },
      global: {
        ...global,
        components: { QTable: tableStub }
      }
    })

    expect(fetchActiveVotes).toHaveBeenCalledWith('carol', 'post')
    await flushPromises()
    expect(wrapper.text()).toContain('+100%')
    expect(wrapper.text()).toContain('+50%')

    await wrapper.setData({ view: 'table' })
    const tableText = wrapper.get('.q-table-stub').text()
    expect(tableText).toContain('alice:5000:2026-01-01T00:00:00')
    expect(tableText).toContain('bob:10000:2026-01-01T01:00:00')
  })

  it('keeps supplied rows visible when fetching active votes fails', async () => {
    fetchActiveVotes.mockRejectedValueOnce(new Error('node down'))
    const wrapper = mount(VotesDialog, {
      props: {
        author: 'carol',
        permlink: 'post',
        votes: [{ voter: 'alice', rshares: 100 }]
      },
      global
    })

    await flushPromises()
    expect(fetchActiveVotes).toHaveBeenCalledWith('carol', 'post')
    expect(wrapper.find('[role="alert"]').text()).toContain('node down')
    expect(wrapper.text()).toContain('@alice')
    expect(wrapper.text()).not.toContain('No votes have been cast')
  })

  it('shows signed HIVE and USD values per vote and in the totals', async () => {
    const wrapper = mount(VotesDialog, {
      props: {
        votes: [
          { voter: 'alice', rshares: 20000000000, percent: 10000, time: '2026-01-01T00:00:00' },
          { voter: 'bob', rshares: -10000000000, percent: -5000, time: '2026-01-01T01:00:00' }
        ]
      },
      global
    })
    await flushPromises()

    const upLink = wrapper.find('.votes-grid__link')
    expect(upLink.text()).toContain('@alice')
    expect(upLink.text()).toContain('+$0.50')
    expect(upLink.text()).toContain('+100%')
    expect(wrapper.text()).toContain('≈ 1.00 HIVE ($0.50)')
    expect(wrapper.text()).toContain('≈ -0.50 HIVE (-$0.25)')

    await wrapper.setData({ view: 'table' })
    const tableText = wrapper.find('.votes-dialog__table').text()
    expect(tableText).toContain('Value')
    expect(tableText).toContain('+$0.50')
    expect(tableText).toContain('+1.00 HIVE')
    expect(tableText).toContain('-$0.25')
    expect(tableText).toContain('-0.50 HIVE')
    expect(tableText).toContain('-50%')
    expect(tableText).toContain('-10.0B')
    expect(wrapper.find('.votes-dialog__legend').text()).toContain('estimated from each vote\'s rshares')
  })

  it('uses the post payout share when the post is supplied', async () => {
    const wrapper = mount(VotesDialog, {
      props: {
        post: {
          pending_payout_value: '10.000 HBD',
          net_rshares: '1000',
          created: '2026-01-01T00:00:00',
          cashout_time: '2026-01-08T00:00:00'
        },
        votes: [
          { voter: 'alice', rshares: 500, percent: 10000, time: '2026-01-02T00:00:00' },
          { voter: 'bob', rshares: -100, percent: -2000, time: '2026-01-02T00:00:00' }
        ]
      },
      global
    })
    await flushPromises()
    await wrapper.setData({ view: 'table' })

    const tableText = wrapper.find('.votes-dialog__table').text()
    expect(tableText).toContain('+$5.00')
    expect(tableText).toContain('+10.00 HIVE')
    expect(tableText).toContain('-$1.00')
    expect(tableText).toContain('-2.00 HIVE')
    const legend = wrapper.find('.votes-dialog__legend').text()
    expect(legend).toContain('10.00 HBD')
    expect(legend).toContain('current pending payout')
  })

  it('explains unavailable values when the valuation feeds fail', async () => {
    fetchRewardFund.mockRejectedValueOnce(new Error('fund down'))
    fetchMedianHistoryPrice.mockRejectedValueOnce(new Error('price down'))
    const wrapper = mount(VotesDialog, {
      props: {
        votes: [{ voter: 'alice', rshares: 20000000000, percent: 10000, time: '2026-01-01T00:00:00' }]
      },
      global
    })
    await flushPromises()
    await wrapper.setData({ view: 'table' })

    expect(wrapper.find('.votes-dialog__legend').text()).toContain('Vote values are unavailable right now.')
    expect(wrapper.find('.votes-dialog__table').text()).toContain('—')
    expect(wrapper.find('.votes-dialog__value-main').exists()).toBe(false)
  })
})
