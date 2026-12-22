import { describe, expect, it } from 'vitest'
import {
  mergeSharePrefill,
  queryHasShare,
  readSharedFiles,
  shareCandidateDraftInput,
  sharePrefillFromFiles,
  sharePrefillFromQuery
} from '../../src/services/shareImport'
import { createDraft } from '../../src/services/drafts'

describe('PWA share query prefill', () => {
  it('builds a prefilled candidate from title, text and URL', () => {
    expect(queryHasShare({ title: 'Hi' })).toBe(true)
    expect(queryHasShare({ import: 'shared' })).toBe(false)
    const prefill = sharePrefillFromQuery({
      title: '  Shared   title ',
      text: 'Shared body',
      url: 'https://example.com/post'
    })
    expect(prefill).toMatchObject({
      source: 'pwa-share',
      title: 'Shared title',
      body: 'Shared body\n\nhttps://example.com/post',
      sharedUrl: 'https://example.com/post'
    })
    expect(sharePrefillFromQuery({})).toBeNull()
  })

  it('does not duplicate a URL already in the text and ignores unsafe URLs', () => {
    const duplicate = sharePrefillFromQuery({
      title: 'Read this',
      text: 'Read https://example.com/post today',
      url: 'https://example.com/post'
    })
    expect(duplicate.body).toBe('Read https://example.com/post today')
    const unsafe = sharePrefillFromQuery({ title: 'Safe title', url: 'javascript:alert(1)' })
    expect(unsafe.sharedUrl).toBe('')
    expect(unsafe.body).toBe('')
    const onlyUrl = sharePrefillFromQuery({ url: 'https://www.example.com/a' })
    expect(onlyUrl.title).toBe('example.com')
    expect(onlyUrl.body).toBe('https://www.example.com/a')
  })
})

describe('shared file prefill', () => {
  it('reads Markdown, HTML, TXT and JSON files into draft candidates', () => {
    const result = sharePrefillFromFiles([
      { name: 'note.md', type: 'text/markdown', text: '# Markdown title\n\nBody **bold**' },
      { name: 'page.html', type: 'text/html', text: '<html><body><h1>HTML title</h1><p>Hello <em>world</em></p></body></html>' },
      { name: 'notes.txt', type: 'text/plain', text: 'line one\nline two' },
      { name: 'data.json', type: 'application/json', text: JSON.stringify({ title: 'JSON title', text: 'JSON body', url: 'https://example.com/data' }) }
    ])

    expect(result.errors).toEqual([])
    expect(result.items).toHaveLength(4)
    expect(result.items[0]).toMatchObject({ title: 'Markdown title', body: 'Body **bold**' })
    expect(result.items[1].title).toBe('HTML title')
    expect(result.items[1].body).toContain('Hello *world*')
    expect(result.items[2]).toMatchObject({ title: 'notes', body: 'line one\nline two' })
    expect(result.items[3]).toMatchObject({
      title: 'JSON title',
      body: 'JSON body\n\nhttps://example.com/data',
      sharedUrl: 'https://example.com/data'
    })
  })

  it('preserves a Banksia draft export as a full candidate', () => {
    const exported = JSON.stringify({
      app: 'banksia.io',
      type: 'hive-drafts',
      version: 3,
      drafts: [{
        title: 'Exported post',
        body: 'Saved body',
        tags: ['Hive', 'writing'],
        coverImage: 'https://images.hive.blog/cover.jpg'
      }]
    })
    const result = sharePrefillFromFiles([{ name: 'backup.json', type: 'application/json', text: exported }])
    expect(result.items).toHaveLength(1)
    expect(result.items[0].draft).toMatchObject({
      title: 'Exported post',
      body: 'Saved body',
      tags: ['hive', 'writing']
    })
    const input = shareCandidateDraftInput(result.items[0])
    expect(input.id).toBeUndefined()
    expect(input.owner).toBeUndefined()
    const draft = createDraft({ ...input, owner: 'alice' }, 1000)
    expect(draft).toMatchObject({
      owner: 'alice',
      title: 'Exported post',
      body: 'Saved body',
      tags: ['hive', 'writing'],
      coverImage: 'https://images.hive.blog/cover.jpg'
    })
  })

  it('reports unreadable, empty and unsupported files without throwing', () => {
    const result = sharePrefillFromFiles([
      { name: 'broken.json', type: 'application/json', text: '{nope' },
      { name: 'empty.md', type: 'text/markdown', text: '   ' },
      { name: 'sheet.csv', type: 'text/csv', text: 'a,b\n1,2' }
    ])
    expect(result.items).toEqual([])
    expect(result.errors).toEqual([
      expect.stringContaining('could not be parsed'),
      expect.stringContaining('is empty'),
      expect.stringContaining('Unsupported shared file type')
    ])
  })

  it('reads launchQueue file handles and merges query prefill ahead of files', async () => {
    const handles = [{
      getFile: async () => ({
        name: 'shared.md',
        type: 'text/markdown',
        size: 13,
        text: async () => '# From file\n\nText'
      })
    }]
    const payloads = await readSharedFiles(handles)
    expect(payloads).toEqual([{ name: 'shared.md', type: 'text/markdown', text: '# From file\n\nText' }])
    const queryPrefill = sharePrefillFromQuery({ title: 'From share', text: 'Caption' })
    const merged = mergeSharePrefill(queryPrefill, sharePrefillFromFiles(payloads))
    expect(merged.items.map(item => item.title)).toEqual(['From share', 'From file'])
    expect(mergeSharePrefill(null, sharePrefillFromFiles([]))).toBeNull()
    expect(shareCandidateDraftInput(merged.items[0])).toMatchObject({ title: 'From share', body: 'Caption' })
  })


})
