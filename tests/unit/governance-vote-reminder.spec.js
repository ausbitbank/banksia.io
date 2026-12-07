import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import GovernanceVoteReminder from '../../src/components/ui/GovernanceVoteReminder.vue'

const DAY_MS = 24 * 60 * 60 * 1000

function makeWrapper ({ account, sessionGet = null } = {}) {
  const getAccount = vi.fn()
  const routerPush = vi.fn(() => Promise.resolve())
  const sessionRows = new Map()
  const sessionSet = vi.fn((key, value) => sessionRows.set(key, value))
  const sessionGetItem = vi.fn(key => (
    sessionGet === true ? true : (sessionRows.has(key) ? sessionRows.get(key) : null)
  ))
  const wrapper = mount(GovernanceVoteReminder, {
    global: {
      plugins: [[Quasar, {}]],
      mocks: {
        $hiveStore: {
          user: { username: 'alice' },
          accounts: { alice: account },
          getAccount
        },
        $q: {
          sessionStorage: {
            getItem: sessionGetItem,
            set: sessionSet,
            remove: vi.fn()
          },
          notify: vi.fn()
        },
        $router: { push: routerPush }
      }
    }
  })
  return { wrapper, getAccount, routerPush, sessionSet }
}

beforeEach(() => {
  localStorage.clear()
})

describe('GovernanceVoteReminder', () => {
  it('shows a renewal warning inside the final month', async () => {
    const { wrapper } = makeWrapper({
      account: {
        name: 'alice',
        witness_votes: ['one'],
        governance_vote_expiration_ts: new Date(Date.now() + 10 * DAY_MS).toISOString()
      }
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.vote-reminder').exists()).toBe(true)
    expect(wrapper.text()).toContain('Renew your witness votes')
    expect(wrapper.text()).toContain('expire in 10 days')
  })

  it('shows an expired message for a past timestamp', async () => {
    const { wrapper } = makeWrapper({
      account: {
        name: 'alice',
        witness_votes: ['one'],
        governance_vote_expiration_ts: '2020-01-01T00:00:00'
      }
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('Your witness votes have expired')
    expect(wrapper.text()).toContain('Jan 1, 2020')
  })

  it('stays hidden for accounts with no recorded governance votes', async () => {
    const { wrapper } = makeWrapper({
      account: {
        name: 'alice',
        witness_votes: [],
        governance_vote_expiration_ts: '1969-12-31T23:59:59'
      }
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.vote-reminder').exists()).toBe(false)
  })

  it('stays hidden when the current session already dismissed it', async () => {
    const { wrapper } = makeWrapper({
      account: {
        name: 'alice',
        witness_votes: ['one'],
        governance_vote_expiration_ts: new Date(Date.now() + 10 * DAY_MS).toISOString()
      },
      sessionGet: true
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.vote-reminder').exists()).toBe(false)
  })

  it('dismisses without reopening on the next refresh', async () => {
    const { wrapper, sessionSet } = makeWrapper({
      account: {
        name: 'alice',
        witness_votes: ['one'],
        governance_vote_expiration_ts: new Date(Date.now() + 10 * DAY_MS).toISOString()
      }
    })
    await wrapper.vm.$nextTick()

    wrapper.vm.dismiss()
    await wrapper.vm.$nextTick()
    wrapper.vm.refresh()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.vote-reminder').exists()).toBe(false)
    expect(sessionSet).toHaveBeenCalledTimes(1)
  })

  it('routes to the witness directory from the call to action', async () => {
    const { wrapper, routerPush } = makeWrapper({
      account: {
        name: 'alice',
        witness_votes: ['one'],
        governance_vote_expiration_ts: new Date(Date.now() + 10 * DAY_MS).toISOString()
      }
    })
    await wrapper.vm.$nextTick()

    wrapper.vm.review()

    expect(routerPush).toHaveBeenCalledWith('/witnesses')
  })
})
