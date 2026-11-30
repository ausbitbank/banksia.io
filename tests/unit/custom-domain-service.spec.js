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

function memo (product = PRODUCT, plan = 'domain') {
  return buildCustomDomainMemo({ product, blog: 'alice', host: HOST, plan })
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
  product = PRODUCT,
  plan = 'domain'
} = {}) {
  return [1, {
    op: [operation, { from, to, amount, memo: memo(product, plan) }],
    timestamp,
    trx_id: trxId,
    block,
    op_in_trx: opInTrx
  }]
}

function makeService ({ rows = [], now = () => AT, customDomain = HOST, dnsOk = true } = {}) {
  const store = memoryStore()
  const state = { now: typeof now === 'function' ? now() : now, rows, customDomain, dnsOk }
  const hive = {
    fetchAccount: async () => account(state.customDomain),
    fetchAccounts: async () => [account(state.customDomain)],
    fetchPost: async (author, permlink) => permlink === 'custom-domain-annual' ? annualPost() : productPost(),
    fetchAccountHistory: async () => state.rows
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
    productTtlMs: 60_000,
    dnsIntervalMs: 0,
    onchainIntervalMs: 0,
    addGraceMs: 0,
    dnsTimeoutMs: 1000
  }
  const service = createCustomDomainService({
    store,
    hive,
    config,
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
      opInTrx: 2
    })]
    await state.service.tick()
    const renewed = await state.service.status({ host: HOST })
    expect(renewed.status).toBe('active')
    expect(Date.parse(renewed.paidThrough)).toBe(firstPaidThrough + 730 * 60 * 60 * 1000)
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

    state.rows = [paymentRow({ product: ANNUAL, plan: 'annual', amount: '30.000 HBD', trxId: 'annual123' })]
    await state.service.tick()
    const annual = await state.service.status({ host: HOST })
    expect(annual.product).toBe(ANNUAL)
    expect(Date.parse(annual.paidThrough)).toBe(Date.parse(monthly.paidThrough) + 8760 * 60 * 60 * 1000)
  })

  it('rejects a payment from a different account', async () => {
    const state = makeService()
    await state.service.claim({ host: HOST, account: 'alice' })
    state.rows = [paymentRow({ from: 'bob' })]
    await state.service.tick()
    const claim = await state.service.status({ host: HOST })
    expect(claim.status).toBe('pending')
  })
})
