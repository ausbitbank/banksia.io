import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import {
  DEFAULT_IMAGE_PROXY,
  IMAGE_PROXY_DIRECT,
  setImageProxyMode
} from '../../src/services/imageProxy'
import ProfileAvatar from '../../src/components/ProfileAvatar.vue'

const QImg = {
  name: 'QImg',
  props: ['src', 'alt'],
  emits: ['error'],
  template: '<img class="q-img" :src="src" :alt="alt" @error="$emit(\'error\')" />'
}

function mountAvatar (props = {}) {
  return mount(ProfileAvatar, {
    props: {
      account: {
        name: 'alice',
        posting_json_metadata: JSON.stringify({
          profile: { profile_image: 'https://files.peakd.com/alice.png' }
        })
      },
      username: 'alice',
      alt: 'Avatar of @alice',
      ...props
    },
    global: {
      stubs: { 'q-img': QImg }
    }
  })
}

describe('ProfileAvatar', () => {
  beforeEach(() => setImageProxyMode(IMAGE_PROXY_DIRECT))
  afterEach(() => setImageProxyMode(DEFAULT_IMAGE_PROXY))

  it('falls back from the profile image to the Hive avatar and static fallback', async () => {
    const wrapper = mountAvatar()
    const image = () => wrapper.find('img')

    expect(image().attributes('src')).toBe('https://files.peakd.com/alice.png')

    await image().trigger('error')
    expect(image().attributes('src')).toBe('https://images.hive.blog/u/alice/avatar/small')

    await image().trigger('error')
    expect(image().attributes('src')).toBe('/statics/member.webp')
  })

  it('uses the Hive avatar when the account has no profile image', () => {
    const wrapper = mountAvatar({
      account: { name: 'alice', posting_json_metadata: '{}' }
    })

    expect(wrapper.find('img').attributes('src'))
      .toBe('https://images.hive.blog/u/alice/avatar/small')
  })
})
