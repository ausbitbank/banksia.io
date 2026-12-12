import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { Quasar, QBtn } from 'quasar'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('../../src/services/chain/chainData', () => ({
  fetchAccountPosts: vi.fn(),
  fetchAccounts: vi.fn(),
  fetchPostContent: vi.fn(),
  fetchRankedPosts: vi.fn()
}))

import CheckoutPage from '../../src/pages/checkout.vue'
import { parseEntitlementMemo } from '../../src/services/entitlements.js'
import { fetchAccounts, fetchPostContent } from '../../src/services/chain/chainData'
import { CART_STORAGE_KEY, useCartStore } from '../../src/stores/cart'

function makeRouter () {
  const page = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/blogs', component: page },
      { path: '/cart', component: page },
      { path: '/checkout', component: page },
      { path: '/orders', component: page },
      { path: '/@:account', component: page }
    ]
  })
}

async function mountCheckout (path = '/checkout') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  const addToQueue = vi.fn()
  const notify = vi.fn()

  const wrapper = mount(CheckoutPage, {
    global: {
      plugins: [[Quasar, {}], pinia, router],
      mocks: {
        $hiveStore: { user: { username: 'buyer' }, addToQueue },
        $q: { notify }
      },
      components: {
        QBanner: { template: '<div><slot /><slot name="action" /></div>' },
        QCard: { template: '<div><slot /></div>' },
        QCardSection: { template: '<div><slot /></div>' },
        QIcon: { template: '<i />' },
        QPage: { template: '<main><slot /></main>' },
        QSelect: {
          name: 'QSelect',
          props: ['modelValue', 'options'],
          template: '<select><option v-for="option in (options || [])" :key="option" :value="option">{{ option }}</option></select>'
        },
        QSkeleton: { template: '<div />' },
        QBtn
      }
    }
  })
  await flushPromises()
  return { wrapper, router, addToQueue, notify }
}

function shopPost ({
  author = 'alice',
  permlink = 'plan',
  title = 'Plan',
  price = 5,
  currency = 'HIVE:HBD',
  status = 1,
  subscription = 0,
  recurrence = 0,
  extra = {}
} = {}) {
  return {
    author,
    permlink,
    title,
    body: 'A product.',
    created: '2026-01-01T00:00:00',
    json_metadata: JSON.stringify({
      content_type: 'product',
      version: 0.1,
      currency,
      price,
      status,
      subscription,
      subscription_recurrence: recurrence,
      ...extra
    })
  }
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  fetchAccounts.mockResolvedValue([])
})

describe('CheckoutPage execution schedule', () => {
  it('sizes execution options from the recurrence instead of defaulting to 12', async () => {
    fetchPostContent.mockResolvedValue(shopPost({
      permlink: 'yearly',
      subscription: 1,
      recurrence: 8760
    }))

    const { wrapper } = await mountCheckout('/checkout?items=alice%2Fyearly:1')

    const line = wrapper.vm.lines[0]
    expect(line.recurrenceHours).toBe(8760)
    expect(line.executions).toBe(2)
    expect(wrapper.vm.executionOptionsFor(line)).toEqual([2])

    wrapper.vm.setExecutions(line, 12)
    await flushPromises()

    expect(wrapper.vm.lines[0].executions).toBe(2)
    expect(wrapper.vm.lines[0].operation[1].executions).toBe(2)
  })

  it('keeps the full valid range for a recurring plan inside the lifetime cap', async () => {
    fetchPostContent.mockResolvedValue(shopPost({
      permlink: 'monthly',
      subscription: 1,
      recurrence: 730
    }))

    const { wrapper } = await mountCheckout('/checkout?items=alice%2Fmonthly:1')

    const line = wrapper.vm.lines[0]
    expect(line.executions).toBe(12)
    expect(wrapper.vm.executionOptionsFor(line)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })
})

describe('CheckoutPage seller context', () => {
  it('shows account age and reputation next to Sold by when available', async () => {
    fetchPostContent.mockResolvedValue(shopPost({ permlink: 'plain', price: 25 }))
    fetchAccounts.mockResolvedValue([{
      name: 'alice',
      created: '2020-01-01T00:00:00',
      reputation: 1000000000000
    }])

    const { wrapper } = await mountCheckout('/checkout?items=alice%2Fplain:1')

    expect(fetchAccounts).toHaveBeenCalledWith(['alice'])
    expect(wrapper.vm.lines[0].seller).toMatchObject({ reputationLabel: '52.0' })
    expect(wrapper.text()).toContain('on Hive')
    expect(wrapper.text()).toContain('reputation 52.0')
  })
})

describe('CheckoutPage memos', () => {
  it('uses the same memo on the line and in the exact operation, namespacing entitlements', async () => {
    fetchPostContent.mockImplementation((author, permlink) => {
      if (permlink === 'analytics') {
        return Promise.resolve(shopPost({
          permlink: 'analytics',
          price: 5,
          extra: {
            banksia_entitlement: { v: 1, kind: 'analytics', one_time: true, period_hours: 730 }
          }
        }))
      }
      return Promise.resolve(shopPost({ permlink: 'plain', price: 25 }))
    })

    const { wrapper } = await mountCheckout('/checkout?items=alice%2Fanalytics:1,alice%2Fplain:2')

    expect(wrapper.vm.lines).toHaveLength(2)
    for (const line of wrapper.vm.lines) {
      expect(line.memo).toBe(line.operation[1].memo)
    }

    const analytics = wrapper.vm.lines.find(line => line.key === 'alice/analytics')
    expect(parseEntitlementMemo(analytics.memo)).toMatchObject({
      product: 'alice/analytics',
      kind: 'analytics',
      subject: 'buyer'
    })

    const plain = wrapper.vm.lines.find(line => line.key === 'alice/plain')
    expect(plain.memo).toBe('{"product":"alice/plain","quantity":2}')
  })
})

describe('CheckoutPage queueing', () => {
  it('queues once, clears the cart and query, and keeps the success state visible', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [{ author: 'alice', permlink: 'yearly', quantity: 1 }]
    }))
    fetchPostContent.mockResolvedValue(shopPost({
      permlink: 'yearly',
      subscription: 1,
      recurrence: 8760
    }))

    const { wrapper, router, addToQueue } = await mountCheckout('/checkout?items=alice%2Fyearly:1')
    expect(wrapper.vm.lines).toHaveLength(1)

    wrapper.vm.queuePayments()
    await flushPromises()

    expect(addToQueue).toHaveBeenCalledTimes(1)
    expect(addToQueue).toHaveBeenCalledWith(['buyer', 'active', expect.any(Array)])
    expect(useCartStore().items).toEqual([])
    expect(localStorage.getItem(CART_STORAGE_KEY)).toBeNull()
    expect(router.currentRoute.value.query.items).toBeUndefined()
    expect(wrapper.vm.queued).toBe(1)
    expect(wrapper.vm.lines).toHaveLength(1)
    expect(wrapper.text()).toMatch(/1 payment\s+queued, not sent/)

    // The in-memory guard still blocks a second queue in the same visit.
    wrapper.vm.queuePayments()
    await flushPromises()
    expect(addToQueue).toHaveBeenCalledTimes(1)

    // A reload now finds no cart lines and no query, so nothing can be queued.
    await wrapper.vm.load()
    await flushPromises()
    expect(wrapper.vm.items).toEqual([])
    expect(wrapper.vm.canQueue).toBe(false)
  })
})
