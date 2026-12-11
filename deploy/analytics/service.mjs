// First-party analytics service.
//
// Two inputs share one SQLite event table:
//   - consented client batches from POST /api/analytics/collect;
//   - the nginx access-log tail, kept as an operator-side server baseline.
//
// Creator summaries filter to client events owned by the requested account, so
// the log baseline and unrelated app traffic never inflate a creator's numbers.

import {
  ensureSalt,
  getCursor,
  insertEvents,
  pruneEvents,
  queryCreatorSummary,
  queryOperatorSummary,
  setCursor
} from './db.mjs'
import { normalizeCollectBody, MAX_EVENTS } from './collect.mjs'
import { readNewLines } from './logs.mjs'
import { parseAnalyticsLine } from './parse.mjs'
import { readStore as readDomainStore } from '../custom-domains/store.mjs'
import { createEntitlementResolver } from '../entitlements/store.mjs'
import { isValidHiveAccountName } from '../../src/services/blog/blogHost.js'

const HOUR_MS = 60 * 60 * 1000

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
 * @param {object} options.db openAnalyticsDb() result
 * @param {object} options.config createConfig() result
 * @param {Function} [options.now]
 * @param {object} [options.logger]
 * @param {Function} [options.readLines]
 * @param {Function} [options.parseLine]
 */
export function createAnalyticsService ({
  db,
  config,
  operatorAuth = null,
  now = () => Date.now(),
  logger = defaultLogger(config && config.logLevel),
  readLines = readNewLines,
  parseLine = parseAnalyticsLine
} = {}) {
  if (!db) throw new Error('An analytics database is required')
  if (!config) throw new Error('Analytics config is required')

  const entitlementResolver = config.entitlementsFile
    ? createEntitlementResolver({
        file: config.entitlementsFile,
        now,
        graceHours: 72,
        cutoffDays: 14,
        retainDays: 30
      })
    : null
  const allowAccounts = new Set(config.allowAccounts || [])
  let hostCache = { at: 0, map: new Map() }
  let ticking = null
  let salt = ''
  let lastPrune = 0

  function getSalt () {
    if (!salt) salt = ensureSalt(db)
    return salt
  }

  function maybePrune () {
    const at = now()
    if (lastPrune && at - lastPrune < HOUR_MS) return
    lastPrune = at
    pruneEvents(db, config.retentionDays, at)
  }

  function configView () {
    return {
      v: 1,
      plan: config.plan,
      product: 'banksia-io/banksia-pro',
      price: '1.000 HBD',
      maxDays: config.maxDays,
      retentionDays: config.retentionDays,
      consent: 'explicit',
      collectPath: '/api/analytics/collect',
      maxBatch: MAX_EVENTS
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

  function serverEvent (event) {
    return {
      ts: event.at,
      day: event.day,
      type: 'server_request',
      source: 'server',
      owner: event.account,
      post: event.post,
      product: '',
      content_type: '',
      path: event.path,
      route: '',
      ref: event.ref,
      country: '',
      device: '',
      browser: '',
      session: '',
      visitor: event.visitor,
      signed_in: 0,
      duration_ms: null,
      scroll_pct: null,
      meta: { host: event.host }
    }
  }

  async function ingestLogs () {
    const hosts = await loadCustomHosts()
    const resolveAccount = host => hosts.get(host) || ''
    let lines = 0
    let inserted = 0
    let skipped = 0
    let errors = 0

    for (const file of config.logFiles) {
      const read = await readLines(file, getCursor(db, file), {
        maxBytes: config.maxBytesPerTick,
        backfill: config.backfill
      })
      if (read.error) {
        errors++
        continue
      }
      const events = []
      for (const line of read.lines) {
        lines++
        let parsed
        try {
          parsed = parseLine(line, { secret: getSalt(), resolveAccount, now: now() })
        } catch (error) {
          // One malformed log line (for example a crafted URI that breaks a
          // decoder) must not abort the batch and leave the cursor stuck in a
          // loop. Count it as skipped and keep ingesting.
          errors++
          logger.warn({ message: 'analytics log line skipped', error: error && error.message })
          continue
        }
        if (!parsed) {
          skipped++
          continue
        }
        events.push(serverEvent(parsed))
      }
      inserted += insertEvents(db, events)
      setCursor(db, file, {
        inode: read.inode,
        offset: read.offset,
        checkedAt: new Date(now()).toISOString()
      })
    }

    return { lines, inserted, skipped, errors, files: config.logFiles.length }
  }

  async function collect ({ body, ip = '', ua = '', host = '', country = '' } = {}) {
    const { events, rejected } = normalizeCollectBody(body, {
      now: now(),
      secret: getSalt(),
      ip,
      ua,
      host,
      country
    })
    const accepted = insertEvents(db, events)
    maybePrune()
    return { accepted, rejected: rejected.length }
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
    if (!entitlementResolver) {
      return {
        entitled: false,
        source: 'missing',
        plan: config.plan,
        status: 'missing',
        paidThrough: '',
        gate: ''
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
        'Creator analytics is required for this account.'
      )
    }
    const span = Math.max(1, Math.min(
      Number(config.maxDays) || 90,
      Number.isInteger(Number(days)) ? Number(days) : 30
    ))
    return {
      ...queryCreatorSummary(db, owner, { days: span, now: now() }),
      consent: 'explicit',
      entitlement
    }
  }

  function operatorChallenge ({ account } = {}) {
    if (!operatorAuth) {
      throw new AnalyticsServiceError(503, 'operator_unavailable', 'Operator access is not configured.')
    }
    try {
      return operatorAuth.challenge({ account })
    } catch (error) {
      throw new AnalyticsServiceError(
        error.status || 403,
        error.code || 'operator_forbidden',
        error.message || 'The operator challenge could not be issued.'
      )
    }
  }

  async function verifyOperator ({ account, challenge, signature } = {}) {
    if (!operatorAuth) {
      throw new AnalyticsServiceError(503, 'operator_unavailable', 'Operator access is not configured.')
    }
    try {
      return await operatorAuth.verify({ account, challenge, signature })
    } catch (error) {
      throw new AnalyticsServiceError(
        error.status || 403,
        error.code || 'signature_invalid',
        error.message || 'The operator signature could not be verified.'
      )
    }
  }

  function operatorSession (token) {
    return operatorAuth ? operatorAuth.session(token) : null
  }

  async function operator ({ days } = {}) {
    const span = Math.max(1, Math.min(
      Number(config.maxDays) || 90,
      Number.isInteger(Number(days)) ? Number(days) : 30
    ))
    return queryOperatorSummary(db, { days: span, now: now() })
  }

  async function configStatus () {
    const row = db.prepare('SELECT COUNT(*) AS events, MAX(ts) AS lastTs FROM events').get()
    return {
      ...configView(),
      events: Number(row && row.events) || 0,
      lastEventAt: row && row.lastTs ? new Date(Number(row.lastTs)).toISOString() : ''
    }
  }

  async function tick () {
    if (ticking) return ticking
    ticking = (async () => {
      const result = await ingestLogs()
      maybePrune()
      logger.info({ message: 'analytics log tick', ...result })
      return result
    })()
    try {
      return await ticking
    } finally {
      ticking = null
    }
  }

  return {
    config: configStatus,
    configView,
    collect,
    status,
    summary,
    operatorChallenge,
    verifyOperator,
    operatorSession,
    operator,
    tick
  }
}
