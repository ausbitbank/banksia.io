import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildShareReview,
  draftFromShareReview,
  parseShareContent,
  parseShareQuery,
  parseSharedFileContent,
  readSharedFile
} from 'src/services/shareTarget'

function manifest () {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'public', 'manifest.webmanifest'), 'utf8'))
}

describe('share target manifest', () => {
  it('routes share_target GET requests and supported files to /share', () => {
    const data = manifest()
    expect(data.share_target).toMatchObject({
      action: '/share',
      method: 'GET',
      enctype: 'application/x-www-form-urlencoded',
      params: { title: 'title', text: 'text', url: 'url' }
    })
    expect(data.file_handlers).toHaveLength(1)
    expect(data.file_handlers[0].action).toBe('/share')
    const extensions = Object.values(data.file_handlers[0].accept).flat()
    expect(extensions).toEqual(expect.arrayContaining(['.txt', '.md', '.markdown', '.html', '.htm', '.json']))
  })
})

describe('parseShareQuery', () => {
  it('reads the share title, text and link fields', () => {
    const parsed = parseShareQuery({
      title: '  A shared post  ',
      text: 'Some interesting text',
      url: 'https://example.com/post/1'
    })
    expect(parsed.title).toBe('A shared post')
    expect(parsed.text).toBe('Some interesting text')
    expect(parsed.url).toBe('https://example.com/post/1')
    expect(parsed.warnings).toEqual([])
  })

  it('uses scalar values from array query params and drops unsafe URLs', () => {
    const parsed = parseShareQuery({
      title: ['First title', 'Second title'],
      text: 'Body',
      url: 'javascript:alert(1)'
    })
    expect(parsed.title).toBe('First title')
    expect(parsed.url).toBe('')
    expect(parsed.warnings).toContain('Only http and https links are included.')
  })

  it('returns empty fields when nothing was shared', () => {
    expect(parseShareQuery({})).toEqual({ title: '', text: '', url: '', warnings: [] })
  })
})

describe('parseSharedFileContent', () => {
  it('rejects unsupported file types and empty files clearly', () => {
    const image = parseSharedFileContent({ name: 'photo.png', type: 'image/png', text: 'not really' })
    expect(image.ok).toBe(false)
    expect(image.error).toMatch(/Unsupported file type/)

    const empty = parseSharedFileContent({ name: 'notes.txt', type: 'text/plain', text: '   ' })
    expect(empty.ok).toBe(false)
    expect(empty.error).toBe('This file is empty.')

    const binary = parseSharedFileContent({ name: 'notes.txt', type: 'text/plain', text: 'a\u0000b' })
    expect(binary.ok).toBe(false)
    expect(binary.error).toMatch(/readable text/)
  })

  it('rejects oversized files by reported size', () => {
    const result = parseSharedFileContent({
      name: 'big.txt',
      type: 'text/plain',
      size: 600 * 1024,
      text: 'small'
    })
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/too large/)
  })

  it('keeps Markdown content and derives the title from its heading', () => {
    const result = parseSharedFileContent({
      name: 'ideas.md',
      type: 'text/markdown',
      text: '# Shared idea\n\nA paragraph with **bold** text.'
    })
    expect(result.ok).toBe(true)
    expect(result.item).toMatchObject({
      fileName: 'ideas.md',
      format: 'markdown',
      originalFormat: 'markdown',
      title: 'Shared idea'
    })
    expect(result.item.body).toBe('# Shared idea\n\nA paragraph with **bold** text.')
  })

  it('converts HTML to readable text and strips scripts and unsafe links', () => {
    const result = parseSharedFileContent({
      name: 'page.html',
      type: 'text/html',
      text: [
        '<html><head><title>Shared page</title><script>alert("xss")</script><style>body{display:none}</style></head>',
        '<body onload="steal()">',
        '<h1>Heading</h1>',
        '<p>Hello <strong>world</strong> <a href="https://example.com/a">safe link</a>. ',
        '<a href="javascript:alert(1)">bad link</a></p>',
        '<img src="https://tracker.example/pixel.png" onerror="alert(1)">',
        '</body></html>'
      ].join('')
    })
    expect(result.ok).toBe(true)
    expect(result.item.title).toBe('Shared page')
    expect(result.item.body).toContain('Heading')
    expect(result.item.body).toContain('**world**')
    expect(result.item.body).toContain('[safe link](https://example.com/a)')
    expect(result.item.body).toContain('bad link')
    expect(result.item.body).not.toContain('<')
    expect(result.item.body).not.toContain('alert("xss")')
    expect(result.item.body).not.toContain('steal()')
    expect(result.item.body).not.toContain('javascript:')
    expect(result.item.url).toBe('https://example.com/a')
  })

  it('maps structured JSON and reports malformed JSON', () => {
    const result = parseSharedFileContent({
      name: 'post.json',
      type: 'application/json',
      text: JSON.stringify({
        title: 'JSON draft',
        body: 'Body from JSON',
        url: 'https://example.com/json',
        tags: ['Hive', '#Markdown', 'bad tag!']
      })
    })
    expect(result.ok).toBe(true)
    expect(result.item).toMatchObject({
      format: 'json',
      title: 'JSON draft',
      body: 'Body from JSON',
      url: 'https://example.com/json',
      tags: ['hive', 'markdown']
    })

    const broken = parseSharedFileContent({ name: 'post.json', type: 'application/json', text: '{ nope' })
    expect(broken.ok).toBe(false)
    expect(broken.error).toMatch(/valid JSON/)

    const generic = parseSharedFileContent({
      name: 'data.json',
      type: 'application/json',
      text: JSON.stringify({ answer: 42 })
    })
    expect(generic.ok).toBe(true)
    expect(generic.item.body).toContain('```json')
    expect(generic.item.title).toBe('data')
  })

  it('reads a File-like object and refuses unreadable files', async () => {
    const result = await readSharedFile({
      name: 'shared.txt',
      type: 'text/plain',
      size: 11,
      text: async () => 'Hello there'
    })
    expect(result.ok).toBe(true)
    expect(result.item.title).toBe('Hello there')

    const failed = await readSharedFile({
      name: 'shared.txt',
      type: 'text/plain',
      size: 10,
      text: async () => { throw new Error('gone') }
    })
    expect(failed.ok).toBe(false)
    expect(failed.error).toMatch(/Could not read/)
  })
})

describe('parseShareContent', () => {
  it('detects HTML and JSON shared as text', () => {
    const html = parseShareContent({ text: '<p>Hello <em>there</em></p>' })
    expect(html.format).toBe('html')
    expect(html.body).toBe('Hello *there*')

    const json = parseShareContent({ text: '{"title":"T","content":"C"}' })
    expect(json).toMatchObject({ format: 'json', title: 'T', body: 'C' })
  })

  it('maps a bare URL without duplicating it', () => {
    const result = parseShareContent({ text: 'https://example.com/shared-post' })
    expect(result).toMatchObject({
      format: 'url',
      title: 'shared post',
      body: 'https://example.com/shared-post',
      url: 'https://example.com/shared-post'
    })
  })
})

describe('buildShareReview', () => {
  it('combines shared text and link into a plain preview', () => {
    const review = buildShareReview({
      title: 'Shared title',
      text: 'Shared body text',
      url: 'https://example.com/story'
    })
    expect(review.ok).toBe(true)
    expect(review.title).toBe('Shared title')
    expect(review.body).toBe('Shared body text\n\nSource: https://example.com/story')
    expect(review.sourceUrl).toBe('https://example.com/story')
    expect(review.format).toBe('text')
    expect(review.hasContent).toBe(true)
  })

  it('merges a file and preserves honest source labels for mixed content', () => {
    const file = parseSharedFileContent({
      name: 'notes.md',
      type: 'text/markdown',
      text: '# Notes\n\nFrom a file'
    })
    const review = buildShareReview({
      title: '',
      text: 'Text from the share sheet',
      files: [file.item]
    })
    expect(review.ok).toBe(true)
    expect(review.title).toBe('Notes')
    expect(review.format).toBe('mixed')
    expect(review.body).toContain('Text from the share sheet')
    expect(review.body).toContain('From a file')
    expect(review.warnings).toEqual([])
  })

  it('warns about unsafe URLs and rejects empty input', () => {
    const unsafe = buildShareReview({ url: 'javascript:alert(1)' })
    expect(unsafe.ok).toBe(false)
    expect(unsafe.warnings).toContain('Only http and https links are included.')

    const empty = buildShareReview({})
    expect(empty.ok).toBe(false)
    expect(empty.error).toMatch(/Share some text/)
  })

  it('accepts a title-only share as draft content', () => {
    const review = buildShareReview({ title: 'Only a title' })
    expect(review.ok).toBe(true)
    expect(review.title).toBe('Only a title')
    expect(review.body).toBe('')
    expect(review.hasContent).toBe(true)
  })
})

describe('draftFromShareReview', () => {
  it('creates a fresh local draft with the reviewed content and no publish state', () => {
    const review = buildShareReview({
      title: 'Shared draft',
      text: 'Write this later',
      files: [{
        fileName: 'notes.md',
        format: 'markdown',
        body: '# Notes\n\nMore',
        tags: ['hive', 'notes']
      }]
    })
    const now = 1700000000000
    const result = draftFromShareReview(review, { owner: 'alice', now })
    expect(result.error).toBe('')
    expect(result.draft).toMatchObject({
      owner: 'alice',
      title: 'Shared draft',
      tags: ['hive', 'notes'],
      createdAt: now,
      updatedAt: now,
      editing: null,
      permlink: '',
      scheduledAt: '',
      archivedAt: null
    })
    expect(result.draft.body).toContain('Write this later')
    expect(result.draft.body).toContain('More')
    expect(result.draft.id).toMatch(/^draft-/)
  })

  it('refuses missing or invalid reviews and empty content', () => {
    expect(draftFromShareReview(null)).toMatchObject({ draft: null, error: 'There is nothing to save yet.' })
    expect(draftFromShareReview({ ok: false, error: 'Nope' })).toMatchObject({ draft: null, error: 'Nope' })
    expect(draftFromShareReview({ ok: true, title: '  ', body: '  ' })).toMatchObject({
      draft: null,
      error: 'The shared content is empty.'
    })
  })
})
