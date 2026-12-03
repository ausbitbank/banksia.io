import { describe, expect, it } from 'vitest'
import {
  SHARE_SERVICES,
  buildQuoteUrl,
  buildShareUrl,
  normalizeShareUrl,
  shareText
} from '../../src/utils/shareLinks'

describe('share links', () => {
  it('normalises a share URL and removes the quick-look parameter', () => {
    expect(normalizeShareUrl('https://banksia.io/@alice/hello?peek=@alice/hello&x=1#comments'))
      .toBe('https://banksia.io/@alice/hello?x=1#comments')
    expect(normalizeShareUrl('/@alice/hello', 'https://banksia.io')).toBe('https://banksia.io/@alice/hello')
    expect(normalizeShareUrl('', 'https://banksia.io')).toBe('https://banksia.io')
  })

  it('strips HTML and collapses whitespace in a headline', () => {
    expect(shareText('<b>Hello</b>\n\n  world')).toBe('Hello world')
    expect(shareText('')).toBe('')
    expect(shareText('x'.repeat(300))).toHaveLength(280)
  })

  it('encodes every share intent exactly once', () => {
    const title = 'A & B "quoted"'
    const url = 'https://banksia.io/@alice/hello?peek=@alice/hello'
    const x = buildShareUrl('x', { title, url })
    expect(x).toContain('text=' + encodeURIComponent('A & B "quoted"'))
    expect(x).toContain('url=' + encodeURIComponent('https://banksia.io/@alice/hello'))

    const reddit = buildShareUrl('reddit', { title, url })
    expect(reddit).toContain('url=' + encodeURIComponent('https://banksia.io/@alice/hello'))
    expect(reddit).toContain('title=' + encodeURIComponent('A & B "quoted"'))
    expect(reddit).not.toContain('url="')

    const facebook = buildShareUrl('facebook', { title, url })
    expect(facebook).toBe('https://www.facebook.com/sharer/sharer.php?u=' +
      encodeURIComponent('https://banksia.io/@alice/hello'))
  })

  it('builds the expected network-specific shapes', () => {
    const title = 'Hello Hive'
    const url = 'https://banksia.io/@alice/hello'

    expect(buildShareUrl('telegram', { title, url }))
      .toBe('https://t.me/share/url?url=' + encodeURIComponent(url) +
        '&text=' + encodeURIComponent(title))
    expect(buildShareUrl('linkedin', { title, url }))
      .toBe('https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url))
    expect(buildShareUrl('dbuzz', { title, url }))
      .toBe('https://d.buzz/#/intent/buzz?text=' + encodeURIComponent(title) +
        '&url=' + encodeURIComponent(url) + '&tags=' + encodeURIComponent('#hive'))
    expect(buildShareUrl('bluesky', { title, url }))
      .toBe('https://bsky.app/intent/compose?text=' +
        encodeURIComponent(title + '\n\n' + url))
    expect(buildShareUrl('mastodon', { title, url }))
      .toBe('https://mastodon.social/share?text=' +
        encodeURIComponent(title + '\n\n' + url))
  })

  it('wraps a quoted title for quote-style intents', () => {
    const url = 'https://banksia.io/@alice/hello'
    expect(buildQuoteUrl('x', { title: 'Hello Hive', url }))
      .toBe('https://x.com/intent/post?text=' + encodeURIComponent('“Hello Hive”') +
        '&url=' + encodeURIComponent(url))
    expect(buildQuoteUrl('unknown', { title: 'Hello Hive', url })).toBe('')
  })

  it('exposes a stable service list and ignores unknown services', () => {
    expect(SHARE_SERVICES.map(service => service.id)).toEqual([
      'x', 'bluesky', 'mastodon', 'telegram', 'facebook', 'reddit', 'linkedin', 'dbuzz'
    ])
    expect(buildShareUrl('myspace', { title: 'Hello', url: 'https://banksia.io' })).toBe('')
  })
})
