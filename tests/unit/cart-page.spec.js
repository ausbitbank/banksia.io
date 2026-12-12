import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { Quasar, QBtn } from 'quasar'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('../../src/services/chain/chainData', () => ({
  fetchAccountPosts: vi.fn(),
  fetchPostContent: vi.fn(),
  fetchRankedPosts: vi.fn()
}))

import CartPage from '../../src/pages/cart.vue'
import { fetchPostContent } from '../../src/services/chain/chainData'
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

async function mountCart (path = '/cart') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = makeRouter()
  await router.push(path)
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

function shopPost ({
  author = 'alice',
  permlink = 'hosting',
  title = 'Hosting',
  price = 25,
  currency = 'HIVE:HBD',
  status = 1,
  subscription = 0,
  recurrence = 0,
  tags = null,
  extra = {}
} = {}) {
  const metadata = {
    content_type: 'product',
    version: 0.1,
    currency,
    price,
    status,
    subscription,
    subscription_recurrence: recurrence,
    ...extra
  }
  if (tags) metadata.tags = tags
  return {
    author,
    permlink,
    title,
    body: 'A product.',
    created: '2026-11-17T10:00:00',
    json_metadata: JSON.stringify(metadata)
  }
}

function mockPosts (posts) {
  fetchPostContent.mockImplementation((author, permlink) => {
    const post = posts[author + '/' + permlink]
    return post ? Promise.resolve(post) : Promise.reject(new Error('not found'))
  })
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

describe('CartPage route handoff', () => {
  it('merges new and existing lines with the larger quantity and clears the query', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [{ author: 'alice', permlink: 'hosting', quantity: 2 }]
    }))
    mockPosts({
      'alice/hosting': shopPost({ permlink: 'hosting', price: 25 }),
      'bob/art': shopPost({ author: 'bob', permlink: 'art', price: 3, currency: 'HIVE:HIVE' })
    })

    const wrapper = await mountCart('/cart?items=alice%2Fhosting:5,bob%2Fart:2')

    expect(useCartStore().items).toEqual([
      { author: 'alice', permlink: 'hosting', quantity: 5 },
      { author: 'bob', permlink: 'art', quantity: 2 }
    ])
    expect(wrapper.vm.$route.query.items).toBeUndefined()
    expect(wrapper.text()).toContain('25.000 HBD')
    expect(wrapper.text()).toContain('6.000 HIVE')
  })

  it('replaying the same handoff is idempotent', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [{ author: 'alice', permlink: 'hosting', quantity: 5 }]
    }))
    mockPosts({
      'alice/hosting': shopPost({ permlink: 'hosting', price: 25 }),
      'bob/art': shopPost({ author: 'bob', permlink: 'art', price: 3, currency: 'HIVE:HIVE' })
    })

    const wrapper = await mountCart('/cart?items=alice%2Fhosting:5,bob%2Fart:2')
    await wrapper.vm.$router.push('/cart?items=alice%2Fhosting:5,bob%2Fart:2')
    wrapper.vm.mergeRouteItems()
    await flushPromises()

    expect(useCartStore().items).toEqual([
      { author: 'alice', permlink: 'hosting', quantity: 5 },
      { author: 'bob', permlink: 'art', quantity: 2 }
    ])
    expect(wrapper.vm.$route.query.items).toBeUndefined()
  })
})

describe('CartPage totals', () => {
  it('only totals purchasable non-membership lines and explains the exclusions', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [
        { author: 'alice', permlink: 'hosting', quantity: 1 },
        { author: 'carol', permlink: 'old', quantity: 1 },
        { author: 'dave', permlink: 'member', quantity: 1 }
      ]
    }))
    mockPosts({
      'alice/hosting': shopPost({ permlink: 'hosting', price: 25 }),
      'carol/old': shopPost({ author: 'carol', permlink: 'old', price: 10, status: 2 }),
      'dave/member': shopPost({
        author: 'dave',
        permlink: 'member',
        price: 7,
        subscription: 1,
        recurrence: 730,
        tags: ['membership']
      })
    })

    const wrapper = await mountCart()

    const totals = wrapper.get('.cart-totals').text()
    expect(totals).toContain('25.000 HBD')
    expect(totals).not.toContain('10.000 HBD')
    expect(totals).not.toContain('7.000 HBD')
    expect(wrapper.text()).toContain('2 lines are not included in the totals')
    // The excluded lines still show their own status and line total.
    expect(wrapper.text()).toContain('Inactive')
    expect(wrapper.text()).toContain('10.000 HBD')
  })

  it('formats a subscription renewal with a readable recurrence', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      items: [{ author: 'alice', permlink: 'consulting', quantity: 1 }]
    }))
    fetchPostContent.mockResolvedValue(subscriptionPost())

    const wrapper = await mountCart()

    expect(wrapper.text()).toContain('Renews every 30.4 days')
  })
})
