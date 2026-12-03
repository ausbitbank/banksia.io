import { describe, expect, it } from 'vitest'
import {
  dayRange,
  insertEvents,
  openAnalyticsDb,
  pruneEvents,
  queryCreatorSummary,
  queryOperatorSummary
} from '../../deploy/analytics/db.mjs'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000

function event (overrides = {}) {
  return {
    ts: NOW,
    day: '2026-12-03',
    type: 'route_view',
    source: 'client',
    owner: 'alice',
    post: '',
    product: '',
    content_type: 'profile',
    path: '/@alice',
    route: 'account',
    ref: 'direct',
    country: 'AU',
    device: 'desktop',
    browser: 'Chrome',
    session: 'sess-1',
    visitor: 'visitor-1',
    signed_in: 0,
    ...overrides
  }
}

describe('analytics database', () => {
  it('summarises creator content without server or other-owner events', () => {
    const db = openAnalyticsDb(':memory:')
    insertEvents(db, [
      event({ post: 'alice/hello', content_type: 'post', path: '/@alice/hello', route: 'post' }),
      event({ post: 'alice/hello', content_type: 'post', path: '/@alice/hello', route: 'post', visitor: 'visitor-2', session: 'sess-2' }),
      event({ owner: 'bob', post: 'bob/other', content_type: 'post', path: '/@bob/other', visitor: 'visitor-3', session: 'sess-3' }),
      event({ source: 'server', type: 'server_request', owner: 'alice', post: 'alice/hello', visitor: 'visitor-4' })
    ])

    const summary = queryCreatorSummary(db, 'alice', { days: 7, now: NOW })
    expect(summary).toMatchObject({ account: 'alice', views: 2, uniques: 2, sessions: 2 })
    expect(summary.posts[0]).toEqual({ post: 'alice/hello', views: 2, uniques: 2 })
    expect(summary.series).toHaveLength(7)
    expect(summary.series.at(-1)).toEqual({ day: '2026-12-03', views: 2, uniques: 2 })
    expect(summary.pages).toEqual([])
    db.close()
  })

  it('groups products, pages, referrers, countries and devices', () => {
    const db = openAnalyticsDb(':memory:')
    insertEvents(db, [
      event({ product: 'alice/pro', content_type: 'product', path: '/pay', route: 'pay' }),
      event({ product: 'alice/pro', content_type: 'product', path: '/pay', route: 'pay', visitor: 'visitor-2', session: 'sess-2', ref: 'twitter.com', country: 'US', device: 'mobile' }),
      event({ content_type: 'blog', path: '/', route: 'blog-home', ref: 'internal', visitor: 'visitor-3', session: 'sess-3' })
    ])

    const summary = queryCreatorSummary(db, 'alice', { days: 7, now: NOW })
    expect(summary.products[0]).toEqual({ product: 'alice/pro', views: 2, uniques: 2 })
    expect(summary.pages[0]).toMatchObject({ content_type: 'blog', path: '/' })
    expect(summary.referrers[0]).toEqual({ host: 'direct', views: 1 })
    expect(summary.countries.map(row => row.country)).toEqual(expect.arrayContaining(['AU', 'US']))
    expect(summary.devices.map(row => row.device)).toEqual(expect.arrayContaining(['desktop', 'mobile']))
    db.close()
  })

  it('summarises the operator across client and server events', () => {
    const db = openAnalyticsDb(':memory:')
    insertEvents(db, [
      event({ post: 'alice/hello', content_type: 'post', route: 'post', path: '/@alice/hello' }),
      event({ post: 'alice/hello', content_type: 'post', route: 'post', path: '/@alice/hello', visitor: 'visitor-2', session: 'sess-2', signed_in: 1 }),
      event({ owner: 'bob', route: 'account', path: '/@bob', visitor: 'visitor-3', session: 'sess-3' }),
      event({ source: 'server', type: 'server_request', owner: 'alice', route: '', path: '/@alice/hello', visitor: 'visitor-4', session: '' })
    ])

    const operator = queryOperatorSummary(db, { days: 7, now: NOW })
    expect(operator).toMatchObject({ views: 3, sessions: 3, visitors: 3, serverRequests: 1, signedInViews: 1 })
    expect(operator.routes[0]).toMatchObject({ route: 'post', views: 2 })
    expect(operator.types.find(row => row.type === 'server_request')).toMatchObject({ events: 1 })
    expect(operator.owners[0]).toMatchObject({ owner: 'alice', views: 2 })
    db.close()
  })

  it('prunes old events and reports the UTC day range', () => {
    const db = openAnalyticsDb(':memory:')
    insertEvents(db, [
      event({ ts: NOW - 100 * DAY, day: '2026-08-01' }),
      event()
    ])
    pruneEvents(db, 30, NOW)
    expect(queryCreatorSummary(db, 'alice', { days: 7, now: NOW }).views).toBe(1)
    expect(dayRange(NOW, 7)).toEqual({ from: '2026-11-27', to: '2026-12-03', days: 7 })
    db.close()
  })
})
