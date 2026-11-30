import { describe, expect, it } from 'vitest'
import {
  BLOCKED_LINK_DOMAINS,
  blockedDomainForUrl,
  decodeObfuscatedText,
  findBlockedLinks,
  isBlockedHostname,
  normalizeBlockedDomain,
  normalizeBlockedDomains
} from '../../src/services/blockedLinks'

describe('blocked phishing links', () => {
  it('ships the active campaign domain by default', () => {
    expect(BLOCKED_LINK_DOMAINS).toContain('claim-hive.blog')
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
    for (const host of [
      'claim-hive.blog',
      'login.claim-hive.blog',
      'wallet.login.claim-hive.blog',
      'CLAIM-HIVE.BLOG'
    ]) {
      expect(isBlockedHostname(host)).toBe('claim-hive.blog')
    }
    for (const host of [
      'notclaim-hive.blog',
      'claim-hive.blogger.com',
      'claim-hive.example.com',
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
      'https://claim-hive.\u200Bblog/claim'
    ]
    for (const body of bodies) {
      const hits = findBlockedLinks(body)
      expect(hits[0]).toMatchObject({ domain: 'claim-hive.blog' })
    }
  })

  it('keeps the matched subdomain for the moderation notice', () => {
    expect(findBlockedLinks('https://wallet.login.claim-hive.blog/claim')[0])
      .toMatchObject({ domain: 'claim-hive.blog', host: 'wallet.login.claim-hive.blog' })
  })

  it('ignores empty text and explicitly empty domain lists', () => {
    expect(findBlockedLinks('')).toEqual([])
    expect(findBlockedLinks(null)).toEqual([])
    expect(findBlockedLinks('https://claim-hive.blog', [])).toEqual([])
  })

  it('decodes entity and bracket obfuscation for matching', () => {
    expect(decodeObfuscatedText('claim-hive&#46;blog')).toBe('claim-hive.blog')
    expect(decodeObfuscatedText('claim-hive[.]blog')).toBe('claim-hive.blog')
    expect(decodeObfuscatedText('claim-hive.\u200Bblog')).toBe('claim-hive.blog')
  })

  it('resolves absolute, protocol-relative and relative link targets', () => {
    expect(blockedDomainForUrl('https://login.claim-hive.blog/verify')).toBe('claim-hive.blog')
    expect(blockedDomainForUrl('//claim-hive.blog/verify')).toBe('claim-hive.blog')
    expect(blockedDomainForUrl('claim-hive.blog/verify')).toBe('claim-hive.blog')
    expect(blockedDomainForUrl('https://example.com/verify')).toBe('')
    expect(blockedDomainForUrl('')).toBe('')
  })
})
