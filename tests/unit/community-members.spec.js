import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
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

const QUASAR_STUBS = Object.fromEntries([
  'q-avatar', 'q-img', 'q-badge', 'q-btn', 'q-card', 'q-card-section',
  'q-tabs', 'q-tab', 'q-tab-panels', 'q-tab-panel', 'q-spinner-dots',
  'q-icon', 'q-list', 'q-item', 'q-item-section', 'q-item-label', 'router-link'
].map(name => [name, SlotStub]))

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
