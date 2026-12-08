import { describe, expect, it } from 'vitest'
import { analyticsVisitorHash, parseAnalyticsLine } from '../../deploy/analytics/parse.mjs'

function line (overrides = {}) {
  return JSON.stringify({
    ts: '2026-12-02T10:00:00+00:00',
    ip: '203.0.113.10',
    cf_ip: '',
    class: 'browser-ua',
    host: 'banksia.io',
    method: 'GET',
    uri: '/@alice/hello',
    status: 200,
    bytes: 1200,
    rt: 0.02,
    proto: 'HTTP/2.0',
    ref: 'https://twitter.com/someone/status/1',
    ua: 'Mozilla/5.0 (X11; Linux x86_64)',
    ...overrides
  })
}

describe('analytics log parsing', () => {
  it('attributes an apex post and its referrer', () => {
    expect(parseAnalyticsLine(line())).toMatchObject({
      day: '2026-12-02',
      host: 'banksia.io',
      account: 'alice',
      post: 'hello',
      ref: 'twitter.com'
    })
  })

  it('attributes an apex account page without a post', () => {
    expect(parseAnalyticsLine(line({ uri: '/@alice/wallet' }))).toMatchObject({
      account: 'alice',
      post: ''
    })
  })

  it('attributes a blog host root and post paths', () => {
    expect(parseAnalyticsLine(line({ host: 'alice.banksia.io', uri: '/' }))).toMatchObject({
      account: 'alice',
      post: ''
    })
    expect(parseAnalyticsLine(line({ host: 'alice.banksia.io', uri: '/p/hello' }))).toMatchObject({
      account: 'alice',
      post: 'hello'
    })
    expect(parseAnalyticsLine(line({ host: 'alice.banksia.io', uri: '/@alice/hello' }))).toMatchObject({
      account: 'alice',
      post: 'alice/hello'
    })
  })

  it('uses the custom-domain resolver for a blog on its own hostname', () => {
    const parsed = parseAnalyticsLine(line({ host: 'blog.example.com', uri: '/p/hello' }), {
      resolveAccount: host => host === 'blog.example.com' ? 'alice' : ''
    })
    expect(parsed).toMatchObject({ account: 'alice', post: 'hello' })
  })

  it('drops bots, assets, API calls, errors and non-GET requests', () => {
    expect(parseAnalyticsLine(line({ class: 'bot-other' }))).toBeNull()
    expect(parseAnalyticsLine(line({ class: 'none' }))).toBeNull()
    expect(parseAnalyticsLine(line({ uri: '/assets/app.js' }))).toBeNull()
    expect(parseAnalyticsLine(line({ uri: '/api/domains/config' }))).toBeNull()
    expect(parseAnalyticsLine(line({ uri: '/sitemap.xml' }))).toBeNull()
    expect(parseAnalyticsLine(line({ status: 404 }))).toBeNull()
    expect(parseAnalyticsLine(line({ method: 'POST' }))).toBeNull()
    expect(parseAnalyticsLine('not json')).toBeNull()
  })

  it('drops a malformed percent-encoded account instead of throwing', () => {
    expect(() => parseAnalyticsLine(line({ uri: '/@%ZZ/hello' }))).not.toThrow()
    expect(parseAnalyticsLine(line({ uri: '/@%ZZ/hello' }))).toBeNull()
  })

  it('labels internal and direct referrers', () => {
    expect(parseAnalyticsLine(line({ ref: 'https://banksia.io/@bob' }))).toMatchObject({ ref: 'internal' })
    expect(parseAnalyticsLine(line({ ref: '' }))).toMatchObject({ ref: 'direct' })
  })

  it('rotates the visitor hash by day and keeps it stable within a day', () => {
    const input = { secret: 'salt', ip: '203.0.113.10', ua: 'ua', host: 'banksia.io' }
    const first = analyticsVisitorHash({ ...input, day: '2026-12-02' })
    const same = analyticsVisitorHash({ ...input, day: '2026-12-02' })
    const next = analyticsVisitorHash({ ...input, day: '2026-12-03' })
    expect(first).toBe(same)
    expect(next).not.toBe(first)
    expect(first).toHaveLength(24)
  })
})
