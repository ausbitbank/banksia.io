import { afterEach, describe, expect, it } from 'vitest'
import { createApiServer } from '../../deploy/entitlements/server.mjs'
import { createEntitlementService } from '../../deploy/entitlements/service.mjs'
import { createPlanRegistry } from '../../deploy/entitlements/plans.mjs'
import { createEntitlementsClient } from '../../deploy/custom-domains/entitlements.mjs'
import { emptyStore } from '../../deploy/entitlements/store.mjs'

const SELLER = 'banksia-io'
const AT = Date.parse('2026-12-03T00:00:00Z')
const silent = { debug () {}, info () {}, warn () {}, error () {} }

let server = null

function memoryStore () {
  const value = emptyStore()
  return {
    load: async () => value,
    save: async () => {},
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

async function startServer () {
  const store = memoryStore()
  const hive = {
    fetchPost: async (author, permlink) => permlink === 'relay-service' ? relayPost() : null,
    fetchAccountHistory: async () => [],
    fetchHeadBlock: async () => 0
  }
  const serviceConfig = {
    seller: SELLER,
    productTtlMs: 60_000,
    historyPages: 1,
    historyLimit: 1000,
    historyActiveLimit: 100,
    paymentConfirmations: 0,
    minPrice: 0.001,
    graceHours: 24,
    cutoffDays: 7,
    retainDays: 30,
    logLevel: 'error'
  }
  const registry = createPlanRegistry({ seller: SELLER })
  const service = createEntitlementService({
    store,
    hive,
    config: serviceConfig,
    registry,
    now: () => AT,
    logger: silent
  })
  const api = createApiServer({
    config: { seller: SELLER, adminToken: 'test-token' },
    service,
    logger: silent
  })
  await new Promise((resolve, reject) => {
    api.once('error', reject)
    api.listen(0, '127.0.0.1', resolve)
  })
  server = api
  const baseUrl = 'http://127.0.0.1:' + api.address().port
  return {
    service,
    store,
    client: createEntitlementsClient({ baseUrl, token: 'test-token' }),
    wrongToken: createEntitlementsClient({ baseUrl, token: 'wrong' })
  }
}

afterEach(async () => {
  if (!server) return
  await new Promise(resolve => server.close(resolve))
  server = null
})

describe('entitlement HTTP API', () => {
  it('claims, reads and lists through the real routes', async () => {
    const { client } = await startServer()
    expect(await client.health()).toMatchObject({ ok: true, service: 'banksia-entitlements' })

    const claimed = await client.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    expect(claimed.entitlement).toMatchObject({
      kind: 'vault_relay',
      subject: 'alice',
      status: 'pending'
    })

    const status = await client.status({ kind: 'vault_relay', subject: 'alice' })
    expect(status.entitlement.subject).toBe('alice')

    const list = await client.list({ account: 'alice' })
    expect(list.entitlements).toHaveLength(1)
    expect(list.entitlements[0].subject).toBe('alice')
  })

  it('grants with a valid admin token and rejects a bad one', async () => {
    const { client, wrongToken } = await startServer()
    const granted = await client.grant({
      kind: 'vault_relay',
      subject: 'bob',
      account: 'bob',
      until: new Date(AT + 30 * 24 * 60 * 60 * 1000).toISOString()
    })
    expect(granted.entitlement).toMatchObject({ status: 'active', source: 'grant' })

    await expect(wrongToken.grant({
      kind: 'vault_relay',
      subject: 'carol',
      account: 'carol'
    })).rejects.toMatchObject({ status: 403, code: 'forbidden' })
  })

  it('activates and blocks the gate through the admin routes', async () => {
    const { client } = await startServer()
    await client.claim({ kind: 'vault_relay', subject: 'alice', account: 'alice' })
    const activated = await client.activate({ kind: 'vault_relay', subject: 'alice' })
    expect(activated.entitlement.gate).toBe('open')

    const blocked = await client.block({ kind: 'vault_relay', subject: 'alice', reason: 'test' })
    expect(blocked.entitlement).toMatchObject({ gate: 'blocked', gateReason: 'test' })
  })

  it('returns a typed not-found error for an unknown entitlement', async () => {
    const { client } = await startServer()
    await expect(client.status({ kind: 'vault_relay', subject: 'nobody' }))
      .rejects.toMatchObject({ status: 404, code: 'not_found' })
  })
})
