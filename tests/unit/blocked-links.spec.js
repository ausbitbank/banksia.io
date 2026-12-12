import { describe, expect, it } from 'vitest'
import {
  BLOCKED_LINK_DOMAINS,
  BLOCKED_LINK_URLS,
  blockedDomainForUrl,
  decodeObfuscatedText,
  findBlockedLinks,
  hiveBlogImpersonation,
  isBlockedHostname,
  normalizeBlockedDomain,
  normalizeBlockedDomains,
  normalizeBlockedUrl,
  normalizeBlockedUrls
} from '../../src/services/blockedLinks'

describe('blocked phishing links', () => {
  it('ships the active campaign domains and hosted pages by default', () => {
    expect(BLOCKED_LINK_DOMAINS).toEqual(
      expect.arrayContaining([
        'claim-hive.blog',
        'get-hive.blog',
        'hive-rewards.github.io',
        'hive-recovery.github.io',
        'wallet-hive.blog',
        'airdrop-blurt.blog'
      ])
    )
    expect(BLOCKED_LINK_URLS).toEqual(
      expect.arrayContaining(['linktr.ee/hive.blog'])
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

  it('normalizes a shared-host page target to host and path', () => {
    expect(normalizeBlockedUrl('https://linktr.ee/hive.blog/')).toBe('linktr.ee/hive.blog')
    expect(normalizeBlockedUrl('linktr.ee/hive.blog?ref=x#top')).toBe('linktr.ee/hive.blog')
    expect(normalizeBlockedUrl('*.linktr.ee/hive.blog')).toBe('linktr.ee/hive.blog')
    expect(normalizeBlockedUrl('linktr.ee')).toBe('')
    expect(normalizeBlockedUrl('not a url')).toBe('')
    expect(normalizeBlockedUrls(['linktr.ee/hive.blog', 'LINKTR.EE/hive.blog', 'bad']))
      .toEqual(['linktr.ee/hive.blog'])
  })

  it('matches the apex and every rotating subdomain, but not lookalikes', () => {
    for (const [host, domain] of [
      ['claim-hive.blog', 'claim-hive.blog'],
      ['login.claim-hive.blog', 'claim-hive.blog'],
      ['wallet.login.claim-hive.blog', 'claim-hive.blog'],
      ['CLAIM-HIVE.BLOG', 'claim-hive.blog'],
      ['get-hive.blog', 'get-hive.blog'],
      ['login.get-hive.blog', 'get-hive.blog'],
      ['wallet.login.get-hive.blog', 'get-hive.blog'],
      ['hive-rewards.github.io', 'hive-rewards.github.io'],
      ['portal.hive-rewards.github.io', 'hive-rewards.github.io'],
      ['wallet-hive.blog', 'wallet-hive.blog'],
      ['airdrops.wallet-hive.blog', 'wallet-hive.blog'],
      ['login.wallet-hive.blog', 'wallet-hive.blog'],
      ['hive-recovery.github.io', 'hive-recovery.github.io'],
      ['portal.hive-recovery.github.io', 'hive-recovery.github.io'],
      ['airdrop-blurt.blog', 'airdrop-blurt.blog'],
      ['login.airdrop-blurt.blog', 'airdrop-blurt.blog']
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
      'rewards.github.io',
      'not-hive-rewards.github.io',
      'hive-rewards.github.io.evil.example',
      'not-hive-recovery.github.io',
      'hive-recovery.github.io.evil.example',
      'hive-recovery.github.com',
      'notairdrop-blurt.blog',
      'airdrop-blurt.blogger.com',
      'notwallet-hive.blog',
      'wallet-hive.blogger.com',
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
    expect(findBlockedLinks('[Verify your recovery](https://hive-recovery.github.io/claim)')[0])
      .toMatchObject({ domain: 'hive-recovery.github.io', host: 'hive-recovery.github.io' })
  })

  it('keeps the matched subdomain for the moderation notice', () => {
    expect(findBlockedLinks('https://wallet.login.claim-hive.blog/claim')[0])
      .toMatchObject({ domain: 'claim-hive.blog', host: 'wallet.login.claim-hive.blog' })
    expect(findBlockedLinks('https://wallet.login.get-hive.blog/claim')[0])
      .toMatchObject({ domain: 'get-hive.blog', host: 'wallet.login.get-hive.blog' })
  })

  it('finds a single phishing page on a shared host without blocking the host', () => {
    for (const body of [
      'https://linktr.ee/hive.blog',
      'https://linktr.ee/hive.blog/',
      '[CLAIM AIRDROP](https://linktr.ee/hive.blog?ref=hive)',
      'Visit linktr.ee/hive.blog.',
      'linktr[.]ee/hive[.]blog'
    ]) {
      expect(findBlockedLinks(body)[0]).toMatchObject({
        domain: 'linktr.ee/hive.blog',
        host: expect.stringMatching(/^linktr\.ee\/hive\.blog$/)
      })
    }
    for (const body of [
      'https://linktr.ee/hive.blogger',
      'https://linktr.ee/hive.blog.evil',
      'https://linktr.ee/hive',
      'https://example.com/hive.blog',
      'https://linktr.ee/someone-else'
    ]) {
      expect(findBlockedLinks(body)).toEqual([])
    }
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
    expect(blockedDomainForUrl('https://hive-rewards.github.io/portal/')).toBe('hive-rewards.github.io')
    expect(blockedDomainForUrl('https://hive-recovery.github.io/claim/')).toBe('hive-recovery.github.io')
    expect(blockedDomainForUrl('https://airdrop-blurt.blog/hmm/limbongzzz.php')).toBe('airdrop-blurt.blog')
    expect(blockedDomainForUrl('https://linktr.ee/hive.blog')).toBe('linktr.ee/hive.blog')
    expect(blockedDomainForUrl('https://linktr.ee/hive.blog/')).toBe('linktr.ee/hive.blog')
    expect(blockedDomainForUrl('https://linktr.ee/hive.blogger')).toBe('')
    expect(blockedDomainForUrl('https://linktr.ee/someone-else')).toBe('')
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
