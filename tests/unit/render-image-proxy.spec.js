import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import Render from '../../src/components/Render.vue'
import { DEFAULT_IMAGE_PROXY, setImageProxyMode } from '../../src/services/imageProxy'

const BODY = '![photo](https://files.peakd.com/file/peakd-hive/alice/photo.jpg)'
const RAW_GITHUB_BODY = '![about](https://raw.githubusercontent.com/ausbitbank/banksia.io/master/docs/screenshots/devlog/2026-11-27-devlog/01-about-mark.png)'
const UNKNOWN_HOST_BODY = '![photo](https://cdn.example.com/photo.png)'
const FIRST_PARTY_BODY = '![shot](https://files.banksia.io/docs/screenshots/devlog/2026-12-01/01-home.png)'

async function renderBody (body, extraProps = {}) {
  const wrapper = mount(Render, {
    props: { input: body, ...extraProps },
    global: { stubs: { 'q-skeleton': true } }
  })
  await flushPromises()
  await vi.waitFor(() => expect(wrapper.html()).toContain('<img'))
  return wrapper
}

afterEach(() => setImageProxyMode(DEFAULT_IMAGE_PROXY))

describe('render image proxy', () => {
  it('serves body images from the Hive image host by default', async () => {
    setImageProxyMode('hive')
    const wrapper = await renderBody(BODY)
    const html = wrapper.html()
    expect(html).toContain('https://images.hive.blog/p/')
    expect(html).not.toContain('i.ecency.com/p/')
    // The Hive host does not produce AVIF, so the format sources are dropped.
    expect(html).not.toContain('<source')
  })

  it('loads GitHub raw images directly when the Hive proxy cannot fetch them', async () => {
    setImageProxyMode('hive')
    const wrapper = await renderBody(RAW_GITHUB_BODY)
    const html = wrapper.html()
    expect(html).toContain('https://raw.githubusercontent.com/ausbitbank/banksia.io/')
    expect(html).not.toContain('images.hive.blog/p/')
  })

  it('loads first-party files.banksia.io images directly, even on Ecency', async () => {
    setImageProxyMode('ecency')
    const wrapper = await renderBody(FIRST_PARTY_BODY)
    const html = wrapper.html()
    expect(html).toContain('https://files.banksia.io/docs/screenshots/devlog/2026-12-01/01-home.png')
    expect(html).not.toContain('/p/')
    expect(html).not.toContain('<source')
  })

  it('keeps other unknown hosts on the Hive proxy', async () => {
    setImageProxyMode('hive')
    const wrapper = await renderBody(UNKNOWN_HOST_BODY)
    const html = wrapper.html()
    expect(html).toContain('https://images.hive.blog/p/')
    expect(html).not.toContain('https://cdn.example.com/photo.png')
  })

  it('falls back to the original when a proxied body image fails', async () => {
    setImageProxyMode('hive')
    const wrapper = await renderBody(UNKNOWN_HOST_BODY)
    const image = wrapper.element.querySelector('img')
    expect(image.getAttribute('src')).toContain('https://images.hive.blog/p/')
    image.dispatchEvent(new Event('error'))
    await wrapper.vm.$nextTick()
    expect(image.getAttribute('src')).toBe('https://cdn.example.com/photo.png')
    expect(image.getAttribute('srcset')).toBeNull()
  })

  it('keeps the Ecency transform and its AVIF/WebP sources when selected', async () => {
    setImageProxyMode('ecency')
    const wrapper = await renderBody(BODY)
    const html = wrapper.html()
    expect(html).toContain('https://i.ecency.com/p/')
    expect(html).toContain('type="image/avif"')
    expect(html).toContain('type="image/webp"')
    expect(html).toContain('format=match')
    expect(html).toContain('format=webp')
  })

  it('marks the lead image eager and high priority without waiting for dimensions', async () => {
    setImageProxyMode('direct')
    const wrapper = await renderBody(
      '![a](https://cdn.example.com/a.png)\n\n![b](https://cdn.example.com/b.png)',
      { prioritize: true }
    )
    const images = wrapper.findAll('img')
    expect(images[0].attributes('loading')).toBe('eager')
    expect(images[0].attributes('fetchpriority')).toBe('high')
    expect(images[1].attributes('fetchpriority')).toBeUndefined()
  })

  it('resizes a direct body image and falls back to the original once', () => {
    setImageProxyMode('hive')
    const source = 'https://upload.wikimedia.org/wikipedia/commons/a/b/flower.jpg'
    const html = Render.methods.resizeDirectBodyImages('<p><img src="' + source + '" alt="flower"></p>')
    expect(html).toContain('https://images.hive.blog/800x0/' + source)
    expect(html).toContain('https://images.hive.blog/480x0/' + source + ' 480w')
    expect(html).toContain('sizes="(max-width: 720px) 100vw, 720px"')

    const image = document.createElement('img')
    image.setAttribute('src', 'https://images.hive.blog/800x0/' + source)
    image.setAttribute('srcset', 'https://images.hive.blog/480x0/' + source + ' 480w')
    Render.methods.repairBrokenImage(image)
    expect(image.getAttribute('src')).toBe(source)
    expect(image.getAttribute('srcset')).toBeNull()
  })

  it('leaves already-responsive or proxied body images alone', () => {
    setImageProxyMode('hive')
    const source = 'https://upload.wikimedia.org/wikipedia/commons/a/b/flower.jpg'
    const proxied = '<p><img src="https://images.hive.blog/p/hash" srcset="https://images.hive.blog/p/hash 480w"></p>'
    expect(Render.methods.resizeDirectBodyImages(proxied)).toBe(proxied)
    expect(Render.methods.resizeDirectBodyImages('<p><img src="' + source + '" srcset="' + source + ' 480w"></p>'))
      .toContain(source + '" srcset="' + source)
  })

  it('loads the original file in direct mode', async () => {
    setImageProxyMode('direct')
    const wrapper = await renderBody(BODY)
    const html = wrapper.html()
    expect(html).toContain('https://files.peakd.com/file/peakd-hive/alice/photo.jpg')
    expect(html).not.toContain('/p/')
    expect(html).not.toContain('<source')
  })
})
