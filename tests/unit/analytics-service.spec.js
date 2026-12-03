import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAnalyticsService, AnalyticsServiceError } from '../../deploy/analytics/service.mjs'
import { createStore } from '../../deploy/analytics/store.mjs'

const NOW = Date.parse('2026-12-02T12:00:00Z')
const PAID_THROUGH = new Date(NOW + 30 * 24 * 60 * 60 * 1000).toISOString()
const silent = { debug () {}, info () {}, warn () {}, error () {} }

let directory = ''

async function tempDir () {
  directory = await mkdtemp(join(tmpdir(), 'banksia-analytics-'))
  return directory
}

afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true })
  directory = ''
})

function line (overrides = {}) {
  return JSON.stringify({
    ts: '2026-12-02T10:00:00+00:00',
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

async function entitlementsFile (dir, accounts = ['alice']) {
  const file = join(dir, 'entitlements.json')
  const entitlements = {}
  for (const account of accounts) {
    entitlements['analytics:' + account] = {
      id: 'analytics:' + account,
      kind: 'analytics',
      subject: account,
      account,
      gate: 'open',
      price: 5,
      paidThrough: PAID_THROUGH
    }
  }
  await writeFile(file, JSON.stringify({
    version: 1,
    entitlements,
    payments: {},
    events: [],
    history: { account: '', cursor: -1 }
  }))
  return file
}

async function makeService ({ logs = [], allowAccounts = [], backfill = true, domains = null } = {}) {
  const dir = await tempDir()
  const logFile = join(dir, 'access.log')
  await writeFile(logFile, logs.join('\n') + (logs.length ? '\n' : ''))
  const dataFile = join(dir, 'analytics.json')
  const entFile = await entitlementsFile(dir)
  const domainsFile = join(dir, 'domains.json')
  if (domains) {
    await writeFile(domainsFile, JSON.stringify({ version: 1, claims: domains, payments: {}, events: [] }))
  }
  const config = {
    dataFile,
    entitlementsFile: entFile,
    domainsFile,
    logFiles: [logFile],
    allowAccounts,
    plan: 'analytics',
    retentionDays: 90,
    maxDays: 90,
    tickIntervalMs: 60_000,
    enablePoller: false,
    backfill,
    maxBytesPerTick: 2 * 1024 * 1024,
    logLevel: 'error'
  }
  const store = createStore({ file: dataFile })
  const service = createAnalyticsService({ store, config, now: () => NOW, logger: silent })
  return { dir, logFile, dataFile, store, service, config }
}

describe('analytics service', () => {
  it('ingests page loads, ignores bots and assets, and gates the summary', async () => {
    const { service } = await makeService({
      logs: [
        line(),
        line({ ip: '203.0.113.11' }),
        line({ uri: '/@bob/other' }),
        line({ class: 'bot-other' }),
        line({ uri: '/assets/app.js' })
      ]
    })

    const result = await service.tick()
    expect(result).toMatchObject({ lines: 5, applied: 3, skipped: 2 })

    const summary = await service.summary({ account: 'alice', days: 7 })
    expect(summary).toMatchObject({ account: 'alice', views: 2 })
    expect(summary.posts[0]).toEqual({ post: 'hello', views: 2 })
    expect(summary.referrers[0]).toEqual({ host: 'twitter.com', views: 2 })
    expect(summary.uniques).toBeGreaterThanOrEqual(2)

    expect(await service.status({ account: 'bob' })).toMatchObject({ entitled: false })
    await expect(service.summary({ account: 'bob', days: 7 }))
      .rejects.toBeInstanceOf(AnalyticsServiceError)
  })

  it('honours a development allowlist without an entitlement file', async () => {
    const { service, config } = await makeService({ allowAccounts: ['carol'] })
    config.entitlementsFile = join(directory, 'missing.json')
    const status = await service.status({ account: 'carol' })
    expect(status).toMatchObject({ entitled: true, source: 'allowlist' })
  })

  it('attributes a custom domain through the domain store', async () => {
    const { service } = await makeService({
      logs: [line({ host: 'blog.example.com', uri: '/p/hello' })],
      domains: {
        'blog.example.com': {
          host: 'blog.example.com',
          account: 'alice',
          dnsOk: true,
          paidThrough: PAID_THROUGH
        }
      }
    })
    const result = await service.tick()
    expect(result.applied).toBe(1)
    const summary = await service.summary({ account: 'alice', days: 7 })
    expect(summary.posts[0]).toEqual({ post: 'hello', views: 1 })
  })

  it('starts at EOF and then reads only appended lines', async () => {
    const { service, logFile } = await makeService({ logs: [line()], backfill: false })
    expect((await service.tick()).applied).toBe(0)

    await appendFile(logFile, line({ uri: '/@alice/second' }) + '\n')
    expect((await service.tick()).applied).toBe(1)
    const summary = await service.summary({ account: 'alice', days: 7 })
    expect(summary.posts[0]).toEqual({ post: 'second', views: 1 })
  })

  it('keeps a missing log file non-fatal', async () => {
    const { service, config } = await makeService({ logs: [] })
    config.logFiles = [join(directory, 'does-not-exist.log')]
    const result = await service.tick()
    expect(result.errors).toBe(1)
  })
})
