import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import {
  htmlToMarkdown,
  importPostFiles,
  importPostZip,
  parseHtmlPost,
  parseMarkdownPost,
  parseWordPressXml,
  titleFromFileName
} from '../../src/services/post/postImport'

describe('htmlToMarkdown', () => {
  it('converts headings, paragraphs, links, emphasis and images', () => {
    const markdown = htmlToMarkdown(`
      <h2>Hello</h2>
      <p>A <strong>bold</strong> and <em>quiet</em> <a href="https://example.com">link</a>.</p>
      <p><img src="https://images.hive.blog/a.png" alt="A picture"></p>
    `)
    expect(markdown).toContain('## Hello')
    expect(markdown).toContain('**bold**')
    expect(markdown).toContain('*quiet*')
    expect(markdown).toContain('[link](https://example.com)')
    expect(markdown).toContain('![A picture](https://images.hive.blog/a.png)')
  })

  it('converts lists, blockquotes and fenced code', () => {
    const markdown = htmlToMarkdown(`
      <ul><li>One</li><li>Two<ul><li>Nested</li></ul></li></ul>
      <blockquote><p>A quote</p></blockquote>
      <pre><code class="language-js">const a = 1</code></pre>
    `)
    expect(markdown).toContain('- One')
    expect(markdown).toContain('  - Nested')
    expect(markdown).toContain('> A quote')
    expect(markdown).toContain('```js')
    expect(markdown).toContain('const a = 1')
  })

  it('drops scripts and unsafe images', () => {
    const markdown = htmlToMarkdown('<p>Safe</p><script>alert(1)</script><img src="http://insecure/a.png">')
    expect(markdown).toBe('Safe')
  })

  it('escapes existing backslashes before adding markdown escapes', () => {
    const markdown = htmlToMarkdown(`
      <p><a href="https://example.com">a\\]b</a> <code>c\\\`d</code></p>
      <table><tr><th>e\\|f</th></tr><tr><td>g\\|h</td></tr></table>
    `)
    const slash = '\\'
    expect(markdown).toContain('[a' + slash.repeat(3) + ']b](https://example.com)')
    expect(markdown).toContain('`c' + slash.repeat(3) + '`d`')
    expect(markdown).toContain('e' + slash.repeat(3) + '|f')
    expect(markdown).toContain('g' + slash.repeat(3) + '|h')
  })
})

describe('parseHtmlPost', () => {
  it('pulls the title, article body, description and cover from a page export', () => {
    const html = `<!doctype html><html><head>
      <title>A post — Substack</title>
      <meta name="description" content="A short description.">
      <meta property="og:image" content="https://images.hive.blog/cover.png">
    </head><body>
      <nav>Site nav</nav>
      <article><h1>A post</h1><p>Hello <strong>world</strong>.</p></article>
      <footer>Footer</footer>
    </body></html>`
    const post = parseHtmlPost(html, 'a-post.html')
    expect(post.title).toBe('A post')
    expect(post.body).toBe('Hello **world**.')
    expect(post.description).toBe('A short description.')
    expect(post.coverImage).toBe('https://images.hive.blog/cover.png')
  })

  it('falls back to the file name when no title exists', () => {
    const post = parseHtmlPost('<p>Body only</p>', 'my-post.html')
    expect(post.title).toBe('my post')
    expect(post.body).toBe('Body only')
  })
})

describe('parseMarkdownPost', () => {
  it('reads frontmatter and removes the title heading from the body', () => {
    const post = parseMarkdownPost(`---
title: A markdown post
description: Frontmatter description.
tags: hive, writing
---
# A markdown post

Hello.`, 'fallback.md')
    expect(post.title).toBe('A markdown post')
    expect(post.description).toBe('Frontmatter description.')
    expect(post.tags).toEqual(['hive', 'writing'])
    expect(post.body).toBe('Hello.')
  })

  it('uses the first markdown heading and the file name fallback', () => {
    expect(parseMarkdownPost('# Heading\n\nBody', 'x.md').title).toBe('Heading')
    expect(parseMarkdownPost('Body only', 'my-post.md').title).toBe('my post')
  })
})

describe('parseWordPressXml', () => {
  it('reads published posts and skips drafts and pages', () => {
    const xml = `<?xml version="1.0"?>
      <rss xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:wp="http://wordpress.org/export/1.2/">
        <channel>
          <item>
            <title>Published</title>
            <content:encoded><![CDATA[<p>Hello <strong>there</strong>.</p>]]></content:encoded>
            <wp:status>publish</wp:status>
            <wp:post_type>post</wp:post_type>
            <category><![CDATA[Hive]]></category>
          </item>
          <item>
            <title>Draft</title>
            <content:encoded><![CDATA[<p>Hidden</p>]]></content:encoded>
            <wp:status>draft</wp:status>
            <wp:post_type>post</wp:post_type>
          </item>
          <item>
            <title>A page</title>
            <content:encoded><![CDATA[<p>Page</p>]]></content:encoded>
            <wp:status>publish</wp:status>
            <wp:post_type>page</wp:post_type>
          </item>
        </channel>
      </rss>`
    const posts = parseWordPressXml(xml)
    expect(posts).toHaveLength(1)
    expect(posts[0].title).toBe('Published')
    expect(posts[0].body).toBe('Hello **there**.')
    expect(posts[0].tags).toEqual(['Hive'])
  })
})

describe('importPostFiles', () => {
  it('accepts mixed markdown and HTML files', () => {
    const result = importPostFiles([
      { name: 'one.md', text: '# One\n\nBody one.' },
      { name: 'two.html', text: '<article><h1>Two</h1><p>Body two.</p></article>' }
    ])
    expect(result.drafts).toHaveLength(2)
    expect(result.drafts[0].title).toBe('One')
    expect(result.drafts[1].title).toBe('Two')
    expect(result.errors).toEqual([])
  })

  it('reports an unreadable XML file instead of silently dropping it', () => {
    const result = importPostFiles([{ name: 'bad.xml', text: '<not-rss></not-rss>' }])
    expect(result.drafts).toHaveLength(0)
    expect(result.skipped).toBe(1)
    expect(result.errors[0]).toContain('no published WordPress posts')
  })

  it('reads a Substack/Medium-style ZIP in the browser', () => {
    const zip = zipSync({
      'one.md': strToU8('# One\n\nBody one.'),
      'posts/two.html': strToU8('<article><h1>Two</h1><p>Body two.</p></article>'),
      'cover.png': strToU8('not really an image')
    })
    const result = importPostZip(zip)
    expect(result.drafts).toHaveLength(2)
    expect(result.drafts.map(draft => draft.title)).toEqual(['One', 'Two'])
  })
})

describe('titleFromFileName', () => {
  it('cleans separators and extensions', () => {
    expect(titleFromFileName('my-long_post.html')).toBe('my long post')
  })
})
