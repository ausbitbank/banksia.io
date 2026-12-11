// Generic entitlement control-plane service.
//
// One instance owns one seller account and one store. It polls that seller's
// public Hive history, verifies HOM product payments, and keeps one entitlement
// row per paid subject. Surfaces consume the store; they never talk to Hive or
// hold a key.

import {
  ENTITLEMENT_GATE,
  ENTITLEMENT_STATUS,
  entitlementId,
  entitlementLifecycle,
  entitlementView,
  normalizeProductRef,
  parseEntitlementProduct
} from '../../src/services/entitlements.js'
import { isValidHiveAccountName } from '../../src/services/blog/blogHost.js'
import {
  applyEntitlementPayment,
  newEntitlement,
  normalizePlanSubject,
  parseEntitlementPaymentRow,
  refreshEntitlement,
  remember,
  revokeEntitlement
} from './lib.mjs'

const HOUR_MS = 60 * 60 * 1000

export class EntitlementServiceError extends Error {
  constructor (status, code, message) {
    super(message)
    this.name = 'EntitlementServiceError'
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

function defaultLogger (level = 'info') {
  const order = { debug: 10, info: 20, warn: 30, error: 40 }
  const min = order[level] || order.info
  const emit = (name, line) => {
    if ((order[name] || 20) < min) return
    const payload = typeof line === 'string' ? { message: line } : line
    console.log(JSON.stringify({ type: 'entitlement-' + name, at: new Date().toISOString(), ...payload }))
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
 * @param {object} options.config createConfig() result
 * @param {object} options.registry createPlanRegistry() result
 * @param {Function} [options.now]
 * @param {object} [options.logger]
 * @param {object} [options.hooks]
 */
export function createEntitlementService ({
  store,
  hive,
  config,
  registry,
  now = () => Date.now(),
  logger = defaultLogger(config && config.logLevel),
  hooks = {}
} = {}) {
  if (!store) throw new Error('An entitlement store is required')
  if (!hive) throw new Error('A Hive client is required')
  if (!config) throw new Error('Entitlement config is required')
  if (!registry) throw new Error('A plan registry is required')

  const productCache = new Map()
  let ticking = null

  function windowsFor (plan = {}) {
    return {
      graceHours: plan.graceHours === undefined ? config.graceHours : plan.graceHours,
      cutoffDays: plan.cutoffDays === undefined ? config.cutoffDays : plan.cutoffDays,
      retainDays: plan.retainDays === undefined ? config.retainDays : plan.retainDays
    }
  }

  function planOf (kind) {
    return registry.get(kind)
  }

  function view (entitlement, at = now()) {
    return entitlementView(entitlement, at, windowsFor(planOf(entitlement && entitlement.kind) || {}))
  }

  function publicPlans () {
    return {
      v: 1,
      seller: registry.seller,
      plans: registry.list().map(plan => ({
        kind: plan.kind,
        label: plan.label,
        description: plan.description,
        subjectType: plan.subjectType,
        products: plan.products.map(product => ({ ref: product.ref, oneTime: product.oneTime === true })),
        defaultProduct: plan.defaultProduct,
        price: plan.price,
        recurrenceHours: plan.recurrenceHours,
        graceHours: plan.graceHours,
        cutoffDays: plan.cutoffDays,
        retainDays: plan.retainDays,
        maxPerAccount: plan.maxPerAccount,
        autoCreate: plan.autoCreate !== false
      }))
    }
  }

  function requirePlan (kind) {
    const plan = planOf(kind)
    if (!plan) throw new EntitlementServiceError(404, 'unknown_plan', 'That plan is unknown or disabled.')
    return plan
  }

  function requireSubject (plan, subject) {
    const name = normalizePlanSubject(plan, subject)
    if (!name) {
      throw new EntitlementServiceError(400, 'invalid_subject', 'Enter a valid ' + plan.subjectType + ' for this plan.')
    }
    return name
  }

  function requireAccount (account) {
    const owner = normaliseAccount(account)
    if (!isValidHiveAccountName(owner)) {
      throw new EntitlementServiceError(400, 'invalid_account', 'A valid Hive account is required.')
    }
    return owner
  }

  function requireProduct (plan, product) {
    const ref = normalizeProductRef(product || plan.defaultProduct)
    if (!ref) throw new EntitlementServiceError(400, 'invalid_product', 'A valid product reference is required.')
    const match = plan.products.find(item => item.ref === ref.ref)
    if (!match) throw new EntitlementServiceError(400, 'invalid_product', 'That product does not belong to this plan.')
    return match
  }

  function isClosed (entitlement, at = now()) {
    if (!entitlement) return true
    if (timeMs(entitlement.revokedAt)) return true
    const lifecycle = entitlementLifecycle(entitlement, at, windowsFor(planOf(entitlement.kind) || {}))
    return lifecycle.status === ENTITLEMENT_STATUS.EXPIRED
  }

  async function loadProduct (ref, { force = false } = {}) {
    const parsed = normalizeProductRef(ref)
    if (!parsed) return null
    const key = parsed.ref
    const at = now()
    const cached = productCache.get(key)
    if (!force && cached && at < cached.until) return cached.value
    try {
      const post = await hive.fetchPost(parsed.author, parsed.permlink)
      const product = parseEntitlementProduct(post)
      const value = product && product.author === registry.seller && product.product === key ? product : null
      if (!value) logger.warn({ message: 'entitlement product is missing or invalid', product: key })
      productCache.set(key, { value, until: at + config.productTtlMs })
      return value
    } catch (error) {
      logger.warn({ message: 'entitlement product read failed', product: key, error: error && error.message })
      productCache.set(key, { value: null, until: at + Math.min(config.productTtlMs, 60_000) })
      return null
    }
  }

  async function claim ({ kind, subject, account, product } = {}) {
    const plan = requirePlan(kind)
    const name = requireSubject(plan, subject)
    const owner = requireAccount(account)
    if (plan.subjectType === 'account' && plan.allowGift !== true && name !== owner) {
      throw new EntitlementServiceError(400, 'subject_account_mismatch', 'The subject must be the paying account.')
    }
    const selected = requireProduct(plan, product)
    if (hooks.validateClaim) {
      await hooks.validateClaim({ plan, subject: name, account: owner })
    }
    const at = now()
    return store.mutate(async state => {
      const id = entitlementId(plan.kind, name)
      const existing = state.entitlements[id]
      if (existing && existing.account !== owner) {
        // A public claim can pre-register a subject before any money or admin
        // action. It must not let one account squat another hostname forever,
        // so an unpaid, unblocked, unrevoked claim is transferable to a new
        // account. Paid periods, admin grants and blocks stay protected.
        const transferable = !timeMs(existing.paidThrough) &&
          !timeMs(existing.revokedAt) &&
          existing.source === 'claim' &&
          existing.gate !== ENTITLEMENT_GATE.BLOCKED
        if (!isClosed(existing, at) && !transferable) {
          throw new EntitlementServiceError(409, 'subject_taken', 'That subject is already attached to another account.')
        }
        if (transferable) {
          remember(state, 'claim-reassigned', { id, from: existing.account, to: owner })
        }
        delete state.entitlements[id]
      }

      const count = Object.values(state.entitlements).filter(item =>
        item.kind === plan.kind && item.account === owner && !isClosed(item, at)
      ).length
      if (count >= (plan.maxPerAccount || 1) && !state.entitlements[id]) {
        throw new EntitlementServiceError(409, 'subject_limit', 'This account has reached the limit for that plan.')
      }

      let record = state.entitlements[id]
      if (!record) {
        record = newEntitlement({
          kind: plan.kind,
          subject: name,
          account: owner,
          product: selected.ref,
          source: 'claim',
          gate: plan.autoCreate === false ? ENTITLEMENT_GATE.PENDING : ENTITLEMENT_GATE.OPEN,
          now: at
        })
        state.entitlements[id] = record
        remember(state, 'entitlement-created', { id, kind: plan.kind, subject: name, account: owner })
      } else {
        record.account = owner
        record.revokedAt = 0
        record.revokeReason = ''
        record.expiredAt = 0
        record.updatedAt = at
        // A plan switch applies to the next payment. Reset the stored price so
        // an annual payment cannot be accepted at the old monthly price.
        if (record.product !== selected.ref) {
          record.product = selected.ref
          record.price = 0
        }
      }
      refreshEntitlement(record, { now: at, ...windowsFor(plan) })
      return view(record, at)
    })
  }

  async function status ({ kind, subject } = {}) {
    const plan = requirePlan(kind)
    const name = requireSubject(plan, subject)
    const state = await store.load()
    const record = state.entitlements[entitlementId(plan.kind, name)]
    if (!record) throw new EntitlementServiceError(404, 'not_found', 'That entitlement has not been claimed.')
    return view(record)
  }

  async function list ({ account } = {}) {
    const owner = requireAccount(account)
    const state = await store.load()
    return Object.values(state.entitlements)
      .filter(record => record.account === owner)
      .sort((a, b) => String(a.kind).localeCompare(String(b.kind)) || String(a.subject).localeCompare(String(b.subject)))
      .map(record => view(record))
  }

  /** Read one entitlement without requiring its plan to still be enabled. */
  async function entitlement ({ kind, subject } = {}) {
    const id = entitlementId(kind, subject)
    if (!id) return null
    const state = await store.load()
    const record = state.entitlements[id]
    return record ? view(record) : null
  }

  async function grant ({ kind, subject, account, until, note = '', source = 'grant' } = {}) {
    const plan = requirePlan(kind)
    const name = requireSubject(plan, subject)
    const owner = requireAccount(account)
    const at = now()
    const untilMs = until ? timeMs(until) : at + (Number(plan.recurrenceHours) || 730) * HOUR_MS
    if (!untilMs) throw new EntitlementServiceError(400, 'invalid_until', 'The grant end date is invalid.')
    return store.mutate(async state => {
      const id = entitlementId(plan.kind, name)
      let record = state.entitlements[id]
      if (record && record.account !== owner && !isClosed(record, at)) {
        throw new EntitlementServiceError(409, 'subject_taken', 'That subject is already attached to another account.')
      }
      if (!record) {
        record = newEntitlement({
          kind: plan.kind,
          subject: name,
          account: owner,
          product: plan.defaultProduct,
          source,
          gate: ENTITLEMENT_GATE.OPEN,
          now: at
        })
        state.entitlements[id] = record
      }
      record.account = owner
      record.source = source
      record.gate = ENTITLEMENT_GATE.OPEN
      record.gateReason = ''
      record.revokedAt = 0
      record.revokeReason = ''
      record.expiredAt = 0
      record.paidThrough = new Date(Math.max(timeMs(record.paidThrough), untilMs)).toISOString()
      record.lastPaidAt = new Date(at).toISOString()
      record.updatedAt = at
      record.note = String(note || '').slice(0, 500)
      refreshEntitlement(record, { now: at, ...windowsFor(plan) })
      remember(state, 'entitlement-granted', { id, kind: plan.kind, subject: name, account: owner, source, until: record.paidThrough })
      return view(record, at)
    })
  }

  async function transition ({ kind, subject, gate, reason = '', type = 'entitlement-gate' } = {}) {
    const plan = requirePlan(kind)
    const name = requireSubject(plan, subject)
    const at = now()
    return store.mutate(async state => {
      const id = entitlementId(plan.kind, name)
      const record = state.entitlements[id]
      if (!record) throw new EntitlementServiceError(404, 'not_found', 'That entitlement has not been claimed.')
      record.gate = gate
      record.gateReason = String(reason || '').slice(0, 300)
      record.updatedAt = at
      refreshEntitlement(record, { now: at, ...windowsFor(plan) })
      remember(state, type, { id, kind: plan.kind, subject: name, gate, reason: record.gateReason })
      return view(record, at)
    })
  }

  async function activate ({ kind, subject } = {}) {
    return transition({ kind, subject, gate: ENTITLEMENT_GATE.OPEN, type: 'entitlement-activated' })
  }

  async function block ({ kind, subject, reason = 'blocked' } = {}) {
    return transition({ kind, subject, gate: ENTITLEMENT_GATE.BLOCKED, reason, type: 'entitlement-blocked' })
  }

  async function revoke ({ kind, subject, reason = 'operator' } = {}) {
    const plan = requirePlan(kind)
    const name = requireSubject(plan, subject)
    const at = now()
    return store.mutate(async state => {
      const id = entitlementId(plan.kind, name)
      const record = state.entitlements[id]
      if (!record) throw new EntitlementServiceError(404, 'not_found', 'That entitlement has not been claimed.')
      revokeEntitlement(record, { now: at, reason })
      remember(state, 'entitlement-revoked', { id, kind: plan.kind, subject: name, account: record.account, reason })
      return view(record, at)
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
      id: payment.id,
      kind: payment.kind,
      subject: payment.subject,
      account: payment.payer,
      reason
    })
    logger.warn({ message: 'entitlement payment rejected', id: payment.id, kind: payment.kind, subject: payment.subject, reason })
  }

  /**
   * Scan the seller's history for new entitlement payments.
   *
   * A one-row probe proves there is nothing new on an idle cycle. When there is
   * activity, the node returns only `transfer` and `fill_recurrent_transfer`
   * rows and the scan pages down to the stored cursor. A payment that arrives
   * before its product or a prerequisite gate is ready stays below the cursor
   * and is retried instead of being lost.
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

    let head = 0
    if (config.paymentConfirmations > 0 && rows.length) {
      try {
        head = await hive.fetchHeadBlock()
      } catch (error) {
        logger.warn({ message: 'seller head block read failed', error: error && error.message })
      }
    }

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

      const payment = parseEntitlementPaymentRow(row, config.seller)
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

      const match = registry.product(payment.product)
      if (!match) {
        rejectPayment(state, payment, 'unsupported-product')
        continue
      }
      const plan = match.plan
      if (payment.kind !== plan.kind) {
        rejectPayment(state, payment, 'kind-mismatch')
        continue
      }
      if (payment.account !== payment.payer) {
        rejectPayment(state, payment, 'payer-mismatch')
        continue
      }

      const subject = normalizePlanSubject(plan, payment.subject)
      if (!subject) {
        rejectPayment(state, payment, 'invalid-subject')
        continue
      }
      if (plan.subjectType === 'account' && plan.allowGift !== true && subject !== payment.account) {
        rejectPayment(state, payment, 'subject-account-mismatch')
        continue
      }
      payment.subject = subject

      const product = await loadProduct(payment.product)
      if (!product) {
        logger.warn({ message: 'entitlement payment waiting for product', id: payment.id, product: payment.product })
        defer(index)
        continue
      }
      if (product.kind !== plan.kind || product.oneTime !== (match.product.oneTime === true)) {
        rejectPayment(state, payment, 'product-kind-mismatch')
        continue
      }

      const id = entitlementId(plan.kind, subject)
      let record = state.entitlements[id]
      if (!record) {
        record = newEntitlement({
          kind: plan.kind,
          subject,
          account: payment.account,
          product: payment.product,
          source: 'payment',
          gate: plan.autoCreate === false ? ENTITLEMENT_GATE.PENDING : ENTITLEMENT_GATE.OPEN,
          now: payment.at || now()
        })
        state.entitlements[id] = record
        remember(state, 'entitlement-auto-created', { id, kind: plan.kind, subject, account: payment.account })
      } else if (record.account !== payment.account) {
        rejectPayment(state, payment, 'payer-mismatch')
        continue
      } else if (timeMs(record.revokedAt)) {
        rejectPayment(state, payment, 'revoked')
        continue
      }

      if (record.product !== payment.product) {
        // The memo is the product the payer actually bought. Reset the stored
        // price so a switch cannot reuse the old plan's grandfathered price.
        record.product = payment.product
        record.price = 0
      }

      if (typeof hooks.beforeApplyPayment === 'function') {
        const gate = await hooks.beforeApplyPayment({ plan, product, payment, entitlement: record })
        if (gate && gate.defer === true) {
          defer(index)
          continue
        }
        if (gate === false || (gate && gate.ok === false)) {
          rejectPayment(state, payment, (gate && gate.reason) || 'gate-rejected')
          continue
        }
      }

      const result = applyEntitlementPayment(record, payment, product, { now: now() })
      if (!result.ok) {
        rejectPayment(state, payment, result.reason)
        continue
      }
      state.payments[payment.id] = {
        ...payment,
        appliedAt: new Date(now()).toISOString(),
        periods: result.periods,
        paidThrough: result.paidThrough
      }
      remember(state, 'payment-applied', {
        id: payment.id,
        kind: plan.kind,
        subject,
        account: payment.payer,
        amount: payment.amountLabel,
        periods: result.periods
      })
      applied++
    }

    if (deferred !== Infinity) {
      history.cursor = Math.max(cursor, deferred - 1)
    } else if (oldest !== Infinity) {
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

  function refreshStatuses (state) {
    const at = now()
    for (const record of Object.values(state.entitlements)) {
      const previous = record.status
      refreshEntitlement(record, { now: at, ...windowsFor(planOf(record.kind) || {}) })
      if (record.status !== previous) {
        remember(state, 'status-changed', {
          id: record.id,
          kind: record.kind,
          subject: record.subject,
          account: record.account,
          from: previous,
          to: record.status
        })
      }
    }
  }

  async function tick () {
    if (ticking) return ticking
    ticking = (async () => {
      const result = await store.mutate(async state => {
        const payments = await pollPayments(state)
        refreshStatuses(state)
        return {
          entitlements: Object.keys(state.entitlements).length,
          payments: payments.applied,
          scanned: payments.scanned,
          cursor: payments.cursor,
          deferred: payments.deferred === true,
          seller: config.seller,
          at: new Date(now()).toISOString()
        }
      })
      logger.info({ message: 'entitlement tick', ...result })
      return result
    })()
    try {
      return await ticking
    } finally {
      ticking = null
    }
  }

  return {
    config: publicPlans,
    plans: publicPlans,
    loadProduct,
    claim,
    status,
    list,
    entitlement,
    grant,
    activate,
    block,
    revoke,
    tick
  }
}

export { ENTITLEMENT_STATUS, ENTITLEMENT_GATE }
