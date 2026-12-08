import { describe, expect, it } from 'vitest'
import {
  absoluteFeedUrl,
  accountFeedPath,
  communityFeedPath,
  tagFeedPath
} from '../../src/services/feedUrls'
import { buildOpml, opmlFilename } from '../../src/services/opml'

describe('feed URLs', () => {
  it('builds stable public paths', () => {
    expect(tagFeedPath('hive')).toBe('/tag/hive/feed.xml')
    expect(communityFeedPath('hive-123456')).toBe('/c/hive-123456/feed.xml')
    expect(accountFeedPath('@alice')).toBe('/@alice/feed.xml')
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
