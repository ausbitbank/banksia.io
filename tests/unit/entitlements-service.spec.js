import { describe, expect, it } from 'vitest'
import { createEntitlementService, EntitlementServiceError } from '../../deploy/entitlements/service.mjs'
import { createPlanRegistry } from '../../deploy/entitlements/plans.mjs'
import { emptyStore } from '../../deploy/entitlements/store.mjs'
import { buildEntitlementMemo } from '../../src/services/entitlements.js'

const SELLER = 'banksia-io'
const RELAY = SELLER + '/relay-service'
const DOMAIN = SELLER + '/custom-domain'
const HOST = 'blog.alice.example'
const AT = Date.parse('2026-11-01T00:00:00Z')
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function memoryStore () {
  let value = emptyStore()
  return {
    load: async () => value,
    save: async next => { value = next },
    mutate: async fn => fn(value),
    get value () { return value }
  }
}

function relayPost () {
  return {
    author: SELLER,
    permlink: 'relay-service',
    title: 'Managed relay',
    json_metadata: JSON.stringify({
      content_type: 'product',
      currency: 'HIVE:HBD',
      price: 5,
      subscription: 1,
      subscription_recurrence: 730,
      status: 1,
      banksia_entitlement: { v: 1, kind: 'vault_relay' }
    })
  }
}

function domainPost () {
  return {
    author: SELLER,
    permlink: 'custom-domain',
    title: 'Custom domain',
    json_metadata: JSON.stringify({
      content_type: 'product',
      currency: 'HIVE:HBD',
      price: 3,
      subscription: 1,
      subscription_recurrence: 730,
      status: 1,
      banksia_custom_domain: { v: 1, plan: 'domain', recurrence: 730, executions: 24 }
    })
  }
}

function paymentRow ({
  operation = 'transfer',
  from = 'alice',
  memoAccount = from,
  to = SELLER,
  amount = '5.000 HBD',
  timestamp = '2026-11-01T00:00:00',
  trxId = 'abc123',
  block = 1,
  opInTrx = 0,
  index = 1,
  product = RELAY,
  kind = 'vault_relay',
  subject = 'alice'
} = {}) {
  const memo = buildEntitlementMemo({ product, kind, subject, account: memoAccount })
  return [index, {
    op: [operation, { from, to, amount, memo }],
    timestamp,
    trx_id: trxId,
    block,
    op_in_trx: opInTrx
  }]
}

function makeService ({ rows = [], now = AT, hooks = {} } = {}) {
  const store = memoryStore()
  const state = { now, rows, historyCalls: [] }
  const hive = {
    fetchPost: async (author, permlink) => {
      if (permlink === 'relay-service') return relayPost()
      if (permlink === 'custom-domain') return domainPost()
      return null
    },
    fetchAccountHistory: async (account, options = {}) => {
      state.historyCalls.push(options)
      const from = Number.isInteger(options.from) ? options.from : -1
      const limit = Number(options.limit) > 0 ? Number(options.limit) : 1000
      const firstLimit = Number(options.firstLimit) > 0 ? Number(options.firstLimit) : limit
      return [...state.rows]
        .sort((a, b) => b[0] - a[0])
        .filter(row => from === -1 || row[0] <= from)
        .slice(0, limit === 1 ? 1 : firstLimit)
    },
    fetchHeadBlock: async () => 1_000_000
  }
  const config = {
    seller: SELLER,
    productTtlMs: 60_000,
    historyPages: 1,
    historyLimit: 1000,
    historyActiveLimit: 100,
    paymentConfirmations: 1,
    minPrice: 0.001,
    graceHours: 24,
    cutoffDays: 7,
    retainDays: 30,
    addGraceMs: 0,
    logLevel: 'error'
  }
  const registry = createPlanRegistry({ seller: SELLER })
  const service = createEntitlementService({
    store,
    hive,
    config,
    registry,
    now: () => state.now,
    logger: { debug () {}, info () {}, warn () {}, error () {} },
    hooks
  })
  state.service = service
  state.store = store
  return state
}

describe('entitlement service', () => {
  it('claims a subject, applies a payment and reports an active entitlement', async () => {
    const state = makeService()
    const claimed = await state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    expect(claimed).toMatchObject({ kind: 'vault_relay', subject: 'alice', status: 'pending' })
    expect(claimed.access.enabled).toBe(false)

    state.rows = [paymentRow()]
    await state.service.tick()

    const active = await state.service.status({ kind: 'vault_relay', subject: 'alice' })
    expect(active.status).toBe('active')
    expect(active.access.enabled).toBe(true)
    expect(active.paidThrough).toBe(new Date(AT + 730 * HOUR).toISOString())
    expect(active.price).toBe(5)
    expect(active.gate).toBe('open')
  })

  it('extends from the end of the paid period on a renewal fill', async () => {
    const state = makeService({ rows: [paymentRow()] })
    await state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    await state.service.tick()
    const first = await state.service.status({ kind: 'vault_relay', subject: 'alice' })

    state.now = AT + 20 * DAY
    state.rows = [paymentRow({
      operation: 'fill_recurrent_transfer',
      trxId: '0'.repeat(64),
      index: 2,
      timestamp: new Date(state.now).toISOString()
    })]
    await state.service.tick()

    const renewed = await state.service.status({ kind: 'vault_relay', subject: 'alice' })
    expect(renewed.status).toBe('active')
    expect(Date.parse(renewed.paidThrough)).toBe(Date.parse(first.paidThrough) + 730 * HOUR)
    expect(Object.keys(state.store.value.payments)).toHaveLength(2)
  })

  it('moves through grace, suspended and expired as time passes', async () => {
    const state = makeService({ rows: [paymentRow()] })
    await state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    await state.service.tick()
    const active = await state.service.status({ kind: 'vault_relay', subject: 'alice' })
    const paidThrough = Date.parse(active.paidThrough)

    state.rows = []
    state.now = paidThrough + HOUR
    await state.service.tick()
    expect((await state.service.status({ kind: 'vault_relay', subject: 'alice' })).status).toBe('grace')

    state.now = paidThrough + 8 * DAY
    await state.service.tick()
    expect((await state.service.status({ kind: 'vault_relay', subject: 'alice' })).status).toBe('suspended')

    state.now = paidThrough + 15 * DAY
    await state.service.tick()
    const expired = await state.service.status({ kind: 'vault_relay', subject: 'alice' })
    expect(expired.status).toBe('expired')
    expect(expired.access.enabled).toBe(false)
  })

  it('grants and revokes an entitlement without a payment', async () => {
    const state = makeService()
    const granted = await state.service.grant({
      kind: 'vault_relay',
      subject: 'bob',
      account: 'bob',
      until: new Date(AT + 30 * DAY).toISOString(),
      note: 'launch comp'
    })
    expect(granted).toMatchObject({
      kind: 'vault_relay',
      subject: 'bob',
      status: 'active',
      source: 'grant',
      access: { enabled: true }
    })

    const revoked = await state.service.revoke({ kind: 'vault_relay', subject: 'bob', reason: 'abuse' })
    expect(revoked.status).toBe('revoked')
    expect(revoked.revokeReason).toBe('abuse')
    expect(revoked.access.enabled).toBe(false)
  })

  it('records a custom-domain payment but waits for the domain gate', async () => {
    const state = makeService({
      rows: [paymentRow({
        product: DOMAIN,
        kind: 'custom_domain',
        subject: HOST,
        amount: '3.000 HBD'
      })]
    })
    await state.service.tick()

    const pending = await state.service.status({ kind: 'custom_domain', subject: HOST })
    expect(pending).toMatchObject({ status: 'active', gate: 'pending', account: 'alice' })
    expect(pending.access.enabled).toBe(false)

    const activated = await state.service.activate({ kind: 'custom_domain', subject: HOST })
    expect(activated.gate).toBe('open')
    expect(activated.access.enabled).toBe(true)
  })

  it('rejects a third-party payer before creating an entitlement', async () => {
    const state = makeService({ rows: [paymentRow({ from: 'bob', memoAccount: 'alice' })] })
    await state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    await state.service.tick()

    expect((await state.service.status({ kind: 'vault_relay', subject: 'alice' })).status).toBe('pending')
    expect(state.store.value.payments.abc123.reason).toBe('payer-mismatch')
    expect(state.store.value.entitlements['vault_relay:alice']).toBeTruthy()
  })

  it('keeps an account-scoped subject tied to the paying account', async () => {
    const state = makeService()
    await expect(state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'bob' }))
      .rejects.toMatchObject({ code: 'subject_account_mismatch' })

    state.rows = [paymentRow({ from: 'bob', memoAccount: 'bob', subject: 'alice' })]
    await state.service.tick()
    expect(state.store.value.payments.abc123.reason).toBe('subject-account-mismatch')
    expect(state.store.value.entitlements['vault_relay:alice']).toBeUndefined()
  })

  it('lets the rightful owner take over an unpaid pending claim', async () => {
    const state = makeService()
    await state.service.claim({ kind: 'custom_domain', subject: HOST, account: 'alice' })

    const reclaimed = await state.service.claim({ kind: 'custom_domain', subject: HOST, account: 'bob' })
    expect(reclaimed).toMatchObject({ subject: HOST, account: 'bob', status: 'pending' })
    expect(state.store.value.events.some(event => event.type === 'claim-reassigned')).toBe(true)
  })

  it('keeps a paid claim protected from a takeover', async () => {
    const state = makeService()
    await state.service.grant({ kind: 'custom_domain', subject: HOST, account: 'alice' })

    await expect(state.service.claim({ kind: 'custom_domain', subject: HOST, account: 'bob' }))
      .rejects.toMatchObject({ code: 'subject_taken' })
  })

  it('rejects a product that is not in the plan registry', async () => {
    const state = makeService({
      rows: [paymentRow({ product: 'banksia-io/not-a-plan', kind: 'vault_relay' })]
    })
    await state.service.tick()
    expect(state.store.value.payments.abc123.reason).toBe('unsupported-product')
  })

  it('enforces the per-account subject limit', async () => {
    const state = makeService()
    for (let index = 0; index < 10; index++) {
      await state.service.claim({
        kind: 'custom_domain',
        subject: 'blog' + index + '.alice.example',
        account: 'alice'
      })
    }
    await expect(state.service.claim({
      kind: 'custom_domain',
      subject: 'blog10.alice.example',
      account: 'alice'
    })).rejects.toBeInstanceOf(EntitlementServiceError)
  })

  it('lets a plan owner veto a claim through a hook', async () => {
    const state = makeService({
      hooks: {
        validateClaim: async () => {
          throw new EntitlementServiceError(409, 'claim_gate', 'The prerequisite is not ready.')
        }
      }
    })
    await expect(state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' }))
      .rejects.toMatchObject({ code: 'claim_gate' })
  })

  it('defers a payment until a hook releases it', async () => {
    let calls = 0
    const state = makeService({
      rows: [paymentRow()],
      hooks: {
        beforeApplyPayment: async () => (++calls === 1 ? { defer: true } : { ok: true })
      }
    })
    await state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    await state.service.tick()
    expect((await state.service.status({ kind: 'vault_relay', subject: 'alice' })).status).toBe('pending')
    expect(state.store.value.history.cursor).toBe(0)

    await state.service.tick()
    expect((await state.service.status({ kind: 'vault_relay', subject: 'alice' })).status).toBe('active')
  })

  it('uses a one-row probe and skips the full page when idle', async () => {
    const state = makeService({ rows: [paymentRow()] })
    await state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    await state.service.tick()
    expect(state.store.value.history.cursor).toBe(1)

    state.historyCalls.length = 0
    const result = await state.service.tick()
    expect(result.scanned).toBe(0)
    expect(state.historyCalls).toHaveLength(1)
    expect(state.historyCalls[0]).toMatchObject({ limit: 1, filterOperations: true })
  })

  it('lists only the requested account and keeps plans public', async () => {
    const state = makeService()
    await state.service.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    await state.service.claim({ kind: 'vault_relay', subject: 'bob', account: 'bob' })

    const listed = await state.service.list({ account: 'alice' })
    expect(listed).toHaveLength(1)
    expect(listed[0].subject).toBe('alice')

    const plans = state.service.plans()
    expect(plans.plans.map(plan => plan.kind)).toEqual(['custom_domain', 'vault_relay', 'analytics'])
  })
})
