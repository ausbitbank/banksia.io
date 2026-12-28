import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import Render from '../../src/components/Render.vue'

async function renderBody (input) {
  const wrapper = mount(Render, {
    props: { input },
    global: { stubs: { 'q-skeleton': true } }
  })
  await flushPromises()
  await vi.waitFor(() => expect(wrapper.vm.rendered).not.toBe(''))
  return wrapper
}

describe('author <details> spoilers', () => {
  it('keeps the summary and body inside a collapsed details element', async () => {
    const wrapper = await renderBody(
      'Before\n\n' +
      '<details>\n<summary>Reveal tagged users</summary>\n\n@alice @bob\n\n</details>\n\n' +
      'After'
    )
    const details = wrapper.element.querySelector('details')
    const summary = details.querySelector('summary')

    expect(summary.textContent).toContain('Reveal tagged users')
    expect(details.textContent).toContain('@alice')
    expect(details.textContent).toContain('@bob')
    expect(details.hasAttribute('open')).toBe(false)
    expect(wrapper.text()).toContain('Before')
    expect(wrapper.text()).toContain('After')
    expect(wrapper.text()).not.toContain('<details>')
  })

  it('renders markdown inside the spoiler body', async () => {
    const wrapper = await renderBody(
      '<details><summary>Details</summary>\n\n**bold** and [a link](https://example.com/read)\n\n</details>'
    )
    const details = wrapper.element.querySelector('details')

    expect(details.querySelector('strong')?.textContent).toBe('bold')
    expect(details.querySelector('a')?.getAttribute('href')).toBe('https://example.com/read')
  })

  it('honours an open attribute', async () => {
    const wrapper = await renderBody(
      '<details open><summary>Already visible</summary><p>Spoiled</p></details>'
    )

    expect(wrapper.element.querySelector('details').hasAttribute('open')).toBe(true)
  })

  it('supports nested spoilers', async () => {
    const wrapper = await renderBody(
      '<details><summary>Outer</summary>' +
      '<details><summary>Inner</summary><p>Nested text</p></details>' +
      '</details>'
    )
    const outer = wrapper.element.querySelector('details')
    const inner = outer.querySelector('details')

    expect(outer.querySelector('summary').textContent).toContain('Outer')
    expect(inner.querySelector('summary').textContent).toContain('Inner')
    expect(inner.textContent).toContain('Nested text')
  })

  it('drops author attributes that could execute or restyle the spoiler', async () => {
    const wrapper = await renderBody(
      '<details onclick="alert(1)" class="evil" style="display:none">' +
      '<summary onmouseover="alert(2)">Safe label</summary><p>Content</p></details>'
    )
    const details = wrapper.element.querySelector('details')
    const summary = details.querySelector('summary')

    expect(details.hasAttribute('onclick')).toBe(false)
    expect(details.getAttribute('class')).not.toContain('evil')
    expect(details.hasAttribute('style')).toBe(false)
    expect(summary.hasAttribute('onmouseover')).toBe(false)
    expect(wrapper.element.querySelector('script')).toBeNull()
  })

  it('falls back to a Details label when the summary is missing', async () => {
    const wrapper = await renderBody('<details><p>Hidden body</p></details>')

    expect(wrapper.element.querySelector('summary').textContent).toBe('Details')
    expect(wrapper.element.querySelector('details').textContent).toContain('Hidden body')
  })

  it('leaves a details example inside a code fence as code', async () => {
    const wrapper = await renderBody(
      '```html\n<details><summary>Sample</summary><p>Example</p></details>\n```'
    )

    expect(wrapper.element.querySelector('details')).toBeNull()
    expect(wrapper.element.querySelector('code')?.textContent).toContain('<details>')
  })

  it('leaves a details example inside inline code as code', async () => {
    const wrapper = await renderBody('Use `<details><summary>Sample</summary>` to hide a list.')

    expect(wrapper.element.querySelector('details')).toBeNull()
    expect(wrapper.text()).toContain('<details><summary>Sample</summary>')
  })
})

describe('PeakD spoiler blockquotes', () => {
  it('renders >! [Summary] blockquotes as collapsed details', async () => {
    const wrapper = await renderBody(
      'Before\n\n' +
      '>! [My Thoughts Open The Spoilers]\n' +
      '> The book starts you off.\n' +
      '> Second line.\n\n' +
      'After'
    )
    const details = wrapper.element.querySelector('details')

    expect(details).not.toBeNull()
    expect(details.hasAttribute('open')).toBe(false)
    expect(details.querySelector('summary').textContent).toBe('My Thoughts Open The Spoilers')
    expect(details.textContent).toContain('The book starts you off.')
    expect(details.textContent).toContain('Second line.')
    expect(wrapper.text()).toContain('Before')
    expect(wrapper.text()).toContain('After')
    expect(wrapper.text()).not.toContain('[My Thoughts Open The Spoilers]')
    expect(wrapper.element.querySelector('blockquote')).toBeNull()
  })

  it('supports body text on the summary line and renders markdown in the body', async () => {
    const wrapper = await renderBody(
      '> ! [Hidden Spoiler Text] **bold** and [a link](https://example.com/read)\n' +
      '> Optionally with more lines\n\n' +
      'Outside'
    )
    const details = wrapper.element.querySelector('details')

    expect(details.querySelector('summary').textContent).toBe('Hidden Spoiler Text')
    expect(details.querySelector('strong')?.textContent).toBe('bold')
    expect(details.querySelector('a')?.getAttribute('href')).toBe('https://example.com/read')
    expect(details.textContent).toContain('Optionally with more lines')
    expect(details.textContent).not.toContain('Outside')
    expect(wrapper.text()).toContain('Outside')
  })

  it('keeps lazy continuation lines in the spoiler until a blank line', async () => {
    const wrapper = await renderBody(
      '>! [Spoilers]\n' +
      '> First line\n' +
      'Still inside\n' +
      'Still inside too\n\n' +
      'Outside text'
    )
    const details = wrapper.element.querySelector('details')

    expect(details.textContent).toContain('First line')
    expect(details.textContent).toContain('Still inside too')
    expect(details.textContent).not.toContain('Outside text')
    expect(wrapper.text()).toContain('Outside text')
  })

  it('uses a default summary for a bare ! blockquote', async () => {
    const wrapper = await renderBody('> ! Just a note')

    expect(wrapper.element.querySelector('summary').textContent).toBe('Reveal spoiler')
    expect(wrapper.element.querySelector('details').textContent).toContain('Just a note')
  })

  it('does not treat a blockquoted image as a spoiler', async () => {
    const wrapper = await renderBody('> ![alt text](https://example.com/a.png)')

    expect(wrapper.element.querySelector('details')).toBeNull()
    expect(wrapper.element.querySelector('blockquote')).not.toBeNull()
  })

  it('leaves spoiler syntax inside a code fence as code', async () => {
    const wrapper = await renderBody(
      '```md\n>! [Title]\n> body\n```'
    )

    expect(wrapper.element.querySelector('details')).toBeNull()
    expect(wrapper.element.querySelector('code')?.textContent).toContain('>! [Title]')
  })
})
