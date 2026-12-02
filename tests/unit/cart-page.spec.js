import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { Quasar, QBtn } from 'quasar'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('../../src/services/chainData', () => ({
  fetchAccountPosts: vi.fn(),
  fetchPostContent: vi.fn(),
  fetchRankedPosts: vi.fn()
}))

import CartPage from '../../src/pages/cart.vue'
import { fetchPostContent } from '../../src/services/chainData'
import { CART_STORAGE_KEY, useCartStore } from '../../src/stores/cart'

function makeRouter () {
  const page = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/blogs', component: page },
      { path: '/cart', name: 'cart', component: page },
      { path: '/checkout', component: page },
      { path: '/orders', component: page },
      { path: '/@:account', component: page }
    ]
  })
}

async function mountCart () {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = makeRouter()
  await router.push('/cart')
  await router.isReady()

  const wrapper = mount(CartPage, {
    global: {
      plugins: [[Quasar, {}], pinia, router],
      components: {
        QBanner: { template: '<div><slot /><slot name="action" /></div>' },
        QCard: { template: '<div><slot /></div>' },
        QCardSection: { template: '<div><slot /></div>' },
        QIcon: { template: '<i />' },
        QPage: { template: '<main><slot /></main>' },
        QSkeleton: { template: '<div />' },
        QBtn
      }
    }
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

function subscriptionPost () {
  return {
    author: 'alice',
    permlink: 'consulting',
    title: 'Consulting call',
    body: 'A monthly call.',
    created: '2026-11-17T10:00:00',
    json_metadata: JSON.stringify({
      content_type: 'product',
      version: 0.1,
      currency: 'HIVE:HBD',
      price: 50,
      subscription: 1,
      subscription_recurrence: 730,
      status: 1
    })
  }
}

describe('CartPage stale items', () => {
  it('lets the buyer remove a line whose post no longer exists', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [{ author: 'alice', permlink: 'deleted-product', quantity: 1 }]
    }))
    fetchPostContent.mockRejectedValue(new Error('not found'))

    const wrapper = await mountCart()

    expect(wrapper.text()).toContain('None of the products in your cart could be loaded from Hive.')
    expect(wrapper.text()).toContain('deleted-product')
    expect(wrapper.text()).toContain('Clear cart')

    await wrapper.get('[aria-label="Remove deleted-product from cart"]').trigger('click')
    await flushPromises()

    expect(useCartStore().items).toEqual([])
    expect(wrapper.text()).toContain('Your cart is empty')
    expect(localStorage.getItem(CART_STORAGE_KEY)).toBeNull()
  })

  it('disables checkout while no product can be loaded', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [{ author: 'alice', permlink: 'deleted-product', quantity: 1 }]
    }))
    fetchPostContent.mockRejectedValue(new Error('not found'))

    const wrapper = await mountCart()

    const checkout = wrapper.findAll('button').find(button => button.text() === 'Checkout')
    expect(checkout.attributes('aria-disabled')).toBe('true')
  })

  it('removes every unavailable line in one action and shows the recovery state', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [
        { author: 'alice', permlink: 'deleted-product', quantity: 1 },
        { author: 'alice', permlink: 'also-gone', quantity: 1 }
      ]
    }))
    fetchPostContent.mockRejectedValue(new Error('not found'))

    const wrapper = await mountCart()

    expect(wrapper.text()).toContain('Remove the unavailable items or retry')
    const remove = wrapper.findAll('button').find(button => button.text() === 'Remove unavailable items')
    expect(remove).toBeTruthy()

    await remove.trigger('click')
    await flushPromises()

    expect(useCartStore().items).toEqual([])
    expect(wrapper.text()).toContain('Your cart is empty')
    expect(wrapper.text()).toContain('your orders')
    expect(localStorage.getItem(CART_STORAGE_KEY)).toBeNull()
  })

  it('repairs a stacked subscription quantity back to one', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [{ author: 'alice', permlink: 'consulting', quantity: 4 }]
    }))
    fetchPostContent.mockResolvedValue(subscriptionPost())

    const wrapper = await mountCart()

    expect(useCartStore().items).toEqual([
      { author: 'alice', permlink: 'consulting', quantity: 1 }
    ])
    expect(wrapper.text()).toContain('Quantity 1')
  })
})
