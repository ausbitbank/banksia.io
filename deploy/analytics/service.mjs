// Analytics collection and query service.
//
// It tails the nginx JSON access logs, attributes page loads to an account and
// post, and keeps bounded daily aggregates. Reads are gated by the `analytics`
// entitlement; the collector never stores a raw IP or a cross-day identifier.

import {
  applyAnalyticsEvent,
  summariseAnalytics
} from './aggregate.mjs'
import { readNewLines } from './logs.mjs'
import { parseAnalyticsLine } from './parse.mjs'
import { ensureSalt } from './store.mjs'
import { readStore as readDomainStore } from '../custom-domains/store.mjs'
import { createEntitlementResolver } from '../entitlements/store.mjs'
import { isValidHiveAccountName } from '../../src/services/blogHost.js'

export class AnalyticsServiceError extends Error {
  constructor (status, code, message) {
    super(message)
    this.name = 'AnalyticsServiceError'
    this.status = status
    this.code = code
  }
}

function normaliseAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function requireAccount (value) {
  const account = normaliseAccount(value)
  if (!isValidHiveAccountName(account)) {
    throw new AnalyticsServiceError(400, 'invalid_account', 'A valid Hive account is required.')
  }
  return account
}

function defaultLogger (level = 'info') {
  const order = { debug: 10, info: 20, warn: 30, error: 40 }
  const min = order[level] || order.info
  const emit = (name, line) => {
    if ((order[name] || 20) < min) return
    const payload = typeof line === 'string' ? { message: line } : line
    console.log(JSON.stringify({ type: 'analytics-' + name, at: new Date().toISOString(), ...payload }))
  }
  return {
    debug: line => emit('debug', line),
    info: line => emit('info', line),
    warn: line => emit('warn', line),
    error: line => emit('error', line)
  }
}

/**
 * @param {object} options
 * @param {object} options.store createStore() result
 * @param {object} options.config createConfig() result
 * @param {Function} [options.now]
 * @param {object} [options.logger]
 * @param {Function} [options.parseLine]
 * @param {Function} [options.readLines]
 */
export function createAnalyticsService ({
  store,
  config,
  now = () => Date.now(),
  logger = defaultLogger(config && config.logLevel),
  parseLine = parseAnalyticsLine,
  readLines = readNewLines
} = {}) {
  if (!store) throw new Error('An analytics store is required')
  if (!config) throw new Error('Analytics config is required')

  const entitlementResolver = createEntitlementResolver({
    file: config.entitlementsFile,
    now,
    graceHours: 72,
    cutoffDays: 14,
    retainDays: 30
  })
  const allowAccounts = new Set(config.allowAccounts || [])
  let hostCache = { at: 0, map: new Map() }
  let ticking = null

  function configView () {
    return {
      v: 1,
      plan: config.plan,
      product: 'banksia-io/banksia-pro',
      maxDays: config.maxDays,
      retentionDays: config.retentionDays,
      uniqueMode: 'daily-hll',
      logs: config.logFiles.length
    }
  }

  async function loadCustomHosts () {
    if (now() - hostCache.at < 60_000) return hostCache.map
    try {
      const value = await readDomainStore(config.domainsFile)
      const map = new Map()
      if (value && value.claims && typeof value.claims === 'object') {
        for (const claim of Object.values(value.claims)) {
          if (!claim || claim.dnsOk !== true || claim.releasedAt) continue
          if (!claim.host || !claim.account) continue
          map.set(String(claim.host).toLowerCase(), String(claim.account).toLowerCase())
        }
      }
      hostCache = { at: now(), map }
      return map
    } catch {
      hostCache = { at: now(), map: new Map() }
      return hostCache.map
    }
  }

  async function ingest () {
    return store.mutate(async state => {
      const secret = ensureSalt(state)
      const hosts = await loadCustomHosts()
      const resolveAccount = host => hosts.get(host) || ''
      let lines = 0
      let applied = 0
      let skipped = 0
      let errors = 0

      for (const file of config.logFiles) {
        const read = await readLines(file, state.cursors[file], {
          maxBytes: config.maxBytesPerTick,
          backfill: config.backfill
        })
        if (read.error) {
          errors++
          continue
        }
        if (read.lines.length) {
          for (const line of read.lines) {
            lines++
            const event = parseLine(line, { secret, resolveAccount, now: now() })
            if (!event) {
              skipped++
              continue
            }
            if (applyAnalyticsEvent(state, event, {
              retentionDays: config.retentionDays,
              now: now()
            })) {
              applied++
            } else {
              skipped++
            }
          }
        }
        state.cursors[file] = {
          inode: read.inode,
          offset: read.offset,
          checkedAt: new Date(now()).toISOString()
        }
      }

      state.updatedAt = new Date(now()).toISOString()
      return { lines, applied, skipped, errors, files: config.logFiles.length }
    })
  }

  async function entitlementFor (account) {
    if (allowAccounts.has(account)) {
      return {
        entitled: true,
        source: 'allowlist',
        plan: config.plan,
        status: 'active',
        paidThrough: '',
        gate: 'open'
      }
    }
    try {
      const view = await entitlementResolver.resolve(config.plan, account)
      return {
        entitled: Boolean(view && view.access && view.access.enabled),
        source: 'entitlement',
        plan: config.plan,
        status: view ? view.status : 'missing',
        paidThrough: view ? view.paidThrough : '',
        gate: view ? view.gate : ''
      }
    } catch (error) {
      logger.warn({ message: 'analytics entitlement read failed', account, error: error && error.message })
      return {
        entitled: false,
        source: 'error',
        plan: config.plan,
        status: 'error',
        paidThrough: '',
        gate: ''
      }
    }
  }

  async function status ({ account } = {}) {
    const owner = requireAccount(account)
    const entitlement = await entitlementFor(owner)
    return { account: owner, ...entitlement }
  }

  async function summary ({ account, days } = {}) {
    const owner = requireAccount(account)
    const entitlement = await entitlementFor(owner)
    if (!entitlement.entitled) {
      throw new AnalyticsServiceError(
        402,
        'plan_required',
        'Banksia Pro analytics is required for this account.'
      )
    }
    const span = Math.max(1, Math.min(
      Number(config.maxDays) || 90,
      Number.isInteger(Number(days)) ? Number(days) : 30
    ))
    const state = await store.load()
    const summary = summariseAnalytics(state, owner, { days: span, now: now() })
    return { ...summary, entitlement }
  }

  async function tick () {
    if (ticking) return ticking
    ticking = (async () => {
      const result = await ingest()
      logger.info({ message: 'analytics tick', ...result })
      return result
    })()
    try {
      return await ticking
    } finally {
      ticking = null
    }
  }

  async function configStatus () {
    const state = await store.load()
    return {
      ...configView(),
      updatedAt: state.updatedAt || '',
      days: Object.keys(state.days || {}).length
    }
  }

  return {
    config: configStatus,
    configView,
    ingest,
    status,
    summary,
    tick
  }
}
