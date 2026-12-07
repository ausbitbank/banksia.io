import { describe, expect, it } from 'vitest'
import { generateJSON } from '@tiptap/core'
import { MarkdownManager } from '@tiptap/markdown'
import { StarterKit } from '@tiptap/starter-kit'
import { Image } from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import { TaskList } from '@tiptap/extension-task-list'
import { TaskItem } from '@tiptap/extension-task-item'
import {
  RawHtml,
  RawHtmlInline,
  Spacer,
  prepareHtmlForVisual,
  prepareMarkdownForVisual,
  restoreRawHtmlInDocumentHtml,
  restoreVisualRawsInJson
} from '../../src/utils/visualMarkdown'
import { GALLERY_MARKER } from '../../src/utils/gallery'

function extensions () {
  return [
    StarterKit,
    Image,
    TableKit,
    TaskList,
    TaskItem,
    RawHtml,
    RawHtmlInline,
    Spacer
  ]
}

function manager () {
  return new MarkdownManager({ extensions: extensions() })
}

function roundTripMarkdown (markdown) {
  const md = manager()
  const prepared = prepareMarkdownForVisual(markdown, source => md.instance.lexer(source))
  const doc = restoreVisualRawsInJson(md.parse(prepared.markdown), prepared.raws)
  return { markdown: md.serialize(doc), doc }
}

describe('visual Markdown bridge', () => {
  it('round-trips ordinary Markdown', () => {
    const source = '# Title\n\nHello **world** and *italics*.\n\n- one\n- two'
    const { markdown } = roundTripMarkdown(source)
    expect(markdown).toContain('# Title')
    expect(markdown).toContain('**world**')
    expect(markdown).toContain('- one')
  })

  it('round-trips tables with alignment', () => {
    const source = '| left | right |\n| :--- | ---: |\n| 1 | 2 |'
    const { markdown } = roundTripMarkdown(source)
    expect(markdown).toContain('| left')
    expect(markdown).toContain(':---')
    expect(markdown).toContain('---:')
  })

  it('round-trips task lists', () => {
    const source = '- [ ] open\n- [x] done'
    const { markdown } = roundTripMarkdown(source)
    expect(markdown).toContain('- [ ] open')
    expect(markdown).toContain('- [x] done')
  })

  it('keeps a fenced code language', () => {
    const source = '```js\nconst answer = 42\n```'
    const { markdown } = roundTripMarkdown(source)
    expect(markdown).toContain('```js')
    expect(markdown).toContain('const answer = 42')
  })

  it('keeps images and links', () => {
    const source = 'A [link](https://example.com) and ![alt](https://example.com/a.png).'
    const { markdown } = roundTripMarkdown(source)
    expect(markdown).toContain('[link](https://example.com)')
    expect(markdown).toContain('![alt](https://example.com/a.png)')
  })

  it('preserves inline raw HTML exactly', () => {
    const source = 'a <span class="x">hi</span> b'
    const { markdown, doc } = roundTripMarkdown(source)
    expect(markdown).toBe(source)
    const paragraph = doc.content[0]
    expect(paragraph.content.some(node => node.type === 'rawHtmlInline')).toBe(true)
  })

  it('preserves block raw HTML exactly', () => {
    const source = '<center>![a](https://example.com/a.png)</center>'
    const { markdown, doc } = roundTripMarkdown(source)
    expect(markdown).toBe(source)
    expect(doc.content[0].type).toBe('rawHtml')
  })

  it('preserves a gallery marker and its images exactly', () => {
    const source = GALLERY_MARKER +
      '\n\n![One](https://example.com/one.png)' +
      '\n\n![Two](https://example.com/two.png)'
    const { markdown } = roundTripMarkdown(source)
    expect(markdown).toBe(source)
  })

  it('preserves an iframe embed exactly', () => {
    const source = '<iframe src="https://3speak.tv/watch?v=abc" allowfullscreen></iframe>'
    const { markdown } = roundTripMarkdown(source)
    expect(markdown).toBe(source)
  })

  it('keeps underline editable instead of turning it raw', () => {
    const source = '<u>under</u>'
    const { markdown, doc } = roundTripMarkdown(source)
    expect(markdown).toBe('<u>under</u>')
    expect(JSON.stringify(doc)).toContain('"underline"')
  })

  it('does not grow raw HTML or blank lines across repeated round-trips', () => {
    let markdown = '<center>![a](https://example.com/a.png)</center>\n\nText\n'
    for (let i = 0; i < 6; i += 1) markdown = roundTripMarkdown(markdown).markdown
    expect(markdown).toBe('<center>![a](https://example.com/a.png)</center>\n\nText')

    let blank = '# Title\n\n\n\nParagraph one.\n\n\n\n\nParagraph two.\n'
    const first = roundTripMarkdown(blank).markdown
    for (let i = 0; i < 6; i += 1) blank = roundTripMarkdown(blank).markdown
    expect(blank).toBe(first)
    expect(blank).not.toContain('&nbsp;')
  })

  it('stores raw HTML without the trailing blank lines marked appends', () => {
    const { doc } = roundTripMarkdown('<center>hello</center>\n\n\nText')
    expect(doc.content[0].attrs.html).toBe('<center>hello</center>')
  })

  it('preserves deliberate &nbsp; spacer lines as spacers', () => {
    const source = 'A paragraph.\n\n&nbsp;\n\nAnother paragraph.'
    const { markdown, doc } = roundTripMarkdown(source)
    expect(markdown).toContain('&nbsp;')
    expect(doc.content.some(node => node.type === 'spacer')).toBe(true)
    expect(markdown).not.toContain('&nbsp;&nbsp;')
  })
})

describe('visual HTML bridge', () => {
  it('turns unknown block HTML into a raw node', () => {
    const prepared = prepareHtmlForVisual('<center>hello</center>')
    expect(prepared.raws).toHaveLength(1)
    expect(prepared.raws[0].kind).toBe('block')
    const doc = restoreVisualRawsInJson(generateJSON(prepared.html, extensions()), prepared.raws)
    expect(doc.content[0]).toMatchObject({ type: 'rawHtml', attrs: { html: '<center>hello</center>' } })
  })

  it('turns styled inline HTML into a raw inline node', () => {
    const prepared = prepareHtmlForVisual('<p>a <span style="color:red">red</span> b</p>')
    const doc = restoreVisualRawsInJson(generateJSON(prepared.html, extensions()), prepared.raws)
    const paragraph = doc.content[0]
    expect(paragraph.content.some(node => node.type === 'rawHtmlInline')).toBe(true)
  })

  it('normalises task-list checkboxes for Tiptap', () => {
    const prepared = prepareHtmlForVisual('<ul><li><input type="checkbox" checked> Done</li></ul>')
    expect(prepared.html).toContain('data-type="taskList"')
    expect(prepared.html).toContain('data-type="taskItem"')
    expect(prepared.html).toContain('data-checked="true"')
    expect(prepared.html).not.toContain('type="checkbox"')
  })

  it('restores encoded raw HTML in serialised source', () => {
    const encoded = btoa('<center>hello</center>')
    const html = restoreRawHtmlInDocumentHtml('<p><span data-banksia-raw-inline="' + encoded + '"></span></p>')
    expect(html).toContain('<center>hello</center>')
  })
})
