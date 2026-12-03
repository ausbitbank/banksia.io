import { describe, expect, it } from 'vitest'
import { normalizeCollectBody, MAX_EVENTS } from '../../deploy/analytics/collect.mjs'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const CONTEXT = {
  now: NOW,
  secret: 'test-salt',
  ip: '203.0.113.10',
  ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
  host: 'banksia.io',
  country: 'au'
}

function event (overrides = {}) {
  return {
    type: 'route_view',
    path: '/@alice/hello',
    route: 'post',
    owner: 'alice',
    post: 'alice/hello',
    content_type: 'post',
    ref: 'https://twitter.com/someone/status/1',
    ...overrides
  }
}

function batch (events = [event()], overrides = {}) {
  return { session: 'sess-12345678', signed_in: true, events, ...overrides }
}

describe('analytics event collection', () => {
  it('normalises a consented route event', () => {
    const { events, rejected } = normalizeCollectBody(batch(), CONTEXT)
    expect(rejected).toEqual([])
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      ts: NOW,
      day: '2026-12-03',
      type: 'route_view',
      source: 'client',
      owner: 'alice',
      post: 'alice/hello',
      content_type: 'post',
      path: '/@alice/hello',
      route: 'post',
      ref: 'twitter.com',
      country: 'AU',
      device: 'desktop',
      browser: 'Chrome',
      session: 'sess-12345678',
      signed_in: 1
    })
    expect(events[0].visitor).toHaveLength(24)
  })

  it('drops invalid event types and paths but keeps valid siblings', () => {
    const { events, rejected } = normalizeCollectBody(batch([
      event({ type: 'not_a_type' }),
      event({ path: '/bad path with spaces' }),
      event({ path: '/@alice/ok' })
    ]), CONTEXT)
    expect(rejected).toEqual(['type', 'path'])
    expect(events).toHaveLength(1)
    expect(events[0].path).toBe('/@alice/ok')
  })

  it('clears invalid owner and content references without dropping the event', () => {
    const { events } = normalizeCollectBody(batch([
      event({ owner: 'not an account', post: 'not a ref', product: 'bad' })
    ]), CONTEXT)
    expect(events[0]).toMatchObject({ owner: '', post: '', product: '' })
  })

  it('labels direct and internal referrers and caps the batch', () => {
    const many = Array.from({ length: MAX_EVENTS + 10 }, () => event())
    const { events } = normalizeCollectBody(batch([
      event({ ref: '' }),
      event({ ref: 'https://banksia.io/@bob' })
    ]), CONTEXT)
    expect(events[0].ref).toBe('direct')
    expect(events[1].ref).toBe('internal')
    expect(normalizeCollectBody(batch(many), CONTEXT).events).toHaveLength(MAX_EVENTS)
  })

  it('rejects a non-object body', () => {
    expect(normalizeCollectBody(null, CONTEXT)).toEqual({ events: [], rejected: ['body'] })
    expect(normalizeCollectBody([], CONTEXT)).toEqual({ events: [], rejected: ['body'] })
  })
})
