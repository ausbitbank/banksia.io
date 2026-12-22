import { describe, expect, it } from 'vitest'
import {
  LICENSE_OPTIONS,
  WIRE_STATUSES,
  buildLocalWireEntry,
  buildRepublishCommentOperation,
  buildRepublishQueueAction,
  buildSyndicationBody,
  buildSyndicationMetadata,
  compareSourceRevision,
  defaultLicenseUrl,
  extractSourceBodyFromSyndicationBody,
  extractSourceFromUrl,
  lineDiffSummary,
  parseSyndicationMetadata,
  readWireLedger,
  removeWireLedgerEntry,
  sourceUrlFor,
  summarizeWirePosts,
  syndicationContentHash,
  updateWireLedgerEntryStatus,
  upsertWireLedgerEntry,
  verifySyndicationMetadata,
  writeWireLedger
} from '../../src/services/publishing/wire'

const NOW = '2026-01-02T03:04:05.000Z'
const PUBLISHED_AT = '2025-12-25T10:00:00.000Z'
const SOURCE = {
  author: 'alice',
  permlink: 'original-post',
  url: 'https://hive.blog/@alice/original-post'
}
const SOURCE_TITLE = 'Original Post'
const SOURCE_BODY = '## Heading\n\nThis is the **original** body.\n\n- one\n- two'

function makeMetadata (overrides = {}) {
  return buildSyndicationMetadata({
    source: SOURCE,
    sourceTitle: SOURCE_TITLE,
    sourceBody: SOURCE_BODY,
    license: 'CC-BY-4.0',
    note: 'Republished with a fresh introduction.',
    publishedAt: PUBLISHED_AT,
    now: NOW,
    ...overrides
  })
}

function makePost (overrides = {}) {
  const metadata = overrides.metadata || makeMetadata()
  return {
    author: 'bob',
    permlink: 'republished-post',
    title: 'Republished: Original Post',
    body: buildSyndicationBody({ metadata, sourceBody: SOURCE_BODY }),
    json_metadata: JSON.stringify({ app: 'banksia.io', banksia: { syndication: metadata } }),
    ...overrides
  }
}

describe('Banksia Wire metadata', () => {
  it('builds version 1 provenance metadata with a canonical SHA-256 content hash', () => {
    const metadata = makeMetadata()

    expect(metadata.format).toBe('banksia-syndication')
    expect(metadata.version).toBe(1)
    expect(metadata.source).toEqual(SOURCE)
    expect(metadata.original.title).toBe(SOURCE_TITLE)
    expect(metadata.original.license).toBe('CC-BY-4.0')
    expect(metadata.original.licenseUrl).toBe('https://creativecommons.org/licenses/by/4.0/')
    expect(metadata.original.publishedAt).toBe(PUBLISHED_AT)
    expect(metadata.original.excerpt).toContain('This is the **original** body'.replace(/\*\*/g, ''))
    expect(metadata.republishedAt).toBe(NOW)
    expect(metadata.note).toBe('Republished with a fresh introduction.')
    expect(metadata.contentHash).toMatch(/^[a-f0-9]{64}$/)
    expect(metadata.contentHash).toBe(syndicationContentHash({ title: SOURCE_TITLE, body: SOURCE_BODY }))
  })

  it('normalizes whitespace and line endings before hashing', () => {
    const a = syndicationContentHash({ title: '  Original   Post ', body: 'line one\r\nline two  \r\n' })
    const b = syndicationContentHash({ title: 'Original Post', body: '\nline one\nline two\n' })
    expect(a).toBe(b)
  })

  it('keeps optional revision fields and rejects a mismatched declared source hash', () => {
    const metadata = buildSyndicationMetadata({
      source: {
        ...SOURCE,
        revisionVersion: 3,
        revisionHash: 'ABCDEF1234567890',
        contentHash: syndicationContentHash({ title: SOURCE_TITLE, body: SOURCE_BODY })
      },
      sourceTitle: SOURCE_TITLE,
      sourceBody: SOURCE_BODY,
      license: 'CC0-1.0',
      now: NOW
    })
    expect(metadata.source.revisionVersion).toBe('3')
    expect(metadata.source.revisionHash).toBe('abcdef1234567890')
    expect(metadata.source.contentHash).toBe(metadata.contentHash)
    expect(metadata.original.licenseUrl).toBe(defaultLicenseUrl('CC0-1.0'))
    expect(metadata.original.licenseUrl).toBe(LICENSE_OPTIONS.find(item => item.value === 'CC0-1.0').url)

    expect(() => buildSyndicationMetadata({
      source: { ...SOURCE, contentHash: '0'.repeat(64) },
      sourceTitle: SOURCE_TITLE,
      sourceBody: SOURCE_BODY,
      license: 'CC-BY-4.0',
      now: NOW
    })).toThrow(/contentHash/)
  })

  it('builds custom and all-rights-reserved licenses without inventing links', () => {
    const reserved = makeMetadata({ license: 'All rights reserved' })
    expect(reserved.original.licenseUrl).toBeUndefined()
    expect(reserved.original.license).toBe('All rights reserved')

    const custom = makeMetadata({ license: 'CC BY-NC 4.0', licenseUrl: 'https://example.com/license' })
    expect(custom.original.licenseUrl).toBe('https://example.com/license')

    expect(() => makeMetadata({ license: '' })).toThrow(/license/i)
    expect(() => makeMetadata({ licenseUrl: 'javascript:alert(1)' })).toThrow(/License URL/)
    expect(() => makeMetadata({ sourceBody: 42 })).toThrow(/source body/i)
    expect(() => makeMetadata({ publishedAt: 'not-a-date' })).toThrow(/publishedAt/)
  })

  it('parses metadata from raw objects, post json_metadata wrappers and JSON strings', () => {
    const metadata = makeMetadata()
    expect(parseSyndicationMetadata(metadata)).toEqual(metadata)
    expect(parseSyndicationMetadata({ banksia: { syndication: metadata } })).toEqual(metadata)
    const stringified = JSON.stringify({ app: 'banksia.io', banksia: { syndication: metadata } })
    expect(parseSyndicationMetadata(stringified)).toEqual(metadata)
    expect(parseSyndicationMetadata({ json_metadata: stringified })).toEqual(metadata)
  })

  it('strictly validates required fields, URLs, caps and unknown fields', () => {
    const metadata = makeMetadata()
    expect(parseSyndicationMetadata(null)).toBeNull()
    expect(parseSyndicationMetadata('not json')).toBeNull()
    expect(parseSyndicationMetadata({ banksia: { syndication: { ...metadata, format: 'other' } } })).toBeNull()
    expect(parseSyndicationMetadata({ banksia: { syndication: { ...metadata, version: 2 } } })).toBeNull()
    expect(parseSyndicationMetadata({ banksia: { syndication: { ...metadata, contentHash: 'not-a-hash' } } })).toBeNull()
    expect(parseSyndicationMetadata({ banksia: { syndication: { ...metadata, source: { ...metadata.source, url: 'javascript:alert(1)' } } } })).toBeNull()
    expect(parseSyndicationMetadata({
      banksia: {
        syndication: {
          ...metadata,
          source: { ...metadata.source, url: 'https://hive.blog/@mallory/other-post' }
        }
      }
    })).toBeNull()
    expect(parseSyndicationMetadata({
      banksia: { syndication: { ...metadata, original: { ...metadata.original, title: 'x'.repeat(256) } } }
    })).toBeNull()
    expect(parseSyndicationMetadata({
      banksia: { syndication: { ...metadata, note: 'x'.repeat(1001) } }
    })).toBeNull()
    expect(parseSyndicationMetadata({
      banksia: { syndication: { ...metadata, original: { ...metadata.original, licenseUrl: 'data:text/html,hi' } } }
    })).toBeNull()
    expect(parseSyndicationMetadata({
      banksia: { syndication: { ...metadata, source: { ...metadata.source, contentHash: 'f'.repeat(64) } } }
    })).toBeNull()

    const parsed = parseSyndicationMetadata({
      banksia: {
        syndication: {
          ...metadata,
          unexpected: 'ignored',
          source: { ...metadata.source, extra: 'ignored' }
        }
      }
    })
    expect(parsed).toEqual(metadata)
    expect(parsed.unexpected).toBeUndefined()
    expect(parsed.source.extra).toBeUndefined()
  })

  it('verifies matching source, detects body/title tampering and never invents hashes', () => {
    const metadata = makeMetadata()

    const ok = verifySyndicationMetadata({ metadata, sourceBody: SOURCE_BODY, sourceTitle: SOURCE_TITLE })
    expect(ok.valid).toBe(true)
    expect(ok.updated).toBe(false)
    expect(ok.errors).toEqual([])
    expect(ok.sourceHash).toBe(metadata.contentHash)

    const bodyChanged = verifySyndicationMetadata({
      metadata,
      sourceBody: SOURCE_BODY + '\n\nAn added paragraph.',
      sourceTitle: SOURCE_TITLE
    })
    expect(bodyChanged.valid).toBe(false)
    expect(bodyChanged.updated).toBe(true)
    expect(bodyChanged.sourceHash).not.toBe(metadata.contentHash)
    expect(bodyChanged.errors.join(' ')).toMatch(/no longer matches/i)

    const titleChanged = verifySyndicationMetadata({
      metadata,
      sourceBody: SOURCE_BODY,
      sourceTitle: 'Original Post Revised'
    })
    expect(titleChanged.updated).toBe(true)
    expect(titleChanged.valid).toBe(false)

    const tampered = verifySyndicationMetadata({
      metadata: { ...metadata, contentHash: 'a'.repeat(64) },
      sourceBody: SOURCE_BODY,
      sourceTitle: SOURCE_TITLE
    })
    expect(tampered.valid).toBe(false)
    expect(tampered.updated).toBe(true)

    const withoutSource = verifySyndicationMetadata({ metadata })
    expect(withoutSource.valid).toBe(true)
    expect(withoutSource.updated).toBe(false)
    expect(withoutSource.sourceHash).toBe('')

    const missingHash = verifySyndicationMetadata({
      metadata: { ...metadata, contentHash: '' },
      sourceBody: SOURCE_BODY,
      sourceTitle: SOURCE_TITLE
    })
    expect(missingHash.valid).toBe(false)
    expect(missingHash.updated).toBe(true)
    expect(missingHash.sourceHash).toMatch(/^[a-f0-9]{64}$/)
  })
})

describe('Banksia Wire source URL parsing', () => {
  it('parses hive.blog, peakd, ecency, community paths and bare references', () => {
    const expected = { author: 'alice', permlink: 'my-post' }
    expect(extractSourceFromUrl('https://hive.blog/@alice/my-post')).toEqual(expected)
    expect(extractSourceFromUrl('https://www.hive.blog/@alice/my-post/')).toEqual(expected)
    expect(extractSourceFromUrl('https://hive.blog/@alice/my-post?foo=bar#section')).toEqual(expected)
    expect(extractSourceFromUrl('https://peakd.com/@alice/my-post')).toEqual(expected)
    expect(extractSourceFromUrl('https://ecency.com/@alice/my-post')).toEqual(expected)
    expect(extractSourceFromUrl('https://hive.blog/hive-123456/@alice/my-post')).toEqual(expected)
    expect(extractSourceFromUrl('https://peakd.com/hive-123456/@alice/my-post?referrer=peakd')).toEqual(expected)
    expect(extractSourceFromUrl('@alice/my-post')).toEqual(expected)
    expect(extractSourceFromUrl('alice/my-post')).toEqual(expected)
    expect(extractSourceFromUrl('hive.blog/@alice/my-post')).toEqual(expected)
    expect(extractSourceFromUrl('https://hive.blog/@Alice/My-Post')).toEqual(expected)
    expect(sourceUrlFor('Alice', 'My-Post')).toBe('https://hive.blog/@alice/my-post')
  })

  it('rejects malformed, unsafe and incomplete URLs', () => {
    const rejected = [
      '',
      '   ',
      'https://hive.blog/',
      'https://hive.blog/@alice',
      'https://hive.blog/@alice/my-post/extra',
      'https://hive.blog/@alice/my_post',
      'https://hive.blog/@a/my-post',
      'javascript:alert(1)',
      'ftp://hive.blog/@alice/my-post',
      'https://user:pass@hive.blog/@alice/my-post',
      '//hive.blog/@alice/my-post',
      '@alice/my_post',
      'alice/my_post',
      'alice/my-post extra',
      'https://hive.blog/hive-123456/@alice/my-post/comments'
    ]
    for (const value of rejected) {
      expect(extractSourceFromUrl(value), value).toBeNull()
    }
  })
})

describe('Banksia Wire provenance body banner', () => {
  it('renders credit, source link, license link, note and hash while preserving source Markdown', () => {
    const metadata = makeMetadata()
    const body = buildSyndicationBody({ metadata, sourceBody: SOURCE_BODY })

    expect(body).toContain('Republished with provenance')
    expect(body).toContain('@alice')
    expect(body).toContain(SOURCE.url)
    expect(body).toContain('[Original Post](' + SOURCE.url + ')')
    expect(body).toContain('[CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/)')
    expect(body).toContain('Republished with a fresh introduction.')
    expect(body).toContain(metadata.contentHash)
    expect(body).toContain(SOURCE_BODY)
    expect(body).toContain('<!-- banksia-syndication:v1 source=@alice/original-post contentHash=' + metadata.contentHash + ' -->')
    expect(extractSourceBodyFromSyndicationBody(body)).toBe(SOURCE_BODY)
  })

  it('renders an unlinked license label when no license URL exists', () => {
    const metadata = makeMetadata({ license: 'All rights reserved' })
    const body = buildSyndicationBody({ metadata, sourceBody: SOURCE_BODY })
    expect(body).toContain('> License: All rights reserved')
    expect(body).not.toContain('all rights reserved](')
    expect(extractSourceBodyFromSyndicationBody(body)).toBe(SOURCE_BODY)
  })

  it('rejects invalid metadata or missing source body and leaves plain bodies untouched', () => {
    const metadata = makeMetadata()
    expect(() => buildSyndicationBody({ metadata: { ...metadata, contentHash: 'bad' }, sourceBody: SOURCE_BODY })).toThrow(/metadata/i)
    expect(() => buildSyndicationBody({ metadata, sourceBody: null })).toThrow(/body/i)
    expect(extractSourceBodyFromSyndicationBody('Just a plain post body')).toBeNull()
  })
})

describe('Banksia Wire republish operations', () => {
  it('builds a posting-authority comment operation carrying provenance metadata and options', () => {
    const metadata = makeMetadata()
    const body = buildSyndicationBody({ metadata, sourceBody: SOURCE_BODY })
    const op = buildRepublishCommentOperation({
      account: 'BanksiaUser',
      source: SOURCE,
      metadata,
      body,
      title: '  Republished: Original Post  ',
      tags: ['banksia-wire', 'Hive', 'writing'],
      community: 'hive-123456',
      beneficiaries: [{ account: 'bob', weight: 1000 }],
      permlink: 'republished-post',
      now: new Date(NOW)
    })

    expect(op[0]).toBe('comment')
    const comment = op[1]
    expect(comment.parent_author).toBe('')
    expect(comment.parent_permlink).toBe('hive-123456')
    expect(comment.author).toBe('banksiauser')
    expect(comment.permlink).toBe('republished-post')
    expect(comment.title).toBe('Republished: Original Post')
    expect(comment.body).toBe(body)

    const jsonMetadata = JSON.parse(comment.json_metadata)
    expect(jsonMetadata.app).toBe('banksia.io')
    expect(jsonMetadata.format).toBe('markdown')
    expect(jsonMetadata.tags[0]).toBe('hive-123456')
    expect(jsonMetadata.tags).toContain('banksia-wire')
    expect(jsonMetadata.banksia.syndication).toEqual(metadata)
    expect(parseSyndicationMetadata(comment.json_metadata)).toEqual(metadata)

    expect(comment.comment_options.author).toBe('banksiauser')
    expect(comment.comment_options.permlink).toBe('republished-post')
    expect(comment.comment_options.extensions).toEqual([[0, { beneficiaries: [{ account: 'bob', weight: 1000 }] }]])

    const action = buildRepublishQueueAction({
      account: 'banksiauser',
      source: SOURCE,
      metadata,
      body,
      title: 'Republished: Original Post',
      tags: ['banksia-wire', 'Hive', 'writing'],
      community: 'hive-123456',
      beneficiaries: [{ account: 'bob', weight: 1000 }],
      permlink: 'republished-post',
      now: new Date(NOW)
    })
    expect(action).toEqual(['banksiauser', 'posting', op])
    expect(action[1]).toBe('posting')
    expect(action[2][0]).toBe('comment')
  })

  it('defaults tags and permlink and rejects mismatched or invalid inputs', () => {
    const metadata = makeMetadata()
    const body = buildSyndicationBody({ metadata, sourceBody: SOURCE_BODY })
    const op = buildRepublishCommentOperation({
      account: 'alice',
      source: SOURCE,
      metadata,
      body,
      title: 'A Republish',
      now: new Date(NOW)
    })
    const comment = op[1]
    expect(comment.parent_permlink).toBe('banksia-wire')
    expect(JSON.parse(comment.json_metadata).tags).toEqual(['banksia-wire'])
    expect(comment.permlink).toMatch(/^a-republish-\d{8}t/)

    expect(() => buildRepublishCommentOperation({
      account: 'a',
      source: SOURCE,
      metadata,
      body,
      title: 'Bad account'
    })).toThrow(/account/i)

    expect(() => buildRepublishCommentOperation({
      account: 'alice',
      source: { author: 'mallory', permlink: 'other-post' },
      metadata,
      body,
      title: 'Wrong source'
    })).toThrow(/does not match/i)

    expect(() => buildRepublishCommentOperation({
      account: 'alice',
      source: SOURCE,
      metadata: { ...metadata, contentHash: 'bad' },
      body,
      title: 'Bad metadata'
    })).toThrow(/metadata/i)

    expect(() => buildRepublishCommentOperation({
      account: 'alice',
      source: SOURCE,
      metadata,
      body,
      title: 'Bad community',
      community: '!!!'
    })).toThrow(/community/i)

    expect(() => buildRepublishCommentOperation({
      account: 'alice',
      source: SOURCE,
      metadata,
      body,
      title: ''
    })).toThrow(/title/i)
  })
})

describe('Banksia Wire source revision diff', () => {
  it('computes a simple LCS line diff summary', () => {
    const diff = lineDiffSummary('a\nb\nc', 'a\nx\nc')
    expect(diff.available).toBe(true)
    expect(diff.additions).toBe(1)
    expect(diff.removals).toBe(1)
    expect(diff.unchanged).toBe(2)
    expect(diff.truncated).toBe(false)
    expect(diff.changes).toEqual([
      { type: 'remove', text: 'b' },
      { type: 'add', text: 'x' }
    ])

    const identical = lineDiffSummary('same\nlines', 'same\nlines')
    expect(identical.additions).toBe(0)
    expect(identical.removals).toBe(0)
    expect(identical.unchanged).toBe(2)
    expect(identical.changes).toEqual([])

    const added = lineDiffSummary('one\ntwo', 'one\nmiddle\ntwo')
    expect(added.additions).toBe(1)
    expect(added.removals).toBe(0)
    expect(added.changes).toEqual([{ type: 'add', text: 'middle' }])

    const capped = lineDiffSummary('old 1\nold 2\nold 3', 'new 1\nnew 2\nnew 3', { maxLines: 2 })
    expect(capped.truncated).toBe(true)
    expect(capped.removals).toBe(3)
    expect(capped.additions).toBe(3)
  })

  it('compares fresh source content against recorded metadata and marks updates', () => {
    const metadata = makeMetadata()
    const unchanged = compareSourceRevision({
      metadata,
      currentSourceBody: SOURCE_BODY,
      currentTitle: SOURCE_TITLE
    })
    expect(unchanged.valid).toBe(true)
    expect(unchanged.checked).toBe(true)
    expect(unchanged.updated).toBe(false)
    expect(unchanged.titleChanged).toBe(false)
    expect(unchanged.sourceHash).toBe(metadata.contentHash)
    expect(unchanged.errors).toEqual([])

    const changedBody = SOURCE_BODY + '\n- three'
    const changed = compareSourceRevision({
      metadata,
      currentSourceBody: changedBody,
      currentTitle: SOURCE_TITLE,
      previousSourceBody: SOURCE_BODY
    })
    expect(changed.updated).toBe(true)
    expect(changed.titleChanged).toBe(false)
    expect(changed.errors.length).toBeGreaterThan(0)
    expect(changed.summary.available).toBe(true)
    expect(changed.summary.additions).toBe(1)
    expect(changed.summary.removals).toBe(0)
    expect(changed.summary.changes).toContainEqual({ type: 'add', text: '- three' })

    const titleChanged = compareSourceRevision({
      metadata,
      currentSourceBody: SOURCE_BODY,
      currentTitle: 'A New Title'
    })
    expect(titleChanged.updated).toBe(true)
    expect(titleChanged.titleChanged).toBe(true)

    const unavailable = compareSourceRevision({ metadata })
    expect(unavailable.valid).toBe(true)
    expect(unavailable.checked).toBe(false)
    expect(unavailable.updated).toBe(false)
    expect(unavailable.errors.length).toBeGreaterThan(0)

    const invalid = compareSourceRevision({
      metadata: { ...metadata, contentHash: 'nope' },
      currentSourceBody: SOURCE_BODY
    })
    expect(invalid.valid).toBe(false)
    expect(invalid.checked).toBe(false)
    expect(invalid.updated).toBe(false)
  })

  it('uses a local wire entry source body as the previous revision without inventing revisions', () => {
    const metadata = makeMetadata()
    const entry = buildLocalWireEntry({
      account: 'alice',
      source: SOURCE,
      sourceTitle: SOURCE_TITLE,
      sourceBody: SOURCE_BODY,
      metadata,
      status: WIRE_STATUSES.PREPARED,
      now: NOW
    })
    const comparison = compareSourceRevision({
      metadata: entry,
      currentSourceBody: SOURCE_BODY + '\n- three',
      currentTitle: SOURCE_TITLE
    })
    expect(comparison.updated).toBe(true)
    expect(comparison.summary.available).toBe(true)
    expect(comparison.summary.additions).toBe(1)
    expect(comparison.summary.changes).toContainEqual({ type: 'add', text: '- three' })
  })
})

describe('Banksia Wire feed summarizer', () => {
  it('keeps only valid provenance posts and reports source updates from a current source map', () => {
    const aliceMetadata = makeMetadata()
    const bobMetadata = makeMetadata({
      source: { author: 'carol', permlink: 'carol-post' },
      sourceTitle: 'Carol Post',
      sourceBody: 'Carol body line'
    })
    const alicePost = makePost({ metadata: aliceMetadata })
    const bobPost = makePost({
      author: 'dave',
      permlink: 'dave-post',
      title: 'Republished: Carol Post',
      metadata: bobMetadata
    })
    const invalidNoMetadata = {
      author: 'erin',
      permlink: 'no-provenance',
      title: 'Plain post',
      body: 'nothing',
      json_metadata: JSON.stringify({ app: 'banksia.io' })
    }
    const invalidMetadata = {
      author: 'bob',
      permlink: 'bad-metadata',
      title: 'Tampered provenance',
      body: buildSyndicationBody({ metadata: aliceMetadata, sourceBody: SOURCE_BODY }),
      json_metadata: JSON.stringify({
        banksia: { syndication: { ...aliceMetadata, contentHash: 'bad' } }
      })
    }
    const invalidAuthor = makePost({ author: 'x', permlink: 'bad-author' })

    const all = summarizeWirePosts([alicePost, null, invalidNoMetadata, invalidMetadata, invalidAuthor, { post: bobPost }])
    expect(all).toHaveLength(2)
    expect(all.map(item => item.key)).toEqual(['bob/republished-post', 'dave/dave-post'])
    expect(all[0].metadata).toEqual(aliceMetadata)
    expect(all[0].source).toEqual(SOURCE)
    expect(all[0].license).toBe('CC-BY-4.0')
    expect(all[0].sourceBody).toBe(SOURCE_BODY)
    expect(all[0].checked).toBe(false)
    expect(all[0].updated).toBeNull()

    const checked = summarizeWirePosts([alicePost, bobPost], {
      currentSources: {
        'alice/original-post': { body: SOURCE_BODY + '\n- three', title: SOURCE_TITLE },
        'carol/carol-post': { body: 'Carol body line', title: 'Carol Post' }
      }
    })
    expect(checked).toHaveLength(2)
    expect(checked[0].checked).toBe(true)
    expect(checked[0].updated).toBe(true)
    expect(checked[0].summary.available).toBe(true)
    expect(checked[0].summary.additions).toBe(1)
    expect(checked[0].summary.changes).toContainEqual({ type: 'add', text: '- three' })
    expect(checked[1].checked).toBe(true)
    expect(checked[1].updated).toBe(false)
  })

  it('accepts source maps keyed by URL or body string and handles bodies without the preserved source', () => {
    const metadata = makeMetadata()
    const post = makePost({ metadata })

    const byUrl = summarizeWirePosts([{ ...post, body: 'A republished body without banner' }], {
      [SOURCE.url]: SOURCE_BODY + '\nChanged'
    })
    expect(byUrl).toHaveLength(1)
    expect(byUrl[0].sourceBody).toBeNull()
    expect(byUrl[0].checked).toBe(true)
    expect(byUrl[0].updated).toBe(true)
    expect(byUrl[0].summary.available).toBe(false)

    const unchanged = summarizeWirePosts([post], { sources: new Map([[SOURCE.url, SOURCE_BODY]]) })
    expect(unchanged[0].updated).toBe(false)
    expect(unchanged[0].sourceBody).toBe(SOURCE_BODY)
  })
})

describe('Banksia Wire local ledger helpers', () => {
  it('builds prepared/queued entries, keeps newest first and removes or updates by id', () => {
    const metadata = makeMetadata()
    const entry = buildLocalWireEntry({
      account: 'Alice',
      source: SOURCE,
      sourceTitle: SOURCE_TITLE,
      sourceBody: SOURCE_BODY,
      metadata,
      tags: ['banksia-wire', 'hive'],
      community: 'hive-123456',
      status: WIRE_STATUSES.PREPARED,
      now: NOW
    })
    expect(entry.account).toBe('alice')
    expect(entry.status).toBe('prepared')
    expect(entry.source).toEqual(SOURCE)
    expect(entry.title).toBe(SOURCE_TITLE)
    expect(entry.tags).toEqual(['banksia-wire', 'hive'])
    expect(entry.community).toBe('hive-123456')
    expect(entry.body).toContain('Republished with provenance')
    expect(entry.metadata).toEqual(metadata)
    expect(entry.createdAt).toBe(NOW)

    expect(() => buildLocalWireEntry({
      source: SOURCE,
      metadata: { ...metadata, contentHash: 'bad' }
    })).toThrow(/metadata/i)
    expect(() => buildLocalWireEntry({
      source: SOURCE,
      metadata,
      status: 'unknown'
    })).toThrow(/status/i)

    const other = buildLocalWireEntry({
      source: { author: 'carol', permlink: 'another-post' },
      sourceTitle: 'Another',
      sourceBody: 'Another body',
      metadata: makeMetadata({
        source: { author: 'carol', permlink: 'another-post' },
        sourceTitle: 'Another',
        sourceBody: 'Another body'
      }),
      now: NOW
    })
    const upserted = upsertWireLedgerEntry([other], entry)
    expect(upserted.map(item => item.id)).toEqual([entry.id, other.id])
    const replaced = upsertWireLedgerEntry(upserted, { ...entry, title: 'Updated title' })
    expect(replaced).toHaveLength(2)
    expect(replaced[0].title).toBe('Updated title')

    const queued = updateWireLedgerEntryStatus(replaced, entry.id, WIRE_STATUSES.QUEUED, '2026-01-03T00:00:00.000Z')
    expect(queued.find(item => item.id === entry.id).status).toBe('queued')
    expect(queued.find(item => item.id === entry.id).updatedAt).toBe('2026-01-03T00:00:00.000Z')
    expect(updateWireLedgerEntryStatus(queued, entry.id, 'bogus')).toEqual(queued)

    const removed = removeWireLedgerEntry(queued, entry.id)
    expect(removed).toHaveLength(1)
    expect(removed[0].id).toBe(other.id)
  })

  it('persists the ledger locally and discards invalid stored entries on read', () => {
    const store = new Map()
    const storage = {
      getItem (key) {
        return store.has(key) ? store.get(key) : null
      },
      setItem (key, value) {
        store.set(key, String(value))
      }
    }
    const metadata = makeMetadata()
    const entry = buildLocalWireEntry({
      account: 'alice',
      source: SOURCE,
      sourceTitle: SOURCE_TITLE,
      sourceBody: SOURCE_BODY,
      metadata,
      status: WIRE_STATUSES.QUEUED,
      now: NOW
    })
    expect(writeWireLedger(storage, [entry, { id: 'broken', status: 'prepared' }], NOW)).toBe(true)
    expect(writeWireLedger(null, [entry], NOW)).toBe(false)

    const loaded = readWireLedger(storage, NOW)
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe(entry.id)
    expect(loaded[0].status).toBe('queued')
    expect(loaded[0].metadata).toEqual(metadata)
    expect(readWireLedger(null, NOW)).toEqual([])
  })
})
