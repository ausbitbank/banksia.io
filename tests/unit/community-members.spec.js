import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, reactive } from 'vue'
import CommunityHeader from '../../src/components/CommunityHeader.vue'

const { bridgeRequest } = vi.hoisted(() => ({ bridgeRequest: vi.fn() }))

vi.mock('../../src/services/api', async importOriginal => ({
  ...(await importOriginal()),
  bridgeRequest
}))

const COMMUNITY = 'hive-13323'

const SlotStub = defineComponent({
  name: 'SlotStub',
  inheritAttrs: false,
  setup (_, { slots }) {
    return () => h('div', slots.default ? slots.default() : [])
  }
})

const ButtonStub = defineComponent({
  name: 'QBtn',
  inheritAttrs: false,
  setup (_, { attrs, slots }) {
    return () => h(
      'button',
      { type: 'button', onClick: attrs.onClick },
      slots.default ? slots.default() : attrs.label
    )
  }
})

const QUASAR_STUBS = Object.fromEntries([
  'q-avatar', 'q-img', 'q-badge', 'q-btn', 'q-card', 'q-card-section',
  'q-tabs', 'q-tab', 'q-tab-panels', 'q-tab-panel', 'q-spinner-dots',
  'q-icon', 'q-list', 'q-item', 'q-item-section', 'q-item-label', 'q-skeleton', 'router-link'
].map(name => [name, name === 'q-btn' ? ButtonStub : SlotStub]))

// Recorded from every node in HIVE_API_NODES while probing the live failure.
// Hivemind rejects an empty `last` instead of treating it as the first page:
// "Assert Exception: subscription on hive-13323 does not exist".
function recordedListSubscribers (method, params) {
  if (method !== 'list_subscribers') throw new Error('Unexpected method ' + method)
  if (params.last === '') {
    const error = new Error('Assert Exception: subscription on hive-13323 does not exist')
    error.code = -32602
    throw error
  }
  return [
    ['a-l-e-x', 'guest', null, '2021-08-07T06:19:39'],
    ['a-pillow', 'guest', null, '2022-04-19T07:43:24']
  ]
}

function mountLoadingCommunity (store, props = {}) {
  return mount(CommunityHeader, {
    props: {
      account: null,
      communityName: COMMUNITY,
      section: 'trending',
      ...props
    },
    slots: {
      posts: '<div data-testid="posts-slot">Feed posts</div>'
    },
    global: {
      stubs: { ...QUASAR_STUBS, LocalFollowButton: true, CommunityInsights: true },
      mocks: {
        $hiveStore: store,
        $route: { name: 'community', params: { name: COMMUNITY }, query: {} },
        $router: { replace: vi.fn(() => Promise.resolve()) }
      }
    }
  })
}

function mountMembers () {
  return mount(CommunityHeader, {
    props: {
      account: { name: COMMUNITY, posting_json_metadata: '{}' },
      section: 'trending'
    },
    global: {
      stubs: { ...QUASAR_STUBS, LocalFollowButton: true, CommunityInsights: true },
      mocks: {
        $hiveStore: {
          user: { username: '' },
          communityInfo: {
            [COMMUNITY]: {
              title: 'LeoFinance',
              subscribers: 2,
              team: [],
              settings: {}
            }
          },
          getCommunityInfo: vi.fn()
        },
        $route: { name: 'community', params: { name: COMMUNITY }, query: { tab: 'subscribers' } },
        $router: { replace: vi.fn(() => Promise.resolve()) }
      }
    }
  })
}

describe('community members tab', () => {
  beforeEach(() => {
    bridgeRequest.mockReset()
    bridgeRequest.mockImplementation(recordedListSubscribers)
  })

  it('renders member rows when Hivemind rejects the empty last cursor', async () => {
    const wrapper = mountMembers()
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('@a-l-e-x')
    expect(wrapper.text()).toContain('@a-pillow')
    expect(wrapper.text()).not.toContain('Could not load members from the Hive API.')
    wrapper.unmount()
  })
})

describe('community header loading state', () => {
  beforeEach(() => {
    bridgeRequest.mockReset()
  })

  it('renders the community skeleton and posts slot while info is pending', async () => {
    const getCommunityInfo = vi.fn(() => new Promise(() => {}))
    const store = reactive({
      user: { username: '' },
      communityInfo: {},
      getCommunityInfo
    })
    const wrapper = mountLoadingCommunity(store)
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[aria-label="Loading community"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="posts-slot"]').text()).toContain('Feed posts')
    expect(getCommunityInfo).toHaveBeenCalledTimes(1)
    expect(getCommunityInfo).toHaveBeenCalledWith(COMMUNITY, { force: false })

    await wrapper.setProps({ account: { name: COMMUNITY, posting_json_metadata: '{}' } })
    await wrapper.vm.$nextTick()
    expect(getCommunityInfo).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[aria-label="Loading community"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows an error and retries without hiding the posts slot', async () => {
    const info = { title: 'LeoFinance', subscribers: 2, team: [], settings: {} }
    const getCommunityInfo = vi.fn(async name => {
      if (getCommunityInfo.mock.calls.length === 1) return null
      store.communityInfo[name] = info
      return info
    })
    const store = reactive({
      user: { username: '' },
      communityInfo: {},
      getCommunityInfo
    })
    const wrapper = mountLoadingCommunity(store)
    await flushPromises()
    await wrapper.vm.$nextTick()

    const alert = wrapper.find('[role="alert"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('@' + COMMUNITY + ' could not be loaded')
    expect(wrapper.find('[data-testid="posts-slot"]').text()).toContain('Feed posts')

    const retry = wrapper.findAll('button').find(button => button.text().includes('Retry'))
    expect(retry).toBeTruthy()
    await retry.trigger('click')
    await wrapper.vm.$nextTick()
    expect(getCommunityInfo).toHaveBeenCalledTimes(2)
    expect(getCommunityInfo).toHaveBeenLastCalledWith(COMMUNITY, { force: true })

    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('LeoFinance')
    expect(wrapper.find('[aria-label="Loading community"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
