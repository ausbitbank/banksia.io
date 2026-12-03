import { afterEach, describe, expect, it } from 'vitest'
import { openAnalyticsDb } from '../../deploy/analytics/db.mjs'
import { createAnalyticsService } from '../../deploy/analytics/service.mjs'
import { createApiServer } from '../../deploy/analytics/server.mjs'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const silent = { debug () {}, info () {}, warn () {}, error () {} }

let server = null
let db = null

afterEach(async () => {
  if (server) {
    await new Promise(resolve => server.close(resolve))
    server = null
  }
  if (db) {
    db.close()
    db = null
  }
})

function config () {
  return {
    adminToken: 'test-token',
    collectRateLimit: 1000,
    collectBodyLimit: 32 * 1024,
    plan: 'analytics',
    entitlementsFile: '',
    domainsFile: '/tmp/does-not-exist-domains.json',
    logFiles: [],
    allowAccounts: ['alice'],
    retentionDays: 90,
    maxDays: 90,
    backfill: false,
    maxBytesPerTick: 2 * 1024 * 1024,
    logLevel: 'error'
  }
}

async function startServer () {
  db = openAnalyticsDb(':memory:')
  const settings = config()
  const service = createAnalyticsService({ db, config: settings, now: () => NOW, logger: silent })
  const api = createApiServer({ config: settings, service, logger: silent })
  await new Promise((resolve, reject) => {
    api.once('error', reject)
    api.listen(0, '127.0.0.1', resolve)
  })
  server = api
  return { baseUrl: 'http://127.0.0.1:' + api.address().port, service }
}

async function getJson (url, options) {
  const response = await fetch(url, options)
  return { status: response.status, body: await response.json() }
}

function event () {
  return {
    type: 'route_view',
    path: '/@alice/hello',
    route: 'post',
    owner: 'alice',
    post: 'alice/hello',
    content_type: 'post',
    ref: 'https://twitter.com/x'
  }
}

describe('analytics HTTP API', () => {
  it('serves health, config and entitlement status', async () => {
    const { baseUrl } = await startServer()
    expect((await getJson(baseUrl + '/health')).body).toMatchObject({
      ok: true,
      service: 'banksia-analytics'
    })
    expect((await getJson(baseUrl + '/api/analytics/config')).body).toMatchObject({
      plan: 'analytics',
      price: '1.000 HBD',
      consent: 'explicit'
    })
    expect((await getJson(baseUrl + '/api/analytics/status?account=alice')).body)
      .toMatchObject({ ok: true, account: 'alice', entitled: true })
  })

  it('accepts a consented batch and serves the creator summary', async () => {
    const { baseUrl } = await startServer()
    const collect = await getJson(baseUrl + '/api/analytics/collect', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 Chrome/120' },
      body: JSON.stringify({ session: 'sess-12345678', signed_in: true, events: [event()] })
    })
    expect(collect.status).toBe(202)
    expect(collect.body).toMatchObject({ ok: true, accepted: 1, rejected: 0 })

    const summary = await getJson(baseUrl + '/api/analytics/summary?account=alice&days=7')
    expect(summary.status).toBe(200)
    expect(summary.body.summary).toMatchObject({ account: 'alice', views: 1, consent: 'explicit' })

    const blocked = await getJson(baseUrl + '/api/analytics/summary?account=bob&days=7')
    expect(blocked.status).toBe(402)
    expect(blocked.body.code).toBe('plan_required')
  })

  it('protects the operator summary with the admin token', async () => {
    const { baseUrl } = await startServer()
    await getJson(baseUrl + '/api/analytics/collect', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session: 'sess-12345678', events: [event()] })
    })

    expect((await getJson(baseUrl + '/api/analytics/operator?days=7')).status).toBe(403)
    const operator = await getJson(baseUrl + '/api/analytics/operator?days=7', {
      headers: { authorization: 'Bearer test-token' }
    })
    expect(operator.status).toBe(200)
    expect(operator.body.operator).toMatchObject({ views: 1, sessions: 1 })
  })

  it('rejects a malformed batch with a typed 400', async () => {
    const { baseUrl } = await startServer()
    const response = await fetch(baseUrl + '/api/analytics/collect', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json'
    })
    expect(response.status).toBe(400)
    expect((await response.json()).code).toBe('invalid_json')
  })
})
