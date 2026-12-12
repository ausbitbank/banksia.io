import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import Render from '../../src/components/Render.vue'
import {
  GALLERY_MARKER,
  extractGalleryBlocks,
  galleryMarkdown,
  galleryToken,
  replaceGalleriesWithTokens
} from '../../src/utils/gallery'
import { applyMarkdownAction } from '../../src/utils/markdownEditor'

const FIRST = 'https://files.banksia.io/gallery/one.png'
const SECOND = 'https://files.banksia.io/gallery/two.png'

describe('portable galleries', () => {
  it('builds a marker plus Markdown images and preserves their order', () => {
    const markdown = galleryMarkdown([
      { url: FIRST, alt: 'First' },
      { url: SECOND, alt: 'Second' },
      { url: FIRST, alt: 'Duplicate' }
    ])
    expect(markdown).toBe(
      GALLERY_MARKER +
      '\n\n![First](' + FIRST + ')' +
      '\n\n![Second](' + SECOND + ')'
    )
    expect(galleryMarkdown([{ url: FIRST, alt: 'Only one' }])).toBe('')
  })

  it('finds a gallery and stops at the first non-image content', () => {
    const source = 'Intro\n\n' + GALLERY_MARKER + '\n\n' +
      '![One](' + FIRST + ')\n\n![Two](' + SECOND + ')\n\nAfter'
    const blocks = extractGalleryBlocks(source)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].images).toEqual([
      { url: FIRST, alt: 'One' },
      { url: SECOND, alt: 'Two' }
    ])
    expect(source.slice(blocks[0].start, blocks[0].end)).toContain('![Two](')
    expect(source.slice(blocks[0].start, blocks[0].end)).not.toContain('After')
  })

  it('replaces only the marker so the renderer can keep normal image handling', () => {
    const source = GALLERY_MARKER + '\n\n![One](' + FIRST + ')\n\n![Two](' + SECOND + ')'
    const result = replaceGalleriesWithTokens(source)
    expect(result.source).toContain(galleryToken(0))
    expect(result.source).not.toContain(GALLERY_MARKER)
    expect(result.source).toContain('![One](' + FIRST + ')')
    expect(result.galleries[0].images).toHaveLength(2)
  })

  it('dispatches a gallery action from the Markdown toolbar path', () => {
    const result = applyMarkdownAction('', 0, 0, {
      type: 'gallery',
      images: [{ url: FIRST, alt: 'One' }, { url: SECOND, alt: 'Two' }]
    })
    expect(result.text).toContain(GALLERY_MARKER)
    expect(result.text).toContain('![One](' + FIRST + ')')
    expect(result.text).toContain('![Two](' + SECOND + ')')
  })

  it('groups only the images that belong to the gallery', () => {
    const html = '<p>Intro</p>' +
      '<p>' + galleryToken(0) + '</p>' +
      '<p><img src="' + FIRST + '" alt="One"></p>' +
      '<p><img src="' + SECOND + '" alt="Two"></p>' +
      '<p>After</p>' +
      '<p><img src="https://files.banksia.io/gallery/three.png" alt="Three"></p>'
    const result = Render.methods.groupGalleries(html, [{ images: [{ url: FIRST }, { url: SECOND }] }])
    expect(result).toContain('class="postbody-gallery"')
    expect(result).toContain('alt="One"')
    expect(result).toContain('alt="Two"')
    expect(result).toContain('<p>After</p>')
    expect(result).toContain('alt="Three"')
    expect(result.match(/postbody-gallery/g)).toHaveLength(1)
  })

  it('renders a gallery as a grid in the post preview', async () => {
    const body = 'Intro\n\n' + GALLERY_MARKER + '\n\n' +
      '![One](' + FIRST + ')\n\n![Two](' + SECOND + ')\n\nAfter'
    const wrapper = mount(Render, {
      props: { input: body },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.element.querySelector('.postbody-gallery')).not.toBeNull())

    const gallery = wrapper.element.querySelector('.postbody-gallery')
    expect(gallery.querySelectorAll('img')).toHaveLength(2)
    expect(wrapper.text()).toContain('Intro')
    expect(wrapper.text()).toContain('After')
  })
})
