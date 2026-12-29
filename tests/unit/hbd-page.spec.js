import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { Quasar } from 'quasar'

const mocks = vi.hoisted(() => ({
  fetchAccount: vi.fn(),
  fetchFeedHistory: vi.fn(),
  fetchMedianHistoryPrice: vi.fn(),
  fetchTicker: vi.fn(),
  getHivePricesSnapshot: vi.fn()
}))

vi.mock('../../src/services/chain/chainData', () => ({
  fetchAccount: mocks.fetchAccount,
  fetchFeedHistory: mocks.fetchFeedHistory,
  fetchMedianHistoryPrice: mocks.fetchMedianHistoryPrice,
  fetchTicker: mocks.fetchTicker
}))

vi.mock('../../src/services/prices', () => ({
  getHivePricesSnapshot: mocks.getHivePricesSnapshot
}))

import HbdPage from '../../src/pages/hbd.vue'

const GLOBAL_PROPS = {
  current_supply: '100000000.000 HIVE',
  current_hbd_supply: '2000000.000 HBD',
  hbd_interest_rate: 1500,
  hbd_print_rate: 10000
}

const MEDIAN = { base: '0.400 HBD', quote: '1.000 HIVE' }

const FEED = {
  market_median_history: MEDIAN,
  current_median_history: MEDIAN
}

const SlotStub = defineComponent({
  name: 'SlotStub',
  inheritAttrs: false,
  setup (_, { attrs, slots }) {
    return () => h('div', attrs, slots.default ? slots.default() : [])
  }
})

const EmptyStateStub = defineComponent({
  name: 'EmptyState',
  props: {
    title: { type: String, default: '' },
    message: { type: String, default: '' }
  },
  template: '<div class="empty-state">{{ title }} {{ message }}</div>'
})

const SkeletonStub = defineComponent({
  name: 'Skeleton',
  props: {
    label: { type: String, default: 'Loading content' }
  },
  template: '<div role="status" :aria-label="label" />'
})

const STUBS = {
  'q-page': SlotStub,
  'q-card': SlotStub,
  'q-card-section': SlotStub,
  'q-btn': SlotStub,
  'q-badge': SlotStub,
  'q-icon': SlotStub,
  'router-link': SlotStub,
  PageHeader: SlotStub,
  StatCard: true,
  EmptyState: EmptyStateStub,
  Skeleton: SkeletonStub
}

function mountHbd () {
  const store = {
    user: { username: '' },
    globalProps: GLOBAL_PROPS,
    getGlobalProps: vi.fn(() => Promise.resolve(GLOBAL_PROPS))
  }
  return mount(HbdPage, {
    global: {
      plugins: [[Quasar, {}]],
      mocks: { $hiveStore: store },
      stubs: STUBS
    }
  })
}

describe('HBD page loading state', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps the skeleton while loading even when cached global props make propsReady true', async () => {
    mocks.fetchAccount.mockReturnValue(new Promise(() => {}))
    mocks.fetchFeedHistory.mockReturnValue(new Promise(() => {}))
    mocks.fetchMedianHistoryPrice.mockReturnValue(new Promise(() => {}))
    mocks.fetchTicker.mockReturnValue(new Promise(() => {}))
    mocks.getHivePricesSnapshot.mockReturnValue(new Promise(() => {}))

    const wrapper = mountHbd()
    await flushPromises()

    expect(wrapper.vm.propsReady).toBe(true)
    expect(wrapper.vm.loading).toBe(true)
    expect(wrapper.find('[aria-label="Loading HBD data"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Status unavailable')
    expect(wrapper.text()).not.toContain('did not load')

    wrapper.unmount()
  })

  it('renders the resolved HBD state instead of failure copy after loading', async () => {
    mocks.fetchAccount.mockResolvedValue({ name: 'hive.fund', hbd_balance: '0.000 HBD' })
    mocks.fetchFeedHistory.mockResolvedValue(FEED)
    mocks.fetchMedianHistoryPrice.mockResolvedValue(MEDIAN)
    mocks.fetchTicker.mockResolvedValue({ latest: '0.4' })
    mocks.getHivePricesSnapshot.mockResolvedValue({
      source: 'coingecko',
      value: { hive: { usd: 0.4 }, hive_dollar: { usd: 1 } }
    })

    const wrapper = mountHbd()
    await flushPromises()

    expect(wrapper.vm.loading).toBe(false)
    expect(wrapper.find('[aria-label="Loading HBD data"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Haircut rule is inactive')
    expect(wrapper.text()).not.toContain('Status unavailable')
    expect(wrapper.text()).not.toContain('did not load')

    wrapper.unmount()
  })
})
