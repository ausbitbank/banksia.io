import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import ProposalCard from 'src/components/ProposalCard.vue'

const GLOBAL_PROPS = {
  total_vesting_shares: '1000000.000000 VESTS',
  total_vesting_fund_hive: '1000000.000000 HIVE'
}

function proposal (overrides = {}) {
  return {
    id: 378,
    creator: 'magi.network',
    receiver: 'magi.network',
    subject: 'Magi Network DHF Proposal 2026',
    permlink: 'magi-network-dhf-proposal-2026',
    start_date: '2026-05-09T00:00:00',
    end_date: '2027-05-09T00:00:00',
    daily_pay: '900.000 HBD',
    total_votes: '12080726',
    status: 'active',
    ...overrides
  }
}

function mountCard (p, props = {}) {
  return mount(ProposalCard, {
    props: {
      p,
      returnProposalVotes: 45_322_795,
      ledgerAsOf: '2026-12-08T00:00:00.000Z',
      ...props
    },
    global: {
      plugins: [[Quasar, {}]],
      mocks: {
        $hiveStore: {
          user: { username: '' },
          globalProps: GLOBAL_PROPS
        }
      },
      stubs: {
        'router-link': { template: '<a><slot /></a>' }
      }
    }
  })
}

describe('proposal card payment truth', () => {
  it('does not claim an unfunded proposal was paid', () => {
    const wrapper = mountCard(proposal())
    const text = wrapper.text()
    expect(text).toContain('Not funded')
    expect(text).toContain('Below the funding threshold')
    expect(text).toContain('0 of 365 days')
    expect(text).not.toContain('191,700')
  })

  it('uses actual ledger paid and funded days when available', () => {
    const wrapper = mountCard(proposal({
      id: 372,
      creator: 'valueplan',
      receiver: 'valueplan',
      subject: 'Value Plan Q2 Proposal (1st Portion)',
      start_date: '2026-04-14T00:00:00',
      end_date: '2026-04-18T00:00:00',
      daily_pay: '10000.000 HBD',
      total_votes: '28146574193377188',
      status: 'expired',
      _dhf: {
        paidHbd: 10833.316,
        fundedDays: 1.1,
        requestedHbd: 40000
      }
    }))
    const text = wrapper.text()
    expect(text).toContain('10,833.32 HBD')
    expect(text).toContain('Through 8 Dec 2026, 00:00 UTC')
    expect(text).toContain('1.1 of 4 days')
    expect(text).toContain('40,000 HBD')
    expect(text).not.toContain('Not funded')
  })

  it('never turns an expired proposal above the current threshold into paid', () => {
    const wrapper = mountCard(proposal({
      id: 999,
      status: 'expired',
      total_votes: '99999999999999999'
    }))
    expect(wrapper.text()).toContain('Not funded')
    expect(wrapper.text()).toContain('0 of 365 days')
  })

  it('shows the return proposal as returned funds, not a grant request', () => {
    const wrapper = mountCard(proposal({
      id: 0,
      creator: 'gtg',
      receiver: 'steem.dao',
      subject: 'Return Proposal',
      start_date: '2019-08-27T00:00:00',
      end_date: '2029-12-31T23:59:59',
      daily_pay: '240000000.000 HBD',
      total_votes: '45322795',
      _dhf: { paidHbd: 277782916.118, fundedDays: 1.2, requestedHbd: 0 }
    }))
    const text = wrapper.text()
    expect(text).toContain('Funding threshold')
    expect(text).toContain('Returned to fund')
    expect(text).toContain('277,782,916.12 HBD')
    expect(text).not.toContain('Unrealistic request')
  })
})
