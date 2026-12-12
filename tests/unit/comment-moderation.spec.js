import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import Comment from '../../src/components/Comment.vue'

vi.mock('../../src/components/PostFooter.vue', () => ({
  default: { name: 'postFooter', template: '<div />' }
}))
vi.mock('../../src/components/moderation/ModerationNotice.vue', () => ({
  default: { name: 'ModerationNotice', template: '<div />' }
}))

vi.mock('../../src/mixins/moderation', () => {
  let layer = 'blocked-link'
  return {
    default: {
      data: () => ({ moderationStore: null, moderationError: false }),
      computed: {
        moderationViewer: () => '',
        moderationGuestPolicy: () => ({}),
        moderationIgnoredTags: () => []
      },
      methods: {
        moderationDecision: () => ({
          display: 'collapse',
          author: 'spammer',
          itemKey: 'spammer/phish',
          primary: { layer, label: 'Filtered', detail: '', evidence: {}, overrideKey: null },
          reasons: [{ layer, label: 'Filtered', detail: '', evidence: {} }],
          overrides: ['show-item']
        })
      }
    },
    __setLayer (value) { layer = value }
  }
})

const moderationMock = await import('../../src/mixins/moderation')

function mountComment (forceShow = true) {
  return mount(Comment, {
    props: {
      comment: {
        author: 'spammer',
        permlink: 'phish',
        body: 'https://wallet.claim-hive.blog',
        author_reputation: 0,
        children: 0,
        created: '2026-11-30T00:00:00'
      },
      depth: 1,
      forceShow
    },
    global: {
      plugins: [[Quasar, {}]],
      stubs: {
        'router-link': { template: '<a><slot /></a>' },
        render: { template: '<div class="comment__body" />' },
        'post-footer': true,
        'moderation-notice': true
      }
    }
  })
}

describe('comment moderation filter', () => {
  it('does not let the thread-wide show-all filter bypass a blocked phishing link', async () => {
    moderationMock.__setLayer('blocked-link')
    const wrapper = mountComment(true)
    await flushPromises()
    expect(wrapper.find('.comment__body').exists()).toBe(false)
  })

  it('still lets the thread-wide filter show an ordinary collapsed comment', async () => {
    moderationMock.__setLayer('community-post-mute')
    const wrapper = mountComment(true)
    await flushPromises()
    expect(wrapper.find('.comment__body').exists()).toBe(true)
  })
})
