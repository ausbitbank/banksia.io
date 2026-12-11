import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import BlogImage from '../../src/components/blog/BlogImage.vue'
import BlogPostCard from '../../src/components/blog/BlogPostCard.vue'
import { blogImageSrcset, blogImageUrl } from '../../src/services/blog/blogImages'
import { DEFAULT_IMAGE_PROXY, setImageProxyMode } from '../../src/services/imageProxy'
import { useBlogStore } from '../../src/stores/blog'

const PEAKD = 'https://files.peakd.com/file/peakd-hive/alice/photo.png'
const FIRST_PARTY = 'https://files.banksia.io/uploads/alice/photo.png'
const ROUTER_STUB = {
  props: ['to'],
  template: '<a :href="typeof to === \'string\' ? to : \'\'"><slot /></a>'
}
const POST = {
  author: 'alice',
  permlink: 'a-post',
  title: 'A post',
  body: 'Hello from the garden.',
  created: '2026-11-20T10:00:00',
  json_metadata: JSON.stringify({ image: [PEAKD] })
}

afterEach(() => setImageProxyMode(DEFAULT_IMAGE_PROXY))

describe('blogImageUrl', () => {
  it('asks the Hive proxy for a display-sized copy', () => {
    expect(blogImageUrl(PEAKD, 640, 'hive'))
      .toBe('https://images.hive.blog/640x0/' + PEAKD)
    expect(blogImageUrl(PEAKD, 480, 'ecency'))
      .toBe('https://i.ecency.com/480x0/' + PEAKD)
  })

  it('leaves first-party assets and direct mode untouched', () => {
    expect(blogImageUrl(FIRST_PARTY, 640, 'hive')).toBe(FIRST_PARTY)
    expect(blogImageUrl(PEAKD, 640, 'direct')).toBe(PEAKD)
  })

  it('rejects empty or non-http sources', () => {
    expect(blogImageUrl('', 640, 'hive')).toBe('')
    expect(blogImageUrl('javascript:alert(1)', 640, 'hive')).toBe('')
  })
})

describe('blogImageSrcset', () => {
  it('lists resized variants for a proxied host', () => {
    const srcset = blogImageSrcset(PEAKD, [320, 640], 'hive')
    expect(srcset).toContain('https://images.hive.blog/320x0/' + PEAKD + ' 320w')
    expect(srcset).toContain('https://images.hive.blog/640x0/' + PEAKD + ' 640w')
  })

  it('returns no srcset when every width resolves to the same URL', () => {
    expect(blogImageSrcset(PEAKD, [320, 640], 'direct')).toBe('')
    expect(blogImageSrcset(FIRST_PARTY, [320, 640], 'hive')).toBe('')
  })
})

describe('BlogImage', () => {
  it('renders a prioritised, responsive image and passes attributes through', () => {
    setImageProxyMode('hive')
    const wrapper = mount(BlogImage, {
      props: {
        src: PEAKD,
        resizeWidth: 640,
        resizeWidths: [320, 640],
        sizes: '100vw',
        priority: true
      },
      attrs: { class: 'hero-cover', alt: 'A flower', width: '38', height: '38' }
    })
    const image = wrapper.get('img')
    expect(image.attributes('src')).toBe('https://images.hive.blog/640x0/' + PEAKD)
    expect(image.attributes('srcset')).toContain('320w')
    expect(image.attributes('sizes')).toBe('100vw')
    expect(image.attributes('loading')).toBe('eager')
    expect(image.attributes('fetchpriority')).toBe('high')
    expect(image.attributes('class')).toBe('hero-cover')
    expect(image.attributes('alt')).toBe('A flower')
    expect(image.attributes('width')).toBe('38')
    expect(image.attributes('height')).toBe('38')
  })

  it('is lazy by default and falls back to the original once on error', async () => {
    setImageProxyMode('hive')
    const wrapper = mount(BlogImage, {
      props: { src: PEAKD, resizeWidth: 480, resizeWidths: [320, 480] }
    })
    const image = wrapper.get('img')
    expect(image.attributes('loading')).toBe('lazy')
    expect(image.attributes('fetchpriority')).toBeUndefined()
    expect(image.attributes('src')).toContain('images.hive.blog/480x0/')

    await image.trigger('error')
    expect(image.attributes('src')).toBe(PEAKD)
    expect(image.attributes('srcset')).toBeUndefined()
    expect(image.attributes('loading')).toBe('lazy')
  })

  it('resets the fallback when the source changes', async () => {
    setImageProxyMode('hive')
    const wrapper = mount(BlogImage, { props: { src: PEAKD, resizeWidth: 480 } })
    await wrapper.get('img').trigger('error')
    expect(wrapper.get('img').attributes('src')).toBe(PEAKD)
    await wrapper.setProps({ src: 'https://files.peakd.com/other.png' })
    expect(wrapper.get('img').attributes('src'))
      .toContain('https://files.peakd.com/other.png')
    expect(wrapper.get('img').attributes('src')).toContain('images.hive.blog/480x0/')
  })

  it('renders nothing for an empty or unsafe source', () => {
    expect(mount(BlogImage, { props: { src: '' } }).find('img').exists()).toBe(false)
    expect(mount(BlogImage, { props: { src: 'javascript:alert(1)' } }).find('img').exists()).toBe(false)
  })
})

describe('BlogPostCard image sizes', () => {
  function mountCard (props = {}) {
    setActivePinia(createPinia())
    useBlogStore().accountName = 'alice'
    return mount(BlogPostCard, {
      props: { post: POST, ...props },
      global: { stubs: { 'q-icon': true, RouterLink: ROUTER_STUB } }
    })
  }

  it('asks for a wide source for a feature card', () => {
    setImageProxyMode('hive')
    const image = mountCard({ feature: true }).get('img')
    expect(image.attributes('src')).toContain('images.hive.blog/1200x0/')
    expect(image.attributes('sizes')).toContain('900px')
  })

  it('keeps a normal grid card on the small variants', () => {
    setImageProxyMode('hive')
    const image = mountCard().get('img')
    expect(image.attributes('src')).toContain('images.hive.blog/640x0/')
    expect(image.attributes('sizes')).toContain('720px')
  })
})
