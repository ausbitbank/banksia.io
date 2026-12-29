import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'

const mocks = vi.hoisted(() => ({
  loadMergedPosts: vi.fn()
}))

vi.mock('src/services/mergedFeed', async importOriginal => {
  const actual = await importOriginal()
  return { ...actual, loadMergedPosts: mocks.loadMergedPosts }
})

import MergedFeed from '../../src/components/front/MergedFeed.vue'

const SlotStub = defineComponent({
  inheritAttrs: false,
  setup (_, { slots }) {
    return () => h('div', slots.default ? slots.default() : [])
  }
})

const PostPreviewStub = defineComponent({
  name: 'PostPreviewStub',
  props: ['post'],
  setup (props) {
    return () => h('article', { class: 'post-stub' }, props.post?.permlink || '')
  }
})

const QUASAR_STUBS = {
  'q-toggle': SlotStub,
  'q-btn': SlotStub,
  'q-btn-toggle': SlotStub,
  'q-card': SlotStub,
  'q-card-section': SlotStub,
  'q-skeleton': SlotStub,
  'q-icon': SlotStub
}

function deferred () {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function mountFeed (sources) {
  return mount(MergedFeed, {
    props: { sources },
    global: {
      stubs: {
        ...QUASAR_STUBS,
        DataNotice: true,
        InfiniteScroll: true,
        postPreview: PostPreviewStub
      }
    }
  })
}

describe('MergedFeed source updates', () => {
  beforeEach(() => {
    localStorage.clear()
    mocks.loadMergedPosts.mockReset()
  })

  it('does not reload for recreated equivalent sources but updates when sources change', async () => {
    mocks.loadMergedPosts.mockImplementation(async ({ sources, state }) => ({
      posts: [{
        author: 'alice',
        permlink: sources.map(source => source.value).join('+'),
        created: '2026-12-01T00:00:00',
        pending_payout_value: '1.000 HBD'
      }],
      state,
      exhausted: true,
      failed: []
    }))
    const wrapper = mountFeed([{ type: 'tag', value: 'hive' }])
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(mocks.loadMergedPosts).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.post-stub').text()).toBe('hive')

    await wrapper.setProps({ sources: [{ type: 'tag', value: 'hive' }] })
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(mocks.loadMergedPosts).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.post-stub').text()).toBe('hive')

    await wrapper.setProps({
      sources: [
        { type: 'tag', value: 'hive' },
        { type: 'community', value: 'hive-123' }
      ]
    })
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(mocks.loadMergedPosts).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.post-stub').text()).toBe('hive+hive-123')
    wrapper.unmount()
  })

  it('ignores a stale response after sources change mid-load', async () => {
    const stale = deferred()
    mocks.loadMergedPosts
      .mockImplementationOnce(() => stale.promise)
      .mockImplementationOnce(async ({ state }) => ({
        posts: [{
          author: 'bob',
          permlink: 'fresh',
          created: '2026-12-01T00:00:00',
          pending_payout_value: '1.000 HBD'
        }],
        state,
        exhausted: true,
        failed: []
      }))
    const wrapper = mountFeed([{ type: 'tag', value: 'hive' }])
    await wrapper.vm.$nextTick()
    expect(mocks.loadMergedPosts).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ sources: [{ type: 'community', value: 'hive-123' }] })
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(mocks.loadMergedPosts).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.post-stub').text()).toBe('fresh')

    stale.resolve({
      posts: [{
        author: 'alice',
        permlink: 'stale',
        created: '2026-12-01T00:00:00',
        pending_payout_value: '1.000 HBD'
      }],
      state: {},
      exhausted: true,
      failed: []
    })
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.post-stub').text()).toBe('fresh')
    wrapper.unmount()
  })
})
