import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'

vi.mock('pages/market.vue', () => ({
  default: { name: 'MarketTarget', template: '<div data-test="market-target">Market target</div>' }
}))
vi.mock('pages/wallet.vue', () => ({
  default: { name: 'WalletTarget', template: '<div data-test="wallet-target">Wallet target</div>' }
}))

import MarketGate from 'pages/marketGate.vue'
import WalletGate from 'pages/walletGate.vue'
import RouteLoadingPreview from 'components/ui/RouteLoadingPreview.vue'

const passthrough = {
  template: '<div><slot /><slot name="body" /></div>'
}

function gateStubs () {
  return {
    'q-page': passthrough,
    'q-btn': { props: ['label'], template: '<button type="button">{{ label }}</button>' },
    'q-spinner': true,
    'q-skeleton': true,
    'q-icon': true
  }
}

describe('route gate previews', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the final market header immediately and loads the target without a timer wait', async () => {
    const wrapper = mount(MarketGate, {
      global: {
        plugins: [[Quasar, {}]],
        mocks: { $route: { params: {}, query: {} } },
        stubs: gateStubs()
      }
    })

    expect(wrapper.find('.market-head__title').text()).toBe('Buy or sell HIVE')
    expect(wrapper.text()).toContain('Loading the Hive exchange')
    await flushPromises()
    expect(wrapper.find('[data-test="market-target"]').exists()).toBe(true)
    expect(wrapper.find('.market-head__title').exists()).toBe(false)
    wrapper.unmount()
  })

  it('uses the wallet loading skeleton while the wallet page chunk loads', async () => {
    const wrapper = mount(WalletGate, {
      global: {
        plugins: [[Quasar, {}]],
        mocks: { $route: { params: { username: 'alice' }, query: {} } },
        stubs: gateStubs()
      }
    })

    expect(wrapper.find('h1').text()).toContain('@alice')
    expect(wrapper.find('.wallet-loading').exists()).toBe(true)
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
    await flushPromises()
    expect(wrapper.find('[data-test="wallet-target"]').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('RouteLoadingPreview', () => {
  it('announces loading, reveals slow copy, and offers retry on failure', async () => {
    vi.useFakeTimers()
    const wrapper = mount(RouteLoadingPreview, {
      props: { label: 'Loading thing' },
      global: {
        plugins: [[Quasar, {}]],
        stubs: gateStubs()
      }
    })

    expect(wrapper.find('[role="status"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Loading thing')
    expect(wrapper.text()).not.toContain('Still loading')
    vi.advanceTimersByTime(3000)
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Still loading')

    await wrapper.setProps({ failed: true, errorLabel: 'Could not load', retryLabel: 'Retry' })
    expect(wrapper.find('[role="alert"]').text()).toContain('Could not load')
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    wrapper.unmount()
  })
})
