import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, onMounted } from 'vue'

const mocks = vi.hoisted(() => ({
  fetchAccountSubscriptions: vi.fn(),
  loadMergedPosts: vi.fn(async ({ state }) => ({
    posts: [],
    state,
    exhausted: true,
    failed: []
  })),
  localStore: {
    sources: [],
    count: 0,
    load: vi.fn(),
    toggleTag: vi.fn(),
    hasTag: vi.fn()
  },
  mergedFeedMounts: 0
}))

vi.mock('src/utils/pageMeta', () => ({ setPageMeta: vi.fn() }))
vi.mock('src/stores/localSubscriptions', () => ({
  useLocalSubscriptionsStore: () => mocks.localStore
}))
vi.mock('src/services/chain/chainData', () => ({
  fetchAccountSubscriptions: mocks.fetchAccountSubscriptions
}))
vi.mock('src/services/mergedFeed', async importOriginal => {
  const actual = await importOriginal()
  return { ...actual, loadMergedPosts: mocks.loadMergedPosts }
})

import FrontPage from '../../src/pages/front.vue'

const SlotStub = defineComponent({
  inheritAttrs: false,
  setup (_, { slots }) {
    return () => h('div', slots.default ? slots.default() : [])
  }
})

const ButtonStub = defineComponent({
  inheritAttrs: false,
  props: { label: { type: String, default: '' } },
  setup (props, { attrs, slots }) {
    return () => h(
      'button',
      { type: 'button', onClick: attrs.onClick },
      slots.default ? slots.default() : props.label
    )
  }
})

const QUASAR_STUBS = {
  'q-page': SlotStub,
  'q-icon': SlotStub,
  'q-btn': ButtonStub,
  'q-btn-toggle': SlotStub,
  'q-toggle': SlotStub,
  'q-card': SlotStub,
  'q-card-section': SlotStub,
  'q-skeleton': SlotStub,
  'q-spinner-dots': SlotStub
}

const MergedFeedStub = defineComponent({
  name: 'MergedFeedStub',
  props: {
    sources: { type: Array, default: () => [] },
    sort: { type: String, default: 'created' },
    emptyMessage: { type: String, default: '' }
  },
  setup (props) {
    onMounted(() => {
      mocks.mergedFeedMounts += 1
    })
    return () => h('div', { 'data-testid': 'merged-feed' }, props.sources
      .map(source => `${source.type}:${source.value}`)
      .join(','))
  }
})

function deferred () {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function mountFront ({ tab = 'mine', username = '', stubMergedFeed = true } = {}) {
  return mount(FrontPage, {
    global: {
      stubs: {
        ...QUASAR_STUBS,
        browseContainer: true,
        FeedViews: true,
        FollowManager: true,
        ...(stubMergedFeed ? { mergedFeed: MergedFeedStub } : {})
      },
      mocks: {
        $hiveStore: { user: { username } },
        $route: { query: { tab } },
        $router: { replace: vi.fn(() => Promise.resolve()) },
        $q: { notify: vi.fn() }
      }
    }
  })
}

describe('front page loading states', () => {
  beforeEach(() => {
    localStorage.clear()
    mocks.fetchAccountSubscriptions.mockReset()
    mocks.loadMergedPosts.mockReset()
    mocks.loadMergedPosts.mockImplementation(async ({ state }) => ({
      posts: [],
      state,
      exhausted: true,
      failed: []
    }))
    mocks.localStore.sources = []
    mocks.localStore.count = 0
    mocks.localStore.load.mockReset()
    mocks.localStore.toggleTag.mockReset()
    mocks.localStore.hasTag.mockReset()
    mocks.mergedFeedMounts = 0
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('renders the merged feed skeleton while the async chunk loads', async () => {
    mocks.localStore.sources = [{ type: 'tag', value: 'hive' }]
    mocks.localStore.count = 1
    const wrapper = mountFront({ tab: 'mine', stubMergedFeed: false })
    expect(wrapper.find('[aria-label="Loading feed"]').exists()).toBe(true)

    await vi.waitFor(() => expect(wrapper.find('.merged-feed').exists()).toBe(true))
    expect(wrapper.find('[aria-label="Loading feed"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('suppresses the empty state while on-chain follows load, then renders hydrated sources', async () => {
    const request = deferred()
    mocks.fetchAccountSubscriptions.mockReturnValue(request.promise)
    const wrapper = mountFront({ username: 'alice' })
    await wrapper.vm.$nextTick()

    expect(mocks.fetchAccountSubscriptions).toHaveBeenCalledWith('alice')
    expect(wrapper.find('[aria-label="Loading follows from Hive"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Build your front page')
    expect(wrapper.text()).not.toContain('Follow people')
    expect(wrapper.find('[data-testid="merged-feed"]').exists()).toBe(false)

    request.resolve([{ name: 'hive-123456' }])
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[aria-label="Loading follows from Hive"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Build your front page')
    expect(wrapper.find('[data-testid="merged-feed"]').text()).toBe('community:hive-123456')
    wrapper.unmount()
  })

  it('keeps the merged feed mounted while chain sources hydrate', async () => {
    mocks.localStore.sources = [{ type: 'tag', value: 'hive' }]
    mocks.localStore.count = 1
    const request = deferred()
    mocks.fetchAccountSubscriptions.mockReturnValue(request.promise)
    const wrapper = mountFront({ username: 'alice' })
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="merged-feed"]').text()).toBe('tag:hive')
    expect(mocks.mergedFeedMounts).toBe(1)

    request.resolve([{ name: 'hive-123456' }])
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="merged-feed"]').text()).toBe('tag:hive,community:hive-123456')
    expect(mocks.mergedFeedMounts).toBe(1)
    wrapper.unmount()
  })

  it('ends the loading state and shows the empty state when on-chain follows fail', async () => {
    mocks.fetchAccountSubscriptions.mockRejectedValue(new Error('node unavailable'))
    const wrapper = mountFront({ username: 'alice' })
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[aria-label="Loading follows from Hive"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Build your front page')
    wrapper.unmount()
  })
})
