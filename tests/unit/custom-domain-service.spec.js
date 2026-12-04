import { describe, expect, it } from 'vitest'
import { createCustomDomainService, CustomDomainServiceError } from '../../deploy/custom-domains/service.mjs'
import {
  buildCustomDomainMemo,
  buildCustomDomainProductMetadata
} from '../../src/services/customDomains'

const SELLER = 'banksia-io'
const HOST = 'blog.alice.example'
const PRODUCT = SELLER + '/custom-domain'
const ANNUAL = SELLER + '/custom-domain-annual'
const AT = Date.parse('2026-11-01T00:00:00Z')
const HOUR = 60 * 60 * 1000

function memoryStore () {
  let value = { version: 1, claims: {}, payments: {}, events: [] }
  return {
    load: async () => value,
    save: async next => { value = next },
    mutate: async fn => fn(value),
    get value () { return value }
  }
}

function productPost () {
  return {
    author: SELLER,
    permlink: 'custom-domain',
    title: 'Custom domain',
    json_metadata: JSON.stringify(buildCustomDomainProductMetadata({
      price: '5.000 HBD',
      recurrenceHours: 730,
      executions: 24
    }))
  }
}

function annualPost () {
  return {
    author: SELLER,
    permlink: 'custom-domain-annual',
    title: 'Custom domain annual',
    json_metadata: JSON.stringify(buildCustomDomainProductMetadata({
      price: '30.000 HBD',
      recurrenceHours: 8760,
      executions: 1,
      plan: 'annual',
      oneTime: true
    }))
  }
}

function account (customDomain = HOST) {
  return {
    name: 'alice',
    posting_json_metadata: JSON.stringify({
      profile: { name: 'Alice' },
      'banksia.io': {
        blog: {
          version: 1,
          claimed: true,
          customDomain
        }
      }
    })
  }
}

function memo (product = PRODUCT, plan = 'domain', blog = 'alice') {
  return buildCustomDomainMemo({ product, blog, host: HOST, plan })
}

function paymentRow ({
  operation = 'transfer',
  from = 'alice',
  to = SELLER,
  amount = '5.000 HBD',
  timestamp = '2026-11-01T00:00:00',
  trxId = 'abc123',
  block = 1,
  opInTrx = 0,
  index = 1,
  product = PRODUCT,
  plan = 'domain',
  blog = 'alice'
} = {}) {
  return [index, {
    op: [operation, { from, to, amount, memo: memo(product, plan, blog) }],
    timestamp,
    trx_id: trxId,
    block,
    op_in_trx: opInTrx
  }]
}

function makeService ({
  rows = [],
  now = () => AT,
  customDomain = HOST,
  dnsOk = true,
  entitlements = null,
  entitlementsMode = 'off',
  entitlementsShadowGraceMs = 0
} = {}) {
  const store = memoryStore()
  const state = {
    now: typeof now === 'function' ? now() : now,
    rows,
    customDomain,
    dnsOk,
    headBlock: 1_000_000,
    historyCalls: []
  }
  const hive = {
    fetchAccount: async () => account(state.customDomain),
    fetchAccounts: async () => [account(state.customDomain)],
    fetchPost: async (author, permlink) => permlink === 'custom-domain-annual' ? annualPost() : productPost(),
    fetchAccountHistory: async (account, options = {}) => {
      state.historyCalls.push(options)
      const from = Number.isInteger(options.from) ? options.from : -1
      const limit = Number(options.limit) > 0 ? Number(options.limit) : 1000
      return [...state.rows]
        .sort((a, b) => b[0] - a[0])
        .filter(row => from === -1 || row[0] <= from)
        .slice(0, limit)
    },
    fetchHeadBlock: async () => state.headBlock
  }
  const config = {
    seller: SELLER,
    productRef: PRODUCT,
    annualProductRef: ANNUAL,
    cnameTarget: 'domains.banksia.io',
    ingressIpv4: ['203.0.113.10'],
    ingressIpv6: [],
    recurrenceHours: 730,
    executions: 24,
    graceHours: 24,
    cutoffDays: 7,
    retainDays: 30,
    maxHostsPerAccount: 10,
    minPrice: 0.001,
    historyPages: 1,
    historyLimit: 1000,
    historyActiveLimit: 100,
    paymentConfirmations: 1,
    productTtlMs: 60_000,
    dnsIntervalMs: 0,
    onchainIntervalMs: 0,
    addGraceMs: 0,
    dnsTimeoutMs: 1000,
    entitlementsMode,
    entitlementsShadowGraceMs
  }
  const service = createCustomDomainService({
    store,
    hive,
    config,
    entitlements,
    now: () => state.now,
    resolveDns: async () => state.dnsOk
      ? { cname: ['domains.banksia.io'], ipv4: [], ipv6: [], txt: ['banksia-verify=alice'] }
      : { cname: [], ipv4: [], ipv6: [], txt: [] },
    logger: { debug () {}, info () {}, warn () {}, error () {} }
  })
  state.service = service
  state.store = store
  return state
}

describe('custom-domain control-plane service', () => {
  it('claims a host only after the on-chain declaration exists', async () => {
    const state = makeService()
    const claim = await state.service.claim({ host: HOST, account: 'alice' })
    expect(claim).toMatchObject({
      host: HOST,
      account: 'alice',
      status: 'pending',
      dnsOk: true
    })

    const wrong = makeService({ customDomain: 'other.example' })
    await expect(wrong.service.claim({ host: HOST, account: 'alice' })).rejects.toBeInstanceOf(CustomDomainServiceError)
  })

  it('applies the first payment and advances grace, degraded, suspended and released', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]

    await state.service.tick()
    let claim = await state.service.status({ host: HOST })
    const paidThrough = AT + 730 * 60 * 60 * 1000
    expect(claim.status).toBe('active')
    expect(claim.paidThrough).toBe(new Date(paidThrough).toISOString())
    expect(await state.service.ask({ host: HOST })).toBe(true)

    state.now = paidThrough + 25 * 60 * 60 * 1000
    await state.service.tick()
    claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('degraded')

    state.now = paidThrough + 7 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000
    await state.service.tick()
    claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('suspended')
    expect(await state.service.ask({ host: HOST })).toBe(true)

    state.now = paidThrough + 38 * 24 * 60 * 60 * 1000
    await state.service.tick()
    claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('released')
    expect(await state.service.ask({ host: HOST })).toBe(false)
  })

  it('extends from the end of the paid period on a renewal fill', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()
    const first = await state.service.status({ host: HOST })
    const firstPaidThrough = Date.parse(first.paidThrough)

    state.now = AT + 20 * 24 * 60 * 60 * 1000
    state.rows = [paymentRow({
      operation: 'fill_recurrent_transfer',
      timestamp: new Date(state.now).toISOString(),
      trxId: '0'.repeat(64),
      block: 100,
      opInTrx: 2,
      index: 2
    })]
    await state.service.tick()
    const renewed = await state.service.status({ host: HOST })
    expect(renewed.status).toBe('active')
    expect(Date.parse(renewed.paidThrough)).toBe(firstPaidThrough + 730 * 60 * 60 * 1000)

    // A second virtual fill must be a distinct payment, not a replay of the
    // first zero-trx_id row.
    state.now = AT + 40 * 24 * 60 * 60 * 1000
    state.rows = [paymentRow({
      operation: 'fill_recurrent_transfer',
      timestamp: new Date(state.now).toISOString(),
      trxId: '0'.repeat(64),
      block: 101,
      opInTrx: 2,
      index: 3
    })]
    await state.service.tick()
    const renewedAgain = await state.service.status({ host: HOST })
    expect(Date.parse(renewedAgain.paidThrough)).toBe(firstPaidThrough + 2 * 730 * 60 * 60 * 1000)
    expect(Object.keys(state.store.value.payments)).toHaveLength(3)
  })

  it('keeps the remaining days when a manual renewal is paid early', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()
    const first = await state.service.status({ host: HOST })
    const firstPaidThrough = Date.parse(first.paidThrough)

    // With 27 days left, pay another month by hand instead of waiting.
    state.now = firstPaidThrough - 27 * 24 * HOUR
    state.rows = [paymentRow({
      timestamp: new Date(state.now).toISOString(),
      trxId: 'manual-renewal',
      block: 100,
      opInTrx: 0,
      index: 2
    })]
    await state.service.tick()

    const renewed = await state.service.status({ host: HOST })
    expect(renewed.status).toBe('active')
    expect(Date.parse(renewed.paidThrough)).toBe(firstPaidThrough + 730 * HOUR)
  })

  it('auto-creates a claim when the payer already declared the host', async () => {
    const state = makeService({ rows: [paymentRow()] })
    await state.service.tick()
    const claim = await state.service.status({ host: HOST })
    expect(claim).toMatchObject({ host: HOST, account: 'alice', status: 'active' })
  })

  it('releases when the owner clears the on-chain declaration', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.customDomain = ''
    const claim = await state.service.verify({ host: HOST })
    expect(claim.status).toBe('released')
  })

  it('requires DNS proof before claiming and before activating a payment', async () => {
    const noDns = makeService({ dnsOk: false })
    await expect(noDns.service.claim({ host: HOST, account: 'alice' })).rejects.toMatchObject({ code: 'dns_pending' })

    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.dnsOk = false
    await state.service.verify({ host: HOST })
    state.rows = [paymentRow()]
    await state.service.tick()
    let claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('pending')
    expect(claim.dnsOk).toBe(false)
    // The waiting payment must stay below the cursor so the next tick retries it.
    expect(state.store.value.history.cursor).toBe(0)

    state.dnsOk = true
    await state.service.tick()
    claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('active')
  })

  it('supports the annual one-time product', async () => {
    const state = makeService()
    const claim = await state.service.claim({ host: HOST, account: 'alice', product: ANNUAL })
    expect(claim).toMatchObject({ status: 'pending', product: ANNUAL })

    state.rows = [paymentRow({
      product: ANNUAL,
      plan: 'annual',
      amount: '30.000 HBD'
    })]
    await state.service.tick()

    const renewed = await state.service.status({ host: HOST })
    expect(renewed.status).toBe('active')
    expect(Date.parse(renewed.paidThrough)).toBe(AT + 8760 * 60 * 60 * 1000)
  })

  it('switches an active monthly claim to annual for the next payment', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()
    const monthly = await state.service.status({ host: HOST })
    expect(monthly.product).toBe(PRODUCT)

    const switched = await state.service.claim({ host: HOST, account: 'alice', product: ANNUAL })
    expect(switched).toMatchObject({ product: ANNUAL, price: 0, status: 'active' })

    state.rows = [paymentRow({ product: ANNUAL, plan: 'annual', amount: '30.000 HBD', trxId: 'annual123', index: 2 })]
    await state.service.tick()
    const annual = await state.service.status({ host: HOST })
    expect(annual.product).toBe(ANNUAL)
    expect(Date.parse(annual.paidThrough)).toBe(Date.parse(monthly.paidThrough) + 8760 * 60 * 60 * 1000)
  })

  it('rejects a payment from a different account', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow({ from: 'bob', blog: 'bob' })]
    await state.service.tick()
    const claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('pending')
    expect(state.store.value.payments['abc123'].reason).toBe('payer-mismatch')
  })

  it('uses a one-row probe and skips the full page when idle', async () => {
    const state = makeService({ rows: [paymentRow()] })
    await state.service.claim({ host: HOST, account: 'alice' })
    await state.service.tick()
    expect(state.store.value.history.cursor).toBe(1)

    state.historyCalls.length = 0
    const result = await state.service.tick()
    expect(result.scanned).toBe(0)
    expect(state.historyCalls).toHaveLength(1)
    expect(state.historyCalls[0]).toMatchObject({ limit: 1, filterOperations: true })
  })

  it('waits for the configured confirmation depth before applying a fill', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.headBlock = 100
    state.rows = [paymentRow({
      operation: 'fill_recurrent_transfer',
      trxId: '0'.repeat(64),
      block: 100,
      opInTrx: 2
    })]
    await state.service.tick()
    let claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('pending')

    state.headBlock = 102
    await state.service.tick()
    claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('active')
  })

  it('accepts a plan-change payment without reusing the old price', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()
    const monthly = await state.service.status({ host: HOST })

    state.rows = [paymentRow({
      product: ANNUAL,
      plan: 'annual',
      amount: '30.000 HBD',
      trxId: 'annual999',
      index: 2
    })]
    await state.service.tick()
    const annual = await state.service.status({ host: HOST })
    expect(annual.product).toBe(ANNUAL)
    expect(Date.parse(annual.paidThrough)).toBe(Date.parse(monthly.paidThrough) + 8760 * 60 * 60 * 1000)
  })
})

function entitlementClient (result, { activateError = null, blockError = null } = {}) {
  const calls = []
  return {
    calls,
    status: async () => (typeof result === 'function' ? result() : result),
    activate: async payload => {
      calls.push({ type: 'activate', payload })
      if (activateError) throw activateError
      return { ok: true }
    },
    block: async payload => {
      calls.push({ type: 'block', payload })
      if (blockError) throw blockError
      return { ok: true }
    }
  }
}

function entitlementRow (paidThrough, overrides = {}) {
  return {
    kind: 'custom_domain',
    subject: HOST,
    account: 'alice',
    paidThrough,
    price: 3,
    status: 'active',
    gate: 'pending',
    ...overrides
  }
}

describe('custom-domain entitlement shadow read', () => {
  it('records a matching read without changing the domain', async () => {
    const state = makeService({
      entitlementsMode: 'shadow',
      entitlements: entitlementClient({
        ok: true,
        entitlement: entitlementRow(new Date(AT + 730 * HOUR).toISOString())
      })
    })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()

    expect(state.store.value.shadow).toMatchObject({
      checked: 1,
      matched: 1,
      mismatched: 0,
      ok: true
    })
    expect(state.store.value.claims[HOST].paidThrough).toBe(new Date(AT + 730 * HOUR).toISOString())
  })

  it('records a paid-through mismatch', async () => {
    const state = makeService({
      entitlementsMode: 'shadow',
      entitlements: entitlementClient({
        ok: true,
        entitlement: entitlementRow(new Date(AT + 100 * HOUR).toISOString())
      })
    })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()

    expect(state.store.value.shadow).toMatchObject({ checked: 1, matched: 0, mismatched: 1, ok: false })
    expect(state.store.value.shadow.results[0]).toMatchObject({ subject: HOST, reason: 'paidThrough' })
  })

  it('records a missing entitlement', async () => {
    const state = makeService({
      entitlementsMode: 'shadow',
      entitlements: entitlementClient({ ok: true, entitlement: null })
    })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()

    expect(state.store.value.shadow).toMatchObject({ checked: 1, mismatched: 1, missing: 1 })
    expect(state.store.value.shadow.results[0].reason).toBe('missing')
  })

  it('keeps the tick alive when the entitlement service is unavailable', async () => {
    const state = makeService({
      entitlementsMode: 'shadow',
      entitlements: entitlementClient(() => { throw new Error('entitlement down') })
    })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    const result = await state.service.tick()

    expect(result.payments).toBe(1)
    expect(state.store.value.shadow.error).toBe('entitlement down')
    expect(state.store.value.claims[HOST].paidThrough).toBeTruthy()
  })

  it('overlays a longer entitlement paid period in authoritative mode', async () => {
    const state = makeService({
      entitlementsMode: 'authoritative',
      entitlements: entitlementClient({
        ok: true,
        entitlement: entitlementRow(new Date(AT + 1460 * HOUR).toISOString(), { price: 5, gate: 'open' })
      })
    })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    const result = await state.service.tick()

    const claim = state.store.value.claims[HOST]
    expect(claim.paidThrough).toBe(new Date(AT + 1460 * HOUR).toISOString())
    expect(claim.price).toBe(5)
    expect(claim.entitlementSource).toBe('entitlement')
    expect(result.authoritative).toMatchObject({ checked: 1, applied: 1 })
  })

  it('keeps the local period when the entitlement is missing', async () => {
    const state = makeService({
      entitlementsMode: 'authoritative',
      entitlements: entitlementClient({ ok: true, entitlement: null })
    })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    const result = await state.service.tick()

    const claim = state.store.value.claims[HOST]
    expect(claim.paidThrough).toBe(new Date(AT + 730 * HOUR).toISOString())
    expect(claim.entitlementSource).toBe('local')
    expect(result.authoritative).toMatchObject({ checked: 1, missing: 1 })
  })

  it('opens the entitlement gate when DNS and the declaration are ready', async () => {
    const client = entitlementClient({
      ok: true,
      entitlement: entitlementRow(new Date(AT + 730 * HOUR).toISOString(), { gate: 'pending' })
    })
    const state = makeService({ entitlementsMode: 'authoritative', entitlements: client })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    const result = await state.service.tick()

    expect(result.authoritative.gateOpened).toBe(1)
    expect(client.calls[0]).toMatchObject({
      type: 'activate',
      payload: { kind: 'custom_domain', subject: HOST }
    })
    expect(state.store.value.claims[HOST].entitlementGate).toBe('open')
  })

  it('blocks the gate when DNS stops verifying', async () => {
    const client = entitlementClient({
      ok: true,
      entitlement: entitlementRow(new Date(AT + 730 * HOUR).toISOString(), { gate: 'open' })
    })
    const state = makeService({ entitlementsMode: 'authoritative', entitlements: client })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()
    expect(client.calls).toHaveLength(0)

    state.dnsOk = false
    const result = await state.service.tick()
    expect(result.authoritative.gateBlocked).toBe(1)
    expect(client.calls.at(-1)).toMatchObject({
      type: 'block',
      payload: { reason: 'dns-pending' }
    })
  })

  it('blocks the gate when a claim is released', async () => {
    const client = entitlementClient({
      ok: true,
      entitlement: entitlementRow(new Date(AT + 730 * HOUR).toISOString(), { gate: 'open' })
    })
    const state = makeService({ entitlementsMode: 'authoritative', entitlements: client })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    await state.service.tick()
    await state.service.release({ host: HOST, reason: 'operator' })

    const result = await state.service.tick()
    expect(result.authoritative.gateBlocked).toBe(1)
    expect(client.calls.at(-1)).toMatchObject({
      type: 'block',
      payload: { reason: 'released' }
    })
  })

  it('records a gate sync failure without failing the tick', async () => {
    const client = entitlementClient({
      ok: true,
      entitlement: entitlementRow(new Date(AT + 730 * HOUR).toISOString(), { gate: 'pending' })
    }, { activateError: new Error('token required') })
    const state = makeService({ entitlementsMode: 'authoritative', entitlements: client })
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow()]
    const result = await state.service.tick()

    expect(result.payments).toBe(1)
    expect(result.authoritative.gateErrors).toBe(1)
    expect(state.store.value.claims[HOST].gateSyncError).toBe('token required')
  })
})
