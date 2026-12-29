import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { Quasar } from 'quasar'

const mocks = vi.hoisted(() => ({
  fetchAccountSubscriptions: vi.fn(),
  fetchCommunityInfoBatch: vi.fn()
}))

vi.mock('../../src/services/chain/chainData', async importOriginal => ({
  ...(await importOriginal()),
  fetchAccountSubscriptions: mocks.fetchAccountSubscriptions,
  fetchCommunityInfoBatch: mocks.fetchCommunityInfoBatch
}))

import CommunitiesPage from '../../src/pages/communities.vue'

const SlotStub = defineComponent({
  name: 'SlotStub',
  inheritAttrs: false,
  setup (_, { attrs, slots }) {
    return () => h('div', attrs, slots.default ? slots.default() : [])
  }
})

const ProfileSkinStub = defineComponent({
  name: 'ProfileSkin',
  inheritAttrs: false,
  setup (_, { slots }) {
    return () => h('div', { class: 'profile-skin-stub' }, slots.default ? slots.default() : [])
  }
})

const AccountHeaderStub = defineComponent({
  name: 'AccountHeader',
  props: {
    account: { type: Object, required: true }
  },
  template: '<header class="account-header">{{ account.name }}</header>'
})

const VisitedCardStub = defineComponent({
  name: 'VisitedCommunityCard',
  props: {
    card: { type: Object, required: true }
  },
  template: '<article class="visited-card">{{ card.title }}</article>'
})

const STUBS = {
  'q-page': SlotStub,
  'q-card': SlotStub,
  'q-card-section': SlotStub,
  'q-btn': SlotStub,
  'q-icon': SlotStub,
  'q-input': SlotStub,
  'q-skeleton': SlotStub,
  ProfileSkin: ProfileSkinStub,
  AccountHeader: AccountHeaderStub,
  VisitedCommunityCard: VisitedCardStub,
  CommunityFeed: true,
  HomeRecentPosts: true
}

function mountCommunities ({ account = null } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = {
    user: { username: 'alice', communities: [] },
    accounts: account ? { alice: account } : {},
    globalProps: { empty: true },
    getGlobalProps: vi.fn(() => Promise.resolve()),
    getAccount: vi.fn(() => Promise.resolve(account))
  }
  return mount(CommunitiesPage, {
    global: {
      plugins: [pinia, [Quasar, {}]],
      mocks: {
        $hiveStore: store,
        $route: { params: { account: 'alice' } },
        $router: { replace: vi.fn() }
      },
      stubs: STUBS
    }
  })
}

describe('account communities page loading state', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('starts loading and renders account, directory and feed skeletons', async () => {
    mocks.fetchAccountSubscriptions.mockReturnValue(new Promise(() => {}))
    mocks.fetchCommunityInfoBatch.mockResolvedValue({})

    const wrapper = mountCommunities()
    await flushPromises()

    expect(wrapper.vm.loading).toBe(true)
    expect(wrapper.find('[aria-label="Loading account header"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Loading communities"]').exists()).toBe(true)
    expect(wrapper.findAll('.communities-card-skeleton')).toHaveLength(4)
    expect(wrapper.findAll('.communities-feed-skeleton__card')).toHaveLength(6)
    expect(wrapper.text()).not.toContain('No community subscriptions')
    expect(wrapper.text()).not.toContain('Communities unavailable')

    wrapper.unmount()
  })

  it('renders the account header and empty state after an empty subscription list loads', async () => {
    mocks.fetchAccountSubscriptions.mockResolvedValue([])
    mocks.fetchCommunityInfoBatch.mockResolvedValue({})

    const wrapper = mountCommunities({ account: { name: 'alice' } })
    await flushPromises()

    expect(wrapper.vm.loading).toBe(false)
    expect(wrapper.find('[aria-label="Loading account header"]').exists()).toBe(false)
    expect(wrapper.find('.account-header').text()).toContain('alice')
    expect(wrapper.find('[aria-label="Loading communities"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('No community subscriptions')

    wrapper.unmount()
  })

  it('preserves the error state when subscriptions fail to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.fetchAccountSubscriptions.mockRejectedValue(new Error('bridge unavailable'))
    mocks.fetchCommunityInfoBatch.mockResolvedValue({})

    const wrapper = mountCommunities({ account: { name: 'alice' } })
    await flushPromises()

    expect(wrapper.vm.loading).toBe(false)
    expect(wrapper.text()).toContain('Communities unavailable')
    expect(wrapper.text()).toContain('Could not load the communities for @alice.')
    expect(wrapper.find('[aria-label="Loading communities"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('No community subscriptions')

    wrapper.unmount()
  })

  it('renders community cards and stops showing the loading skeleton after data loads', async () => {
    mocks.fetchAccountSubscriptions.mockResolvedValue([
      { name: 'hive-1234', title: 'Hive Builders', role: 'member', guestTitle: '' }
    ])
    mocks.fetchCommunityInfoBatch.mockResolvedValue({
      'hive-1234': {
        title: 'Hive Builders',
        about: 'People building on Hive',
        subscribers: 42,
        num_authors: 8,
        sum_pending: 0,
        num_pending: 0
      }
    })

    const wrapper = mountCommunities({ account: { name: 'alice' } })
    await flushPromises()

    expect(wrapper.find('[aria-label="Loading communities"]').exists()).toBe(false)
    expect(wrapper.find('.visited-card').text()).toContain('Hive Builders')
    expect(wrapper.text()).toContain('1 community')
    expect(wrapper.text()).not.toContain('No community subscriptions')

    wrapper.unmount()
  })
})
