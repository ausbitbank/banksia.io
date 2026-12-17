import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import HomePostRow from '../../src/components/HomePostRow.vue'

const ROUTER_STUB = {
  props: ['to'],
  template: '<a :href="typeof to === \'string\' ? to : \'\'"><slot /></a>'
}

function mountRow (post, username = 'alice') {
  return mount(HomePostRow, {
    props: {
      post: {
        author: 'bob',
        permlink: 'a-post',
        title: 'A post',
        created: '2026-11-20T10:00:00',
        json_metadata: '{}',
        ...post
      }
    },
    global: {
      stubs: { 'q-icon': true, 'q-img': true, RouterLink: ROUTER_STUB },
      mocks: { $hiveStore: { user: { username } } }
    }
  })
}

describe('HomePostRow own vote marker', () => {
  it('marks the logged-in voter on a bridge row that only carries rshares', () => {
    const wrapper = mountRow({ active_votes: [{ voter: 'Alice', rshares: 100 }] })
    expect(wrapper.find('.home-post-row__voted').exists()).toBe(true)
    expect(wrapper.get('[title="Votes"]').classes()).toContain('is-voted')
  })

  it('uses weight when percent is absent and ignores downvotes', () => {
    expect(mountRow({ active_votes: [{ voter: 'alice', weight: 5000 }] })
      .find('.home-post-row__voted').exists()).toBe(true)
    expect(mountRow({ active_votes: [{ voter: 'alice', rshares: -100 }] })
      .find('.home-post-row__voted').exists()).toBe(false)
  })
})
