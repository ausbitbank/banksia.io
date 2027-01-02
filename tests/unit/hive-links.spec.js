import { describe, expect, it } from 'vitest'
import { flushPromises, mount, shallowMount } from '@vue/test-utils'
import MarkdownToolbar from '../../src/components/MarkdownToolbar.vue'
import VisualEditor from '../../src/components/VisualEditor.vue'
import {
  convertHiveLinksInHtml,
  convertHiveLinksInText,
  hiveRelativePath,
  markdownLinkDestinationRange
} from '../../src/utils/hiveLinks'

describe('Hive frontend link conversion', () => {
  it('converts post and profile URLs from Hive frontends to relative paths', () => {
    expect(hiveRelativePath('https://peakd.com/@alice/my-post')).toBe('/@alice/my-post')
    expect(hiveRelativePath('https://www.ecency.com/@alice/my-post')).toBe('/@alice/my-post')
    expect(hiveRelativePath('http://hive.blog/hive-123456/@alice/my-post')).toBe('/@alice/my-post')
    expect(hiveRelativePath('https://inleo.io/@alice/thread')).toBe('/@alice/thread')
    expect(hiveRelativePath('https://liketu.com/@alice/photo-1')).toBe('/@alice/photo-1')
    expect(hiveRelativePath('https://peakd.com/@alice')).toBe('/@alice')
    expect(hiveRelativePath('https://banksia.io/@alice/my-post')).toBe('/@alice/my-post')
    expect(hiveRelativePath('https://hive.ausbit.dev/@alice/my-post')).toBe('/@alice/my-post')
  })

  it('keeps the fragment, drops tracking queries and normalises root URLs', () => {
    expect(hiveRelativePath('https://ecency.com/@alice/post?ref=share#comments')).toBe('/@alice/post#comments')
    expect(hiveRelativePath('https://hive.blog/')).toBe('/')
    expect(hiveRelativePath('https://peakd.com')).toBe('/')
  })

  it('rejects non-Hive hosts and paths that are not Hive articles', () => {
    expect(hiveRelativePath('https://example.com/@alice/post')).toBe('')
    expect(hiveRelativePath('peakd.com/@alice/post')).toBe('')
    expect(hiveRelativePath('/@alice/post')).toBe('')
    expect(hiveRelativePath('https://peakd.com/trending')).toBe('')
    expect(hiveRelativePath('https://peakd.com/@alice/post/extra')).toBe('')
    expect(hiveRelativePath('https://peakd.com/@')).toBe('')
    expect(hiveRelativePath('https://peakd.com/category/extra/@alice/post')).toBe('')
    expect(hiveRelativePath('javascript:alert(1)')).toBe('')
  })

  it('converts bare URLs and existing Markdown links inside pasted text', () => {
    expect(convertHiveLinksInText('https://peakd.com/@alice/my-post'))
      .toBe('[/@alice/my-post](/@alice/my-post)')

    expect(convertHiveLinksInText('[My post](https://peakd.com/@alice/my-post)'))
      .toBe('[My post](/@alice/my-post)')

    expect(convertHiveLinksInText('Read https://ecency.com/@alice/post.'))
      .toBe('Read [/@alice/post](/@alice/post).')

    expect(convertHiveLinksInText('https://hive.blog'))
      .toBe('[https://hive.blog](/)')

    expect(convertHiveLinksInText('https://example.com/@alice/post')).toBe('https://example.com/@alice/post')
    expect(convertHiveLinksInText('No links here')).toBe('No links here')
  })

  it('rewrites anchors in pasted HTML without changing their labels', () => {
    const html = '<p>See <a href="https://peakd.com/@alice/post">this post</a> and <a href="https://example.com/x">another</a>.</p>'
    expect(convertHiveLinksInHtml(html))
      .toBe('<p>See <a href="/@alice/post">this post</a> and <a href="https://example.com/x">another</a>.</p>')
    expect(convertHiveLinksInHtml('<p>Plain</p>')).toBe('<p>Plain</p>')
  })

  it('finds the whole destination when the cursor is inside a Markdown link', () => {
    const text = 'Before [label](https://peakd.com/@alice/post) after'
    const start = text.indexOf('https://') + 8
    expect(markdownLinkDestinationRange(text, start)).toEqual({
      start: text.indexOf('https://'),
      end: text.indexOf(')')
    })
    expect(markdownLinkDestinationRange(text, 0)).toBeNull()
    expect(markdownLinkDestinationRange('Plain text', 5)).toBeNull()
    expect(markdownLinkDestinationRange('[label](https://peakd.com/@alice/post "title")', 10)).toBeNull()
  })

  it('inserts a relative link from the Markdown toolbar', async () => {
    const wrapper = shallowMount(MarkdownToolbar, {
      props: { convertHiveLinks: true },
      global: {
        mocks: { $t: key => key },
        stubs: { GalleryDialog: true, GifPicker: true }
      }
    })
    wrapper.vm.linkLabel = 'My post'
    wrapper.vm.linkUrl = 'https://peakd.com/@alice/my-post'
    wrapper.vm.insertLink()
    expect(wrapper.emitted('action')?.at(-1)).toEqual([{ type: 'link', label: 'My post', url: '/@alice/my-post' }])
    await flushPromises()
    wrapper.unmount()
  })

  it('keeps Hive URLs as external links when conversion is disabled in the toolbar', async () => {
    const wrapper = shallowMount(MarkdownToolbar, {
      props: { convertHiveLinks: false },
      global: {
        mocks: { $t: key => key },
        stubs: { GalleryDialog: true, GifPicker: true }
      }
    })
    wrapper.vm.linkUrl = 'https://peakd.com/@alice/my-post'
    wrapper.vm.insertLink()
    expect(wrapper.emitted('action')?.at(-1)).toEqual([{
      type: 'link',
      label: 'https://peakd.com/@alice/my-post',
      url: 'https://peakd.com/@alice/my-post'
    }])
    await flushPromises()
    wrapper.unmount()
  })

  it('converts pasted Hive URLs into relative Markdown links in the visual editor', async () => {
    const wrapper = mount(VisualEditor, {
      props: { modelValue: '', convertHiveLinks: true },
      global: { mocks: { $t: key => key } }
    })
    await wrapper.vm.$nextTick()
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', {
      value: {
        files: [],
        items: [],
        getData: type => type === 'text/plain' ? 'https://peakd.com/@alice/my-post' : ''
      }
    })
    wrapper.find('.banksia-visual__content').element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(wrapper.vm.editor.getMarkdown().trim()).toBe('[/@alice/my-post](/@alice/my-post)')
    expect(wrapper.emitted('hive-links-converted')).toHaveLength(1)
    wrapper.unmount()
  })
})
