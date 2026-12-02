import { describe, expect, it } from 'vitest'
import {
  BLOCKED_LINK_DOMAINS,
  blockedDomainForUrl,
  decodeObfuscatedText,
  findBlockedLinks,
  hiveBlogImpersonation,
  isBlockedHostname,
  normalizeBlockedDomain,
  normalizeBlockedDomains
} from '../../src/services/blockedLinks'

describe('blocked phishing links', () => {
  it('ships the active campaign domains by default', () => {
    expect(BLOCKED_LINK_DOMAINS).toEqual(
      expect.arrayContaining(['claim-hive.blog', 'get-hive.blog'])
    )
  })

  it('normalizes configured domains without scheme, wildcard, path, port or trailing dot', () => {
    expect(normalizeBlockedDomain('https://foo.claim-hive.blog/path?x=1')).toBe('foo.claim-hive.blog')
    expect(normalizeBlockedDomain('*.claim-hive.blog')).toBe('claim-hive.blog')
    expect(normalizeBlockedDomain(' CLAIM-HIVE.BLOG. ')).toBe('claim-hive.blog')
    expect(normalizeBlockedDomain('claim-hive.blog:8080')).toBe('claim-hive.blog')
    expect(normalizeBlockedDomain('not a domain')).toBe('')
    expect(normalizeBlockedDomains(['claim-hive.blog', 'CLAIM-HIVE.BLOG', 'bad domain']))
      .toEqual(['claim-hive.blog'])
  })

  it('matches the apex and every rotating subdomain, but not lookalikes', () => {
    for (const [host, domain] of [
      ['claim-hive.blog', 'claim-hive.blog'],
      ['login.claim-hive.blog', 'claim-hive.blog'],
      ['wallet.login.claim-hive.blog', 'claim-hive.blog'],
      ['CLAIM-HIVE.BLOG', 'claim-hive.blog'],
      ['get-hive.blog', 'get-hive.blog'],
      ['login.get-hive.blog', 'get-hive.blog'],
      ['wallet.login.get-hive.blog', 'get-hive.blog']
    ]) {
      expect(isBlockedHostname(host)).toBe(domain)
    }
    for (const host of [
      'notclaim-hive.blog',
      'claim-hive.blogger.com',
      'claim-hive.example.com',
      'notget-hive.blog',
      'get-hive.blogger.com',
      'get-hive.example.com',
      'example.com'
    ]) {
      expect(isBlockedHostname(host)).toBe('')
    }
  })

  it('finds links in markdown, HTML, plain text and lightly obfuscated references', () => {
    const bodies = [
      '[Verify your wallet](https://login.claim-hive.blog/verify)',
      '<a href="https://claim-hive.blog">claim</a>',
      'Visit wallet.claim-hive.blog now',
      'https://claim-hive[.]blog/claim',
      'https://claim-hive&#46;blog/claim',
      'https://claim-hive.\u200Bblog/claim',
      'https://claim-hive%2Eblog/claim',
      'https://claim-hive。blog/claim',
      'ｈｔｔｐｓ：／／ｃｌａｉｍ－ｈｉｖｅ．ｂｌｏｇ/claim',
      '[Verify your wallet](https://login.get-hive.blog/verify)',
      'Visit get-hive[.]blog now'
    ]
    for (const body of bodies) {
      const hits = findBlockedLinks(body)
      expect(hits[0]).toMatchObject({ domain: expect.stringMatching(/^(?:claim|get)-hive\.blog$/) })
    }
  })

  it('keeps the matched subdomain for the moderation notice', () => {
    expect(findBlockedLinks('https://wallet.login.claim-hive.blog/claim')[0])
      .toMatchObject({ domain: 'claim-hive.blog', host: 'wallet.login.claim-hive.blog' })
    expect(findBlockedLinks('https://wallet.login.get-hive.blog/claim')[0])
      .toMatchObject({ domain: 'get-hive.blog', host: 'wallet.login.get-hive.blog' })
  })

  it('ignores empty text and explicitly empty domain lists', () => {
    expect(findBlockedLinks('')).toEqual([])
    expect(findBlockedLinks(null)).toEqual([])
    expect(findBlockedLinks('https://claim-hive.blog', [])).toEqual([])
  })

  it('decodes entity, percent, unicode and bracket obfuscation for matching', () => {
    expect(decodeObfuscatedText('claim-hive&#46;blog')).toBe('claim-hive.blog')
    expect(decodeObfuscatedText('claim-hive[.]blog')).toBe('claim-hive.blog')
    expect(decodeObfuscatedText('claim-hive.\u200Bblog')).toBe('claim-hive.blog')
    expect(decodeObfuscatedText('claim-hive%2Eblog')).toBe('claim-hive.blog')
    expect(decodeObfuscatedText('claim-hive%E3%80%82blog')).toBe('claim-hive.blog')
    expect(decodeObfuscatedText('claim-hive。blog')).toBe('claim-hive.blog')
    expect(decodeObfuscatedText('ｃｌａｉｍ－ｈｉｖｅ．ｂｌｏｇ')).toBe('claim-hive.blog')
  })

  it('resolves absolute, protocol-relative and relative link targets', () => {
    expect(blockedDomainForUrl('https://login.claim-hive.blog/verify')).toBe('claim-hive.blog')
    expect(blockedDomainForUrl('https://get-hive.blog/verify')).toBe('get-hive.blog')
    expect(blockedDomainForUrl('//claim-hive.blog/verify')).toBe('claim-hive.blog')
    expect(blockedDomainForUrl('claim-hive.blog/verify')).toBe('claim-hive.blog')
    expect(blockedDomainForUrl('https://example.com/verify')).toBe('')
    expect(blockedDomainForUrl('')).toBe('')
  })
})

describe('hive.blog link impersonation', () => {
  const base = 'https://banksia.io'

  it('flags text that names hive.blog while the link opens another host', () => {
    expect(hiveBlogImpersonation('https://hive.blog.evil.example/', 'hive.blog', base))
      .toBe('hive.blog.evil.example')
    expect(hiveBlogImpersonation('https://banksia.io.evil.example/', 'Visit hive.blog', base))
      .toBe('banksia.io.evil.example')
    expect(hiveBlogImpersonation('https://evil.example/hive.blog', 'HIVE.BLOG', base))
      .toBe('evil.example')
    expect(hiveBlogImpersonation('https://evil.example/x', 'hive[.]blog', base))
      .toBe('evil.example')
    expect(hiveBlogImpersonation('//evil.example/x', 'hive.blog', base))
      .toBe('evil.example')
  })

  it('leaves honest, internal and non-http links alone', () => {
    expect(hiveBlogImpersonation('https://hive.blog/@alice', 'hive.blog', base)).toBe('')
    expect(hiveBlogImpersonation('https://www.hive.blog/@alice', 'hive.blog', base)).toBe('')
    expect(hiveBlogImpersonation('/@alice', 'hive.blog', base)).toBe('')
    expect(hiveBlogImpersonation('https://banksia.io/@alice', 'hive.blog', base)).toBe('')
    expect(hiveBlogImpersonation('https://evil.example/x', 'example.com', base)).toBe('')
    expect(hiveBlogImpersonation('mailto:hi@hive.blog', 'hive.blog', base)).toBe('')
  })
})
