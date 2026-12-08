import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openAnalyticsDb } from '../../deploy/analytics/db.mjs'
import { createAnalyticsService, AnalyticsServiceError } from '../../deploy/analytics/service.mjs'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const silent = { debug () {}, info () {}, warn () {}, error () {} }

let directory = ''
let db = null

afterEach(async () => {
  if (db) {
    db.close()
    db = null
  }
  if (directory) await rm(directory, { recursive: true, force: true })
  directory = ''
})

async function tempDir () {
  directory = await mkdtemp(join(tmpdir(), 'banksia-analytics-'))
  return directory
}

function baseConfig (overrides = {}) {
  return {
    entitlementsFile: '',
    domainsFile: join(directory, 'domains.json'),
    logFiles: [],
    allowAccounts: ['alice'],
    plan: 'analytics',
    retentionDays: 90,
    maxDays: 90,
    backfill: false,
    maxBytesPerTick: 2 * 1024 * 1024,
    logLevel: 'error',
    ...overrides
  }
}

function makeService (config = baseConfig()) {
  db = openAnalyticsDb(':memory:')
  return createAnalyticsService({ db, config, now: () => NOW, logger: silent })
}

function body (events = [], overrides = {}) {
  return { session: 'sess-12345678', signed_in: true, events, ...overrides }
}

function routeEvent (overrides = {}) {
  return {
    type: 'route_view',
    path: '/@alice/hello',
    route: 'post',
    owner: 'alice',
    post: 'alice/hello',
    content_type: 'post',
    ref: 'https://twitter.com/x',
    ...overrides
  }
}

function logLine (overrides = {}) {
  return JSON.stringify({
    ts: '2026-12-03T10:00:00+00:00',
    ip: '203.0.113.10',
    class: 'browser-ua',
    host: 'banksia.io',
    method: 'GET',
    uri: '/@alice/hello',
    status: 200,
    ref: 'https://twitter.com/x',
    ua: 'Mozilla/5.0',
    ...overrides
  })
}

describe('analytics service', () => {
  it('collects consented events and returns a creator-scoped summary', async () => {
    await tempDir()
    const service = makeService()
    const result = await service.collect({
      body: body([routeEvent(), routeEvent({ ref: '' })]),
      ip: '203.0.113.10',
      ua: 'Mozilla/5.0 Chrome/120',
      host: 'banksia.io',
      country: 'AU'
    })
    expect(result).toEqual({ accepted: 2, rejected: 0 })

    const summary = await service.summary({ account: 'alice', days: 7 })
    expect(summary).toMatchObject({ account: 'alice', views: 2, sessions: 1, consent: 'explicit' })
    expect(summary.posts[0]).toMatchObject({ post: 'alice/hello', views: 2 })
    expect(summary.referrers.map(row => row.host)).toEqual(expect.arrayContaining(['direct', 'twitter.com']))
    expect(summary.series).toHaveLength(7)
  })

  it('rejects invalid events and gates other accounts', async () => {
    await tempDir()
    const service = makeService()
    const result = await service.collect({ body: body([routeEvent({ type: 'nope' })]) })
    expect(result).toEqual({ accepted: 0, rejected: 1 })

    expect(await service.status({ account: 'bob' })).toMatchObject({ entitled: false })
    await expect(service.summary({ account: 'bob', days: 7 }))
      .rejects.toBeInstanceOf(AnalyticsServiceError)
  })

  it('serves an operator summary across owners and routes', async () => {
    await tempDir()
    const service = makeService()
    await service.collect({
      body: body([
        routeEvent(),
        routeEvent({ path: '/@bob', route: 'account', owner: 'bob', post: '', content_type: 'profile' })
      ])
    })
    const operator = await service.operator({ days: 7 })
    expect(operator).toMatchObject({ views: 2, sessions: 1 })
    expect(operator.routes).toEqual(expect.arrayContaining([
      expect.objectContaining({ route: 'post', views: 1 }),
      expect.objectContaining({ route: 'account', views: 1 })
    ]))
    expect(operator.owners.map(row => row.owner)).toEqual(expect.arrayContaining(['alice', 'bob']))
  })

  it('keeps the nginx tail as an operator-only server baseline', async () => {
    const dir = await tempDir()
    const logFile = join(dir, 'access.log')
    await writeFile(logFile, logLine() + '\n')
    const service = makeService(baseConfig({ logFiles: [logFile], backfill: true }))

    const result = await service.tick()
    expect(result).toMatchObject({ lines: 1, inserted: 1, errors: 0 })

    const operator = await service.operator({ days: 7 })
    expect(operator.serverRequests).toBe(1)
    const summary = await service.summary({ account: 'alice', days: 7 })
    expect(summary.views).toBe(0)

    // The cursor is persisted, so a second tick reads no duplicate row.
    expect(await service.tick()).toMatchObject({ lines: 0, inserted: 0 })
  })

  it('keeps ingesting after a malformed log line instead of wedging the cursor', async () => {
    const dir = await tempDir()
    const logFile = join(dir, 'access.log')
    await writeFile(logFile, [
      logLine({ uri: '/@%ZZ/hello' }),
      logLine({ uri: '/@alice/hello' })
    ].join('\n') + '\n')
    const service = makeService(baseConfig({ logFiles: [logFile], backfill: true }))

    const result = await service.tick()
    expect(result).toMatchObject({ lines: 2, inserted: 1, skipped: 1, errors: 0 })
    expect(await service.tick()).toMatchObject({ lines: 0, inserted: 0 })
  })

  it('reads the analytics entitlement from the shared store', async () => {
    const dir = await tempDir()
    const entitlementsFile = join(dir, 'entitlements.json')
    await writeFile(entitlementsFile, JSON.stringify({
      version: 1,
      entitlements: {
        'analytics:alice': {
          id: 'analytics:alice',
          kind: 'analytics',
          subject: 'alice',
          account: 'alice',
          gate: 'open',
          price: 1,
          paidThrough: new Date(NOW + 30 * DAY).toISOString()
        }
      },
      payments: {},
      events: [],
      history: { account: '', cursor: -1 }
    }))
    const service = makeService(baseConfig({ entitlementsFile, allowAccounts: [] }))

    expect(await service.status({ account: 'alice' })).toMatchObject({
      entitled: true,
      source: 'entitlement'
    })
    expect(await service.status({ account: 'bob' })).toMatchObject({ entitled: false })
  })

  it('reports the explicit consent and price in its public config', async () => {
    await tempDir()
    const service = makeService()
    expect(await service.config()).toMatchObject({
      plan: 'analytics',
      price: '1.000 HBD',
      consent: 'explicit',
      collectPath: '/api/analytics/collect'
    })
  })
})
