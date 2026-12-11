// Custom-domain entitlement service.
//
// The service owns the claim lifecycle. It is deliberately boring: poll the
// seller's public Hive history, verify DNS, read the owner's on-chain
// declaration, and update one JSON document. Caddy and the metadata service
// consume that document; neither talks to Hive or the store directly.

import { promises as dns } from 'node:dns'
import {
  CUSTOM_DOMAIN_SELLER,
  CUSTOM_DOMAIN_STATUS
} from '../../src/config/customDomains.js'
import {
  customDomainAccess,
  customDomainClaimView,
  customDomainDnsInstructions,
  customDomainDnsMatches,
  customDomainLifecycle,
  normalizeCustomHost,
  parseCustomDomainProduct,
  parseCustomDomainProductRef
} from '../../src/services/customDomains.js'
import { isValidHiveAccountName } from '../../src/services/blog/blogHost.js'
import { readBlogSettings } from '../../src/services/blog/blogSettings.js'
import {
  applyCustomDomainPayment,
  newCustomDomainClaim,
  parseCustomDomainPaymentRow,
  refreshCustomDomainClaim,
  releaseCustomDomainClaim,
  remember
} from './lib.mjs'
import { compareDomainEntitlement } from './shadow.mjs'

export class CustomDomainServiceError extends Error {
  constructor (status, code, message) {
    super(message)
    this.name = 'CustomDomainServiceError'
    this.status = status
    this.code = code
  }
}

function normaliseAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function timeMs (value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

function rowIndex (row) {
  const index = Number(Array.isArray(row) ? row[0] : NaN)
  return Number.isInteger(index) ? index : null
}

async function mapLimit (items, limit, fn) {
  const list = Array.isArray(items) ? items : []
  if (!list.length) return []
  const results = new Array(list.length)
  let next = 0
  const workers = Array.from({ length: Math.max(1, Math.min(limit, list.length)) }, async () => {
    while (true) {
      const index = next++
      if (index >= list.length) return
      results[index] = await fn(list[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

function withTimeout (promise, timeoutMs, label) {
  if (!timeoutMs) return promise
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label + ' timed out')), timeoutMs)
    promise.then(
      value => { clearTimeout(timer); resolve(value) },
      error => { clearTimeout(timer); reject(error) }
    )
  })
}

/** Direct DNS resolver. No third-party DNS API is involved. */
export function createDnsResolver ({ timeoutMs = 5000 } = {}) {
  async function safeResolve (fn, host) {
    try {
      const value = await withTimeout(fn(host), timeoutMs, 'DNS lookup')
      return Array.isArray(value) ? value : []
    } catch {
      return []
    }
  }

  async function safeResolveTxt (host) {
    try {
      const rows = await withTimeout(dns.resolveTxt(host), timeoutMs, 'DNS TXT lookup')
      return (Array.isArray(rows) ? rows : [])
        .map(parts => (Array.isArray(parts) ? parts.join('') : String(parts || '')))
        .filter(Boolean)
    } catch {
      return []
    }
  }

  return async function resolveDns (host) {
    const name = String(host || '').trim()
    if (!name) return { cname: [], ipv4: [], ipv6: [], txt: [] }
    const [cname, ipv4, ipv6, txt] = await Promise.all([
      safeResolve(dns.resolveCname.bind(dns), name),
      safeResolve(dns.resolve4.bind(dns), name),
      safeResolve(dns.resolve6.bind(dns), name),
      safeResolveTxt('_banksia.' + name)
    ])
    return { cname, ipv4, ipv6, txt }
  }
}

function defaultLogger (level = 'info') {
  const order = { debug: 10, info: 20, warn: 30, error: 40 }
  const min = order[level] || order.info
  const emit = (name, line) => {
    if ((order[name] || 20) < min) return
    const payload = typeof line === 'string' ? { message: line } : line
    console.log(JSON.stringify({ type: 'custom-domain-' + name, at: new Date().toISOString(), ...payload }))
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
 * @param {object} options.hive createHiveClient() result
 * @param {Function} [options.resolveDns]
 * @param {object} options.config createConfig() result
 * @param {Function} [options.now]
 * @param {object} [options.logger]
 */
export function createCustomDomainService ({
  store,
  hive,
  resolveDns,
  config,
  entitlements = null,
  now = () => Date.now(),
  logger = defaultLogger(config && config.logLevel)
} = {}) {
  if (!store) throw new Error('A custom-domain store is required')
  if (!hive) throw new Error('A Hive client is required')
  if (!config) throw new Error('Custom-domain config is required')
  const lookupDns = resolveDns || createDnsResolver({ timeoutMs: config.dnsTimeoutMs })
  const entitlementsMode = config.entitlementsMode === 'shadow' || config.entitlementsMode === 'authoritative'
    ? config.entitlementsMode
    : 'off'
  const entitlementsShadowGraceMs = Number(config.entitlementsShadowGraceMs) || 0

  const productCache = new Map()
  let ticking = null

  function lifecycleOptions () {
    return {
      graceHours: config.graceHours,
      cutoffDays: config.cutoffDays,
      retainDays: config.retainDays
    }
  }

  function entitlementsEnabled () {
    return Boolean(entitlements) && entitlementsMode !== 'off'
  }

  async function fetchEntitlement (host) {
    if (!entitlementsEnabled()) return { entitlement: null, error: '' }
    try {
      const result = await entitlements.status({ kind: 'custom_domain', subject: host })
      return { entitlement: result && result.entitlement ? result.entitlement : null, error: '' }
    } catch (error) {
      if (error && error.code === 'not_found') return { entitlement: null, error: '' }
      return {
        entitlement: null,
        error: error && error.message ? error.message : 'entitlement-unavailable'
      }
    }
  }

  function shadowCandidates (state, at) {
    let skipped = 0
    const claims = Object.values(state.claims).filter(claim => {
      if (timeMs(claim.releasedAt) || !timeMs(claim.paidThrough)) {
        skipped++
        return false
      }
      if (entitlementsShadowGraceMs > 0 && at - timeMs(claim.updatedAt) < entitlementsShadowGraceMs) {
        skipped++
        return false
      }
      return true
    })
    return { claims, skipped }
  }

  /**
   * Read-only comparison. Both planes process the same seller history; this
   * records whether their money state agrees without changing a domain.
   */
  async function shadowClaims (state) {
    if (!entitlementsEnabled() || entitlementsMode !== 'shadow') return null
    const at = now()
    const { claims, skipped } = shadowCandidates(state, at)
    const report = {
      at: new Date(at).toISOString(),
      checked: 0,
      matched: 0,
      mismatched: 0,
      skipped,
      missing: 0,
      ok: true,
      error: '',
      results: []
    }
    await mapLimit(claims, 4, async claim => {
      const { entitlement, error } = await fetchEntitlement(claim.host)
      if (error) {
        report.error = error
        return
      }
      const comparison = compareDomainEntitlement(claim, entitlement, {
        now: at,
        ...lifecycleOptions()
      })
      if (comparison.skipped) {
        report.skipped++
        return
      }
      report.checked++
      if (comparison.ok) {
        report.matched++
        return
      }
      report.mismatched++
      if (comparison.reason === 'missing') report.missing++
      if (report.results.length < 100) {
        report.results.push({ subject: claim.host, ...comparison })
      }
    })
    report.ok = report.mismatched === 0 && !report.error
    state.shadow = report
    if (report.error) {
      logger.warn({ message: 'entitlement shadow read failed', error: report.error })
    } else {
      logger.info({
        message: 'entitlement shadow read',
        checked: report.checked,
        matched: report.matched,
        mismatched: report.mismatched,
        missing: report.missing,
        skipped: report.skipped
      })
    }
    return report
  }

  /**
   * Money cutover. The entitlement's paid-through and price are monotonic
   * overlays: a lagging entitlement can never shorten a domain's paid period.
   * DNS, TLS and revocation stay with this control plane until a later phase.
   */
  async function authoritativeClaims (state) {
    if (!entitlementsEnabled() || entitlementsMode !== 'authoritative') return null
    const at = now()
    const summary = {
      at: new Date(at).toISOString(),
      checked: 0,
      applied: 0,
      missing: 0,
      gateOpened: 0,
      gateBlocked: 0,
      gateErrors: 0,
      error: '',
      results: []
    }
    // Released claims are included so their entitlement gate can be closed.
    const claims = Object.values(state.claims).filter(claim =>
      timeMs(claim.paidThrough) || timeMs(claim.releasedAt)
    )
    await mapLimit(claims, 4, async claim => {
      const { entitlement, error } = await fetchEntitlement(claim.host)
      if (error) {
        summary.error = error
        return
      }
      summary.checked++
      if (!entitlement) {
        summary.missing++
        claim.entitlementSource = 'local'
        return
      }

      const released = Boolean(timeMs(claim.releasedAt))
      if (!released && timeMs(claim.paidThrough)) {
        const localPaidThrough = timeMs(claim.paidThrough)
        const entitlementPaidThrough = timeMs(entitlement.paidThrough)
        const nextPaidThrough = Math.max(localPaidThrough, entitlementPaidThrough)
        let changed = false
        if (nextPaidThrough > localPaidThrough) {
          claim.paidThrough = new Date(nextPaidThrough).toISOString()
          changed = true
        }
        const price = Number(entitlement.price)
        if (Number.isFinite(price) && price > 0 && price !== claim.price) {
          claim.price = price
          changed = true
        }
        if (changed) {
          claim.updatedAt = at
          summary.applied++
          if (summary.results.length < 100) {
            summary.results.push({
              subject: claim.host,
              paidThrough: claim.paidThrough,
              price: claim.price
            })
          }
        }
      }

      claim.entitlementSource = 'entitlement'
      claim.entitlementStatus = entitlement.status || ''
      claim.entitlementGate = entitlement.gate || ''

      const gate = released
        ? { value: 'blocked', reason: 'released' }
        : claim.dnsOk === true && !claim.onchainError && timeMs(claim.onchainSeenAt) > 0
            ? { value: 'open', reason: '' }
            : {
                value: 'blocked',
                reason: claim.dnsOk !== true ? 'dns-pending' : 'declaration-pending'
              }
      if (entitlement.gate === gate.value) {
        claim.gateSyncError = ''
        return
      }

      try {
        if (gate.value === 'open') {
          await entitlements.activate({ kind: 'custom_domain', subject: claim.host })
          summary.gateOpened++
        } else {
          await entitlements.block({
            kind: 'custom_domain',
            subject: claim.host,
            reason: gate.reason
          })
          summary.gateBlocked++
        }
        claim.entitlementGate = gate.value
        claim.gateSyncedAt = at
        claim.gateSyncError = ''
        if (summary.results.length < 100) {
          summary.results.push({ subject: claim.host, gate: gate.value, reason: gate.reason })
        }
      } catch (gateError) {
        summary.gateErrors++
        claim.gateSyncError = gateError && gateError.message ? gateError.message : 'gate-sync-failed'
        logger.warn({
          message: 'entitlement gate sync failed',
          host: claim.host,
          gate: gate.value,
          error: claim.gateSyncError
        })
      }
    })
    if (summary.error) {
      logger.warn({ message: 'entitlement authoritative read failed', error: summary.error })
    }
    return summary
  }

  async function shadowReport () {
    const state = await store.load()
    return state.shadow || null
  }

  function view (claim, at = now()) {
    const value = customDomainClaimView(claim, at, lifecycleOptions())
    if (!value) return null
    return {
      ...value,
      dns: customDomainDnsInstructions(claim.host, {
        account: claim.account,
        cnameTarget: config.cnameTarget,
        ingressIpv4: config.ingressIpv4,
        ingressIpv6: config.ingressIpv6
      })
    }
  }

  function publicConfig () {
    return {
      v: 1,
      seller: config.seller,
      product: config.productRef,
      products: [
        { id: 'monthly', label: 'Monthly', product: config.productRef, oneTime: false },
        { id: 'annual', label: 'Annual', product: config.annualProductRef, oneTime: true }
      ],
      cnameTarget: config.cnameTarget,
      ingressIpv4: config.ingressIpv4,
      ingressIpv6: config.ingressIpv6,
      recurrenceHours: config.recurrenceHours,
      executions: config.executions,
      graceHours: config.graceHours,
      cutoffDays: config.cutoffDays,
      retainDays: config.retainDays,
      maxHostsPerAccount: config.maxHostsPerAccount,
      entitlements: {
        mode: entitlementsMode
      }
    }
  }

  async function loadProduct (productRef = config.productRef, { force = false } = {}) {
    const refKey = String(productRef || config.productRef).toLowerCase()
    const at = now()
    const cached = productCache.get(refKey)
    if (!force && cached && at < cached.until) return cached.value
    const ref = parseCustomDomainProductRef(refKey)
    if (!ref) {
      productCache.set(refKey, { value: null, until: at + config.productTtlMs })
      return null
    }
    try {
      const post = await hive.fetchPost(ref.author, ref.permlink)
      const plan = parseCustomDomainProduct(post)
      const value = plan && plan.author === config.seller ? plan : null
      if (!value) logger.warn({ message: 'custom-domain product is missing or invalid', product: refKey })
      productCache.set(refKey, { value, until: at + config.productTtlMs })
      return value
    } catch (error) {
      logger.warn({ message: 'custom-domain product read failed', product: refKey, error: error && error.message })
      productCache.set(refKey, { value: null, until: at + Math.min(config.productTtlMs, 60_000) })
      return null
    }
  }

  async function checkDns (host, account) {
    try {
      const answer = await lookupDns(host)
      const match = customDomainDnsMatches(answer, {
        account,
        cnameTarget: config.cnameTarget,
        ingressIpv4: config.ingressIpv4,
        ingressIpv6: config.ingressIpv6
      })
      return {
        cname: answer.cname || [],
        ipv4: answer.ipv4 || [],
        ipv6: answer.ipv6 || [],
        txt: answer.txt || [],
        ...match,
        error: match.ok
          ? ''
          : match.routeOk
            ? 'The _banksia TXT record does not prove this Hive account owns the hostname'
            : 'DNS does not point at the Banksia custom-domain ingress'
      }
    } catch (error) {
      return {
        cname: [],
        ipv4: [],
        ipv6: [],
        txt: [],
        ok: false,
        routeOk: false,
        txtOk: false,
        cnameOk: false,
        ipv4Ok: false,
        ipv6Ok: false,
        error: error && error.message ? error.message : 'DNS lookup failed'
      }
    }
  }

  function applyDns (claim, answer, at = now()) {
    claim.dnsOk = answer.ok === true
    claim.dnsCheckedAt = at
    claim.dnsError = answer.ok ? '' : String(answer.error || 'DNS does not point at Banksia')
    claim.updatedAt = at
  }

  async function readOnChainBlog (accountName) {
    const account = await hive.fetchAccount(accountName)
    if (!account) return null
    const read = readBlogSettings(account)
    return {
      account,
      claimed: read.claimed === true,
      customDomain: String(read.settings && read.settings.customDomain || '').toLowerCase(),
      settings: read.settings
    }
  }

  async function claim ({ host, account, product } = {}) {
    const name = normalizeCustomHost(host)
    const owner = normaliseAccount(account)
    const productRefs = [config.productRef, config.annualProductRef].filter(Boolean)
    const requestedProduct = String(product || config.productRef).trim().toLowerCase()
    if (!productRefs.includes(requestedProduct)) {
      throw new CustomDomainServiceError(400, 'invalid_product', 'Unknown custom-domain plan.')
    }
    if (!name) throw new CustomDomainServiceError(400, 'invalid_host', 'Enter a bare hostname such as blog.example.com.')
    if (!isValidHiveAccountName(owner)) {
      throw new CustomDomainServiceError(400, 'invalid_account', 'A valid Hive account is required.')
    }

    let blog
    try {
      blog = await readOnChainBlog(owner)
    } catch {
      throw new CustomDomainServiceError(502, 'chain_unavailable', 'Could not read the blog metadata from Hive. Try again in a minute.')
    }
    if (!blog) throw new CustomDomainServiceError(404, 'account_missing', 'That Hive account does not exist.')
    if (!blog.claimed) {
      throw new CustomDomainServiceError(409, 'blog_unclaimed', 'Claim the free blog before attaching a custom domain.')
    }
    if (blog.customDomain !== name) {
      throw new CustomDomainServiceError(428, 'onchain_pending', 'Save this hostname in the blog settings first, then wait for the transaction to confirm.')
    }

    const at = now()
    const dnsAnswer = await checkDns(name, owner)
    if (!dnsAnswer.ok) {
      throw new CustomDomainServiceError(
        409,
        'dns_pending',
        dnsAnswer.error || 'Add the routing record and the _banksia TXT record before claiming the hostname.'
      )
    }

    return store.mutate(async state => {
      const existing = state.claims[name]
      if (existing && existing.account !== owner && !timeMs(existing.releasedAt)) {
        throw new CustomDomainServiceError(409, 'host_taken', 'That hostname is already attached to another blog.')
      }
      const activeForAccount = Object.values(state.claims).filter(item =>
        item.account === owner && !timeMs(item.releasedAt)
      ).length
      if ((!existing || timeMs(existing.releasedAt)) && activeForAccount >= config.maxHostsPerAccount) {
        throw new CustomDomainServiceError(409, 'host_limit', 'This account has reached the custom-domain limit.')
      }

      let record = existing
      if (existing && timeMs(existing.releasedAt) && existing.account !== owner) {
        remember(state, 'host-reassigned', {
          host: name,
          from: existing.account,
          to: owner
        })
        record = null
      }
      if (!record) {
        record = newCustomDomainClaim({
          host: name,
          account: owner,
          product: requestedProduct,
          now: at
        })
        state.claims[name] = record
        remember(state, 'claim-created', { host: name, account: owner })
      } else {
        record.releasedAt = 0
        record.releaseReason = ''
        // A plan switch applies to the next payment. Reset the stored price so
        // an annual payment cannot be accepted at the old monthly price.
        if (record.product !== requestedProduct) {
          record.product = requestedProduct
          record.price = 0
        }
      }

      record.account = owner
      record.onchainSeenAt = at
      record.onchainCheckedAt = at
      record.onchainError = ''
      record.updatedAt = at
      applyDns(record, dnsAnswer, at)
      refreshCustomDomainClaim(record, { now: at, ...lifecycleOptions() })
      return view(record, at)
    })
  }

  async function verify ({ host } = {}) {
    const name = normalizeCustomHost(host)
    if (!name) throw new CustomDomainServiceError(400, 'invalid_host', 'Invalid hostname.')
    const at = now()
    const state = await store.load()
    const proposed = state.claims[name]
    if (!proposed) throw new CustomDomainServiceError(404, 'not_found', 'That hostname has not been claimed.')
    const dnsAnswer = await checkDns(name, proposed.account)
    let blog = null
    try {
      blog = await readOnChainBlog(proposed.account)
    } catch {
      blog = null
    }
    return store.mutate(async current => {
      const claim = current.claims[name]
      if (!claim) throw new CustomDomainServiceError(404, 'not_found', 'That hostname has not been claimed.')
      applyDns(claim, dnsAnswer, at)
      if (blog) {
        claim.onchainCheckedAt = at
        claim.onchainError = ''
        const onChain = String(blog.settings && blog.settings.customDomain || '').toLowerCase()
        if (onChain === claim.host) {
          claim.onchainSeenAt = at
        } else if (at - timeMs(claim.onchainSeenAt) >= config.addGraceMs) {
          // The owner cleared or replaced the declaration. Release immediately
          // once the broadcast grace window has passed; a fresh claim is not
          // released while its account_update2 is still confirming.
          releaseCustomDomainClaim(claim, { now: at, reason: 'onchain-cleared' })
          remember(current, 'claim-released', {
            host: claim.host,
            account: claim.account,
            reason: 'onchain-cleared'
          })
        }
      } else {
        claim.onchainError = 'On-chain metadata could not be read'
      }
      refreshCustomDomainClaim(claim, { now: at, ...lifecycleOptions() })
      return view(claim, at)
    })
  }

  async function status ({ host } = {}) {
    const name = normalizeCustomHost(host)
    if (!name) throw new CustomDomainServiceError(400, 'invalid_host', 'Invalid hostname.')
    const state = await store.load()
    const claim = state.claims[name]
    if (!claim) throw new CustomDomainServiceError(404, 'not_found', 'That hostname has not been claimed.')
    return view(claim)
  }

  async function list ({ account } = {}) {
    const owner = normaliseAccount(account)
    if (!isValidHiveAccountName(owner)) {
      throw new CustomDomainServiceError(400, 'invalid_account', 'A valid Hive account is required.')
    }
    const state = await store.load()
    return Object.values(state.claims)
      .filter(claim => claim.account === owner)
      .sort((a, b) => String(a.host).localeCompare(String(b.host)))
      .map(claim => view(claim))
  }

  async function ask ({ host } = {}) {
    const name = normalizeCustomHost(host)
    if (!name) return false
    const state = await store.load()
    const claim = state.claims[name]
    if (!claim || claim.dnsOk !== true) return false
    const lifecycle = customDomainLifecycle(claim, now(), lifecycleOptions())
    return customDomainAccess(lifecycle.status).tls === true
  }

  async function release ({ host, reason = 'operator' } = {}) {
    const name = normalizeCustomHost(host)
    if (!name) throw new CustomDomainServiceError(400, 'invalid_host', 'Invalid hostname.')
    const at = now()
    return store.mutate(async state => {
      const claim = state.claims[name]
      if (!claim) throw new CustomDomainServiceError(404, 'not_found', 'That hostname has not been claimed.')
      releaseCustomDomainClaim(claim, { now: at, reason })
      remember(state, 'claim-released', { host: name, account: claim.account, reason })
      return view(claim, at)
    })
  }

  function paymentHistory (state) {
    if (!state.history || typeof state.history !== 'object' || Array.isArray(state.history)) {
      state.history = { account: '', cursor: -1 }
    }
    if (state.history.account !== config.seller) {
      state.history.account = config.seller
      state.history.cursor = -1
    }
    const cursor = Number(state.history.cursor)
    state.history.cursor = Number.isInteger(cursor) && cursor >= -1 ? cursor : -1
    return state.history
  }

  function rejectPayment (state, payment, reason) {
    state.payments[payment.id] = {
      ...payment,
      rejectedAt: new Date(now()).toISOString(),
      reason
    }
    remember(state, 'payment-rejected', {
      host: payment.host,
      account: payment.payer,
      txid: payment.id,
      reason
    })
    logger.warn({ message: 'custom-domain payment rejected', id: payment.id, host: payment.host, reason })
  }

  /**
   * Scan the seller's history for new custom-domain payments.
   *
   * A one-row probe proves there is nothing new on an idle cycle. When there
   * is activity, the node returns only `transfer` and `fill_recurrent_transfer`
   * rows and the scan pages down to the stored cursor. The cursor only moves
   * past rows that need no retry, so a payment that arrives before DNS or the
   * on-chain declaration is finalised is retried instead of being lost.
   *
   * `fill_recurrent_transfer` is a virtual operation: Hive reports its `trx_id`
   * as all zeros, so `parseCustomDomainPaymentRow` derives a stable id from the
   * history index instead. That keeps every renewal distinct.
   */
  async function pollPayments (state) {
    const history = paymentHistory(state)
    const cursor = history.cursor
    const bootstrap = cursor < 0

    let probe
    try {
      probe = await hive.fetchAccountHistory(config.seller, {
        pages: 1,
        limit: 1,
        filterOperations: true
      })
    } catch (error) {
      logger.warn({ message: 'seller history probe failed', error: error && error.message })
      return { scanned: 0, applied: 0, cursor }
    }
    const newest = probe.length ? rowIndex(probe[0]) : null
    if (!probe.length || (newest !== null && newest <= cursor)) {
      return { scanned: 0, applied: 0, cursor }
    }

    // The first scan after an upgrade covers the full configured window. Later
    // scans start with a small active page, then use full pages only when the
    // backlog is deep enough to need them.
    const firstLimit = bootstrap ? config.historyLimit : config.historyActiveLimit
    const pageLimit = config.historyLimit
    let rows
    try {
      rows = await hive.fetchAccountHistory(config.seller, {
        pages: config.historyPages,
        limit: pageLimit,
        firstLimit,
        filterOperations: true
      })
    } catch (error) {
      logger.warn({ message: 'seller history read failed', error: error && error.message })
      return { scanned: 0, applied: 0, cursor }
    }

    // Confirmations are best effort: a head-block blip must not stop payments.
    let head = 0
    if (config.paymentConfirmations > 0 && rows.length) {
      try {
        head = await hive.fetchHeadBlock()
      } catch (error) {
        logger.warn({ message: 'seller head block read failed', error: error && error.message })
      }
    }

    const accounts = new Map()
    let applied = 0
    let oldest = Infinity
    let maxIndex = cursor
    let deferred = Infinity

    const defer = index => {
      deferred = Math.min(deferred, index === null ? 0 : index)
    }

    for (const row of rows) {
      const index = rowIndex(row)
      if (index !== null) {
        if (index < oldest) oldest = index
        if (index > maxIndex) maxIndex = index
        if (index <= cursor) continue
      }

      const payment = parseCustomDomainPaymentRow(row, config.seller)
      if (!payment) continue
      if (state.payments[payment.id]) continue
      if (!Number.isFinite(payment.amount) || payment.amount < config.minPrice) {
        rejectPayment(state, payment, 'below-minimum')
        continue
      }
      if (head > 0 && payment.block > 0 && head - payment.block < config.paymentConfirmations) {
        defer(index)
        continue
      }

      const plans = [config.productRef, config.annualProductRef].filter(Boolean)
      if (!plans.includes(payment.product)) {
        rejectPayment(state, payment, 'unsupported-product')
        continue
      }

      let claim = state.claims[payment.host]

      if (!claim) {
        // A payer can pay before opening /domains. Auto-create the claim only
        // when the on-chain declaration and the DNS TXT proof both name this
        // payer; otherwise one account could squat a domain it does not own.
        const dns = await checkDns(payment.host, payment.blog)
        if (!dns.ok) {
          logger.warn({ message: 'custom-domain payment waiting for DNS', host: payment.host, id: payment.id })
          defer(index)
          continue
        }
        let blog
        let chainError = false
        if (!accounts.has(payment.blog)) {
          try {
            blog = await readOnChainBlog(payment.blog)
          } catch {
            chainError = true
            blog = null
          }
          if (!chainError) accounts.set(payment.blog, blog)
        } else {
          blog = accounts.get(payment.blog)
        }
        if (chainError || !blog) {
          logger.warn({ message: 'custom-domain payment waiting for blog metadata', host: payment.host, id: payment.id })
          defer(index)
          continue
        }
        if (!blog.claimed || blog.customDomain !== payment.host) {
          // The declaration may still be confirming. Only reject once the
          // broadcast grace window has passed.
          if (now() - (payment.at || 0) < config.addGraceMs) {
            defer(index)
            continue
          }
          rejectPayment(state, payment, blog.claimed ? 'not-declared' : 'blog-unclaimed')
          continue
        }
        claim = newCustomDomainClaim({
          host: payment.host,
          account: payment.blog,
          product: payment.product,
          now: payment.at || now()
        })
        claim.onchainSeenAt = now()
        claim.onchainCheckedAt = now()
        applyDns(claim, dns, now())
        state.claims[payment.host] = claim
        remember(state, 'claim-auto-created', { host: claim.host, account: claim.account })
      }

      if (claim.account !== payment.payer) {
        rejectPayment(state, payment, 'payer-mismatch')
        continue
      }
      if (timeMs(claim.releasedAt)) {
        if (claim.releaseReason === 'onchain-cleared') {
          rejectPayment(state, payment, 'onchain-cleared')
          continue
        }
        claim.releasedAt = 0
        claim.releaseReason = ''
      }

      // Do not activate a hostname whose DNS has not reached the ingress. The
      // payment stays below the cursor and is retried; paying early must not
      // create a domain that cannot obtain a certificate.
      if (claim.dnsOk !== true) {
        const answer = await checkDns(claim.host, claim.account)
        applyDns(claim, answer, now())
      }
      if (claim.dnsOk !== true) {
        logger.warn({ message: 'custom-domain payment waiting for DNS', host: claim.host, id: payment.id })
        defer(index)
        continue
      }

      const plan = await loadProduct(payment.product)
      if (!plan) {
        logger.warn({ message: 'custom-domain payment waiting for product', host: claim.host, id: payment.id })
        defer(index)
        continue
      }

      if (claim.product !== payment.product) {
        // The memo is the plan the payer actually bought. Reset the stored
        // price so a switch cannot reuse the old plan's grandfathered price.
        claim.product = payment.product
        claim.price = 0
      }

      const result = applyCustomDomainPayment(claim, payment, plan, { now: now() })
      if (!result.ok) {
        rejectPayment(state, payment, result.reason)
        continue
      }
      state.payments[payment.id] = {
        ...payment,
        appliedAt: new Date().toISOString(),
        periods: result.periods,
        paidThrough: result.paidThrough
      }
      remember(state, 'payment-applied', {
        host: payment.host,
        account: payment.payer,
        txid: payment.id,
        amount: payment.amountLabel,
        periods: result.periods
      })
      applied++
    }

    if (deferred !== Infinity) {
      history.cursor = Math.max(cursor, deferred - 1)
    } else if (oldest !== Infinity) {
      // Reaching the previous cursor (or the start of history) means every
      // newer row in this scan was examined. Otherwise keep the cursor just
      // above the oldest fetched row so the next tick continues downwards.
      const capacity = firstLimit + (config.historyPages - 1) * pageLimit
      const complete = oldest <= cursor + 1 || rows.length < capacity
      history.cursor = complete ? Math.max(cursor, maxIndex) : Math.max(cursor, oldest - 1)
    }

    return {
      scanned: rows.length,
      applied,
      cursor: history.cursor,
      deferred: deferred !== Infinity
    }
  }

  async function refreshDns (state) {
    const at = now()
    const claims = Object.values(state.claims).filter(claim =>
      !timeMs(claim.releasedAt) && at - timeMs(claim.dnsCheckedAt) >= config.dnsIntervalMs
    )
    await mapLimit(claims, 4, async claim => {
      const answer = await checkDns(claim.host, claim.account)
      applyDns(claim, answer, now())
    })
  }

  async function syncOnChain (state) {
    const at = now()
    const claims = Object.values(state.claims).filter(claim =>
      !timeMs(claim.releasedAt) && at - timeMs(claim.onchainCheckedAt) >= config.onchainIntervalMs
    )
    if (!claims.length) return
    const names = [...new Set(claims.map(claim => claim.account))]
    let accounts
    try {
      accounts = await hive.fetchAccounts(names)
    } catch (error) {
      logger.warn({ message: 'on-chain claim sync failed', error: error && error.message })
      return
    }
    const byName = new Map(accounts.map(account => [normaliseAccount(account.name), account]))
    for (const claim of claims) {
      const account = byName.get(claim.account)
      if (!account) {
        claim.onchainError = 'Account not found'
        claim.onchainCheckedAt = at
        continue
      }
      const read = readBlogSettings(account)
      const onChain = String(read.settings && read.settings.customDomain || '').toLowerCase()
      claim.onchainCheckedAt = at
      claim.onchainError = ''
      if (onChain === claim.host) {
        claim.onchainSeenAt = at
        continue
      }
      // A fresh claim is allowed to race the account_update2 broadcast.
      if (at - timeMs(claim.onchainSeenAt) < config.addGraceMs) continue
      releaseCustomDomainClaim(claim, { now: at, reason: 'onchain-cleared' })
      remember(state, 'claim-released', {
        host: claim.host,
        account: claim.account,
        reason: 'onchain-cleared'
      })
    }
  }

  function refreshStatuses (state) {
    const at = now()
    for (const claim of Object.values(state.claims)) {
      const previous = claim.status
      refreshCustomDomainClaim(claim, { now: at, ...lifecycleOptions() })
      if (claim.status !== previous) {
        remember(state, 'status-changed', {
          host: claim.host,
          account: claim.account,
          from: previous,
          to: claim.status
        })
      }
    }
  }

  async function tick () {
    if (ticking) return ticking
    ticking = (async () => {
      const result = await store.mutate(async state => {
        const payments = await pollPayments(state)
        await refreshDns(state)
        await syncOnChain(state)
        const shadow = await shadowClaims(state)
        const authoritative = await authoritativeClaims(state)
        refreshStatuses(state)
        return {
          claims: Object.keys(state.claims).length,
          payments: payments.applied,
          scanned: payments.scanned,
          cursor: payments.cursor,
          deferred: payments.deferred === true,
          products: [config.productRef, config.annualProductRef].filter(Boolean),
          shadow,
          authoritative,
          at: new Date(now()).toISOString()
        }
      })
      logger.info({ message: 'custom-domain tick', ...result })
      return result
    })()
    try {
      return await ticking
    } finally {
      ticking = null
    }
  }

  return {
    config: publicConfig,
    loadProduct,
    claim,
    verify,
    status,
    list,
    ask,
    release,
    shadowReport,
    tick
  }
}

export { CUSTOM_DOMAIN_SELLER, CUSTOM_DOMAIN_STATUS }
