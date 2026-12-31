import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, reactive } from 'vue'

vi.mock('src/utils/pageMeta', () => ({ setPageMeta: vi.fn() }))

import BrowsePage from '../../src/pages/browse.vue'

const SlotStub = defineComponent({
  inheritAttrs: false,
  setup (_, { slots }) {
    return () => h('div', slots.default ? slots.default() : [])
  }
})

const BrowseContainerStub = defineComponent({
  name: 'BrowseContainerStub',
  props: ['callMethod', 'sortMethod', 'showAccount', 'showTag', 'showToolbar', 'moderationSurface'],
  setup () {
    return () => h('div', { 'data-testid': 'browse-container' })
  }
})

const QUASAR_STUBS = Object.fromEntries([
  'q-page', 'q-avatar', 'q-img', 'q-badge', 'q-btn', 'q-card', 'q-card-section',
  'q-tabs', 'q-tab', 'q-tab-panels', 'q-tab-panel', 'q-spinner-dots',
  'q-icon', 'q-list', 'q-item', 'q-item-section', 'q-item-label', 'q-skeleton', 'router-link'
].map(name => [name, SlotStub]))

function mountCommunity ({ getAccount, getCommunityInfo }) {
  const store = reactive({
    globalProps: {},
    accounts: {},
    communityInfo: {},
    user: { username: '' },
    getAccount,
    getCommunityInfo,
    getGlobalProps: vi.fn()
  })
  return mount(BrowsePage, {
    global: {
      stubs: {
        ...QUASAR_STUBS,
        browseContainer: BrowseContainerStub,
        LocalFollowButton: true,
        CommunityInsights: true
      },
      mocks: {
        $hiveStore: store,
        $route: {
          path: '/c/hive-123456/trending',
          name: 'community',
          params: { username: 'hive-123456', sortMethod: 'trending' },
          query: {}
        },
        $q: { notify: vi.fn() }
      }
    }
  })
}

describe('community browse loading state', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('renders the community skeleton immediately and starts account and community reads in parallel', async () => {
    const getAccount = vi.fn(() => new Promise(() => {}))
    const getCommunityInfo = vi.fn(() => new Promise(() => {}))
    const wrapper = mountCommunity({ getAccount, getCommunityInfo })

    expect(wrapper.find('.browse-community-skeleton__hero').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Loading posts"]').exists()).toBe(true)
    expect(getAccount).toHaveBeenCalledWith('hive-123456')
    expect(getCommunityInfo).toHaveBeenCalledWith('hive-123456')

    await flushPromises()
    await wrapper.vm.$nextTick()
    await vi.waitFor(() => {
      expect(wrapper.find('.community-page--loading').exists()).toBe(false)
    })
    expect(wrapper.find('[aria-label="Loading community"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="browse-container"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('keeps the feed mounted when community info fails', async () => {
    const getAccount = vi.fn(() => new Promise(() => {}))
    const getCommunityInfo = vi.fn(async () => null)
    const wrapper = mountCommunity({ getAccount, getCommunityInfo })
    await vi.waitFor(() => {
      expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    })
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[role="alert"]').text()).toContain('@hive-123456 could not be loaded')
    expect(wrapper.find('[data-testid="browse-container"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
