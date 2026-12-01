import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import WalletDelegations from '../../src/components/wallet/WalletDelegations.vue'

const { listOutgoingDelegations } = vi.hoisted(() => ({
  listOutgoingDelegations: vi.fn()
}))

vi.mock('../../src/services/delegations', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, listOutgoingDelegations }
})

const GLOBAL_PROPS = {
  empty: false,
  total_vesting_shares: '1000000.000000 VESTS',
  total_vesting_fund_hive: '1000000.000 HIVE'
}

const ACCOUNT = {
  vesting_shares: '5000.000000 VESTS',
  delegated_vesting_shares: '1000.000000 VESTS',
  received_vesting_shares: '200.000000 VESTS',
  vesting_withdraw_rate: '0.000000 VESTS'
}

function mountCard ({ loggedIn = true } = {}) {
  const addToQueue = vi.fn()
  const dialog = vi.fn(() => ({ onOk: (callback) => callback() }))
  const wrapper = mount(WalletDelegations, {
    props: { username: 'alice', loggedIn },
    global: {
      mocks: {
        $hiveStore: {
          globalProps: GLOBAL_PROPS,
          accounts: { alice: ACCOUNT },
          getGlobalProps: vi.fn(),
          getAccount: vi.fn(),
          addToQueue
        },
        $q: {
          dialog,
          notify: vi.fn()
        }
      },
      stubs: {
        'router-link': { props: ['to'], template: '<a><slot /></a>' },
        'q-card': { template: '<div><slot /></div>' },
        'q-card-section': { template: '<div><slot /></div>' },
        'q-avatar': { template: '<div><slot /></div>' },
        'q-img': true,
        'q-icon': true,
        'q-skeleton': true,
        'q-btn': {
          props: ['label', 'ariaLabel'],
          template: '<button :aria-label="ariaLabel"><slot />{{ label }}</button>'
        }
      }
    }
  })
  return { wrapper, addToQueue, dialog }
}

describe('WalletDelegations', () => {
  beforeEach(() => {
    listOutgoingDelegations.mockReset()
    listOutgoingDelegations.mockResolvedValue([
      {
        delegatee: 'bob',
        vesting_shares: '1000.000000 VESTS',
        min_delegation_time: '2026-01-01T00:00:00'
      }
    ])
  })

  it('lists outgoing delegations and emits the row for editing', async () => {
    const { wrapper } = mountCard()
    await flushPromises()

    expect(wrapper.text()).toContain('@bob')
    expect(wrapper.text()).toContain('1,000')
    await wrapper.findAll('.wallet-delegations__actions button')[0].trigger('click')

    const [payload] = wrapper.emitted('open-delegation')[0]
    expect(payload).toMatchObject({ delegatee: 'bob', delegations: [{ delegatee: 'bob' }] })
    expect(payload.hp).toBeCloseTo(1000)
  })

  it('queues a zero-vest operation when a row is removed', async () => {
    const { wrapper, addToQueue, dialog } = mountCard()
    await flushPromises()

    await wrapper.findAll('.wallet-delegations__actions button')[1].trigger('click')

    expect(dialog).toHaveBeenCalledOnce()
    expect(addToQueue).toHaveBeenCalledWith([
      'alice',
      'active',
      ['delegate_vesting_shares', {
        delegator: 'alice',
        delegatee: 'bob',
        vesting_shares: '0.000000 VESTS'
      }]
    ])
  })

  it('offers a new delegation when the account has no outgoing rows', async () => {
    listOutgoingDelegations.mockResolvedValue([])
    const { wrapper } = mountCard()
    await flushPromises()

    expect(wrapper.text()).toContain('No outgoing delegations.')
    const delegateButton = wrapper.findAll('.wallet-delegations__head-actions button').at(-1)
    await delegateButton.trigger('click')

    const [payload] = wrapper.emitted('open-delegation')[0]
    expect(payload).toMatchObject({ delegatee: '', hp: 0, delegations: [] })
  })

  it('does not render management actions for a visitor', async () => {
    const { wrapper } = mountCard({ loggedIn: false })
    await flushPromises()

    expect(wrapper.find('.wallet-delegations__actions').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Delegate HP')
  })
})
