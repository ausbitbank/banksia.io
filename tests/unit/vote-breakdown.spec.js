import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import VotesDialog from '../../src/components/VotesDialog.vue'
import { normalizeVotes, normalizeVote } from '../../src/services/voteBreakdown'
import { voteDirection } from '../../src/utils/vote'

const { fetchActiveVotes } = vi.hoisted(() => ({ fetchActiveVotes: vi.fn() }))
vi.mock('../../src/services/account/accountDownvotes', () => ({ fetchActiveVotes }))

const global = {
  plugins: [[Quasar, {}]],
  stubs: { RouterLink: { template: '<a><slot /></a>' } },
  directives: { 'close-popup': () => {} }
}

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

describe('votes dialog resilience', () => {
  beforeEach(() => {
    fetchActiveVotes.mockReset()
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
})
