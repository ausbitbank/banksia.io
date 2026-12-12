import { describe, expect, it } from 'vitest'
import {
  absoluteFeedUrl,
  accountFeedPath,
  communityFeedPath,
  frontFeedPath,
  tagFeedPath
} from '../../src/services/feed/feedUrls'
import { buildOpml, opmlFilename } from '../../src/services/opml'
import { importOpml, followFromFeedUrl } from '../../src/services/opml'

describe('feed URLs', () => {
  it('builds stable public paths', () => {
    expect(tagFeedPath('hive')).toBe('/tag/hive/feed.xml')
    expect(communityFeedPath('hive-123456')).toBe('/c/hive-123456/feed.xml')
    expect(accountFeedPath('@alice')).toBe('/@alice/feed.xml')
    expect(frontFeedPath('json')).toBe('/front/feed.json')
    expect(tagFeedPath('hive', 'json')).toBe('/tag/hive/feed.json')
    expect(communityFeedPath('hive-123456', 'json')).toBe('/c/hive-123456/feed.json')
    expect(accountFeedPath('@alice', 'json')).toBe('/@alice/feed.json')
    expect(tagFeedPath('')).toBe('')
  })

  it('makes absolute URLs without doubling slashes', () => {
    expect(absoluteFeedUrl('/tag/hive/feed.xml', 'https://banksia.io/'))
      .toBe('https://banksia.io/tag/hive/feed.xml')
    expect(absoluteFeedUrl('https://example.test/feed.xml', 'https://banksia.io'))
      .toBe('https://example.test/feed.xml')
  })
})

describe('OPML export', () => {
  it('lists tags and communities as reader subscriptions', () => {
    const xml = buildOpml({
      state: { tags: ['hive', 'art'], communities: ['hive-123456'] },
      baseUrl: 'https://banksia.io',
      now: new Date('2026-12-08T00:00:00Z')
    })
    expect(xml).toContain('<opml version="2.0">')
    expect(xml).toContain('xmlUrl="https://banksia.io/tag/hive/feed.xml"')
    expect(xml).toContain('htmlUrl="https://banksia.io/trending/art"')
    expect(xml).toContain('xmlUrl="https://banksia.io/c/hive-123456/feed.xml"')
    expect(xml).toContain('text="#hive"')
  })

  it('stays valid when nothing is followed', () => {
    const xml = buildOpml({ state: {}, now: new Date('2026-12-08T00:00:00Z') })
    expect(xml).toContain('<body>')
    expect(xml).toContain('</opml>')
    expect(xml).not.toContain('<outline')
  })

  it('derives a dated filename', () => {
    expect(opmlFilename(new Date('2026-12-08T00:00:00Z'))).toBe('banksia-follows-2026-12-08.opml')
  })
})

describe('OPML import', () => {
  it('maps Banksia tag, community and legacy-host feeds', () => {
    expect(followFromFeedUrl('https://banksia.io/tag/hive/feed.xml')).toEqual({ type: 'tag', value: 'hive' })
    expect(followFromFeedUrl('https://banksia.io/c/hive-123456/feed.xml')).toEqual({ type: 'community', value: 'hive-123456' })
    expect(followFromFeedUrl('https://hive.ausbit.dev/tag/art/feed.json')).toEqual({ type: 'tag', value: 'art' })
    expect(followFromFeedUrl('https://example.com/tag/hive/feed.xml')).toBeNull()
    expect(followFromFeedUrl('https://banksia.io/@alice/feed.xml')).toBeNull()
  })

  it('imports a Banksia OPML export and skips foreign feeds', () => {
    const xml = `<?xml version="1.0"?>
      <opml version="2.0"><body>
        <outline text="Hive tags">
          <outline type="rss" text="#hive" xmlUrl="https://banksia.io/tag/hive/feed.xml" />
          <outline type="rss" text="#art" xmlUrl="https://banksia.io/tag/art/feed.xml" />
        </outline>
        <outline text="Hive communities">
          <outline type="rss" text="hive-123456" xmlUrl="https://banksia.io/c/hive-123456/feed.xml" />
        </outline>
        <outline text="Other" xmlUrl="https://example.com/feed.xml" />
      </body></opml>`
    const result = importOpml(xml)
    expect(result.error).toBe('')
    expect(result.state.tags).toEqual(['hive', 'art'])
    expect(result.state.communities).toEqual(['hive-123456'])
    expect(result.skipped).toBe(1)
  })

  it('rejects empty, non-OPML and follow-less files', () => {
    expect(importOpml('').error).toMatch(/empty/)
    expect(importOpml('<xml />').error).toMatch(/not an OPML/)
    expect(importOpml('<opml><body><outline text="Other" xmlUrl="https://example.com/feed.xml" /></body></opml>').error)
      .toMatch(/No Banksia/)
  })
})
