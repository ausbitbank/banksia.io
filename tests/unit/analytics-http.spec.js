import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createApiServer } from '../../deploy/analytics/server.mjs'
import { createAnalyticsService } from '../../deploy/analytics/service.mjs'
import { emptyStore } from '../../deploy/analytics/store.mjs'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const silent = { debug () {}, info () {}, warn () {}, error () {} }

let directory = ''
let server = null

afterEach(async () => {
  if (server) {
    await new Promise(resolve => server.close(resolve))
    server = null
  }
  if (directory) await rm(directory, { recursive: true, force: true })
  directory = ''
})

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

async function startServer () {
  directory = await mkdtemp(join(tmpdir(), 'banksia-analytics-http-'))
  const logFile = join(directory, 'access.log')
  await writeFile(logFile, logLine() + '\n')
  const entitlementsFile = join(directory, 'entitlements.json')
  await writeFile(entitlementsFile, JSON.stringify({
    version: 1,
    entitlements: {
      'analytics:alice': {
        id: 'analytics:alice',
        kind: 'analytics',
        subject: 'alice',
        account: 'alice',
        gate: 'open',
        price: 5,
        paidThrough: new Date(NOW + 30 * 24 * 60 * 60 * 1000).toISOString()
      }
    },
    payments: {},
    events: [],
    history: { account: '', cursor: -1 }
  }))
  const store = { ...emptyStore(), salt: 'test-salt-that-is-long-enough-for-the-store' }
  const memoryStore = {
    load: async () => store,
    save: async () => {},
    mutate: async fn => fn(store)
  }
  const config = {
    dataFile: join(directory, 'analytics.json'),
    entitlementsFile,
    domainsFile: join(directory, 'domains.json'),
    logFiles: [logFile],
    allowAccounts: [],
    plan: 'analytics',
    retentionDays: 90,
    maxDays: 90,
    tickIntervalMs: 60_000,
    enablePoller: false,
    backfill: true,
    maxBytesPerTick: 2 * 1024 * 1024,
    logLevel: 'error'
  }
  const service = createAnalyticsService({ store: memoryStore, config, now: () => NOW, logger: silent })
  const api = createApiServer({
    config: { ...config, adminToken: 'test-token' },
    service,
    logger: silent
  })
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

describe('analytics HTTP API', () => {
  it('serves health, config and entitlement status', async () => {
    const { baseUrl } = await startServer()
    expect((await getJson(baseUrl + '/health')).body).toMatchObject({
      ok: true,
      service: 'banksia-analytics'
    })
    expect((await getJson(baseUrl + '/api/analytics/config')).body).toMatchObject({
      plan: 'analytics',
      product: 'banksia-io/banksia-pro'
    })
    expect((await getJson(baseUrl + '/api/analytics/status?account=alice')).body)
      .toMatchObject({ ok: true, account: 'alice', entitled: true })
  })

  it('ingests through the admin tick and serves the gated summary', async () => {
    const { baseUrl } = await startServer()
    const denied = await getJson(baseUrl + '/api/analytics/tick', { method: 'POST' })
    expect(denied.status).toBe(403)

    const tick = await getJson(baseUrl + '/api/analytics/tick', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token' }
    })
    expect(tick.body.result).toMatchObject({ lines: 1, applied: 1 })

    const summary = await getJson(baseUrl + '/api/analytics/summary?account=alice&days=7')
    expect(summary.status).toBe(200)
    expect(summary.body.summary).toMatchObject({
      account: 'alice',
      views: 1,
      posts: [{ post: 'hello', views: 1 }]
    })

    const blocked = await getJson(baseUrl + '/api/analytics/summary?account=bob&days=7')
    expect(blocked.status).toBe(402)
    expect(blocked.body.code).toBe('plan_required')
  })
})
