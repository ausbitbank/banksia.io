import { describe, expect, it } from 'vitest'
import SubscribePage, {
  buildSubscribeOperation,
  newSubscriptionId,
  parseSubscribeQuery,
  safeReturnPath,
  subscribePlanFromPost
} from '../../src/pages/subscribe.vue'
import { readerPayments, readerPlans } from '../../src/pages/subscriptions.vue'
import { generateReaderKeyPair } from '../../src/services/vault/vaultCrypto'
import {
  buildCancelOperation,
  buildVaultMemo,
  parseVaultMemo,
  VAULT_CANCEL_MATCHING
} from '../../src/services/vault/vaultPayments'
import {
  buildReaderRegistry,
  readerRegistryOperation
} from '../../src/services/vault/vaultBulletin'

const PRODUCT_POST = {
  author: 'alice',
  permlink: 'membership',
  title: 'Membership — @alice',
  json_metadata: JSON.stringify({
    content_type: 'product',
    version: 0.1,
    currency: 'HIVE:HBD',
    price: 5,
    subscription: 1,
    subscription_recurrence: 730,
    status: 1,
    tags: ['membership'],
    banksia_vault_product: {
      v: 1,
      plan: 'member',
      container: 'banksia-vault',
      archive: 'all'
    }
  })
}

const SUB = 'abcdefghijklmnop'

function plan () {
  const result = subscribePlanFromPost(PRODUCT_POST, { blog: 'alice' })
  expect(result.ok).toBe(true)
  return result.plan
}

describe('subscribe query validation', () => {
  it('defaults the product to blog/membership and rejects foreign or malformed references', () => {
    const defaults = parseSubscribeQuery({ blog: 'alice' })
    expect(defaults).toMatchObject({
      ok: true,
      blog: 'alice',
      label: 'alice/membership'
    })
    expect(defaults.product).toEqual({ author: 'alice', permlink: 'membership' })

    expect(parseSubscribeQuery({ blog: 'alice', product: 'alice/patron' }).ok).toBe(true)
    expect(parseSubscribeQuery({ blog: 'alice', product: 'bob/membership' }).ok).toBe(false)
    expect(parseSubscribeQuery({ blog: 'alice', product: 'not-a-product' }).ok).toBe(false)
    expect(parseSubscribeQuery({ blog: 'not a name' }).ok).toBe(false)
    expect(parseSubscribeQuery({}).ok).toBe(false)
  })

  it('keeps a safe post redirect and rejects off-site or self redirects', () => {
    expect(parseSubscribeQuery({
      blog: 'alice',
      product: 'alice/membership',
      redirect: '/@alice/members-post?comment=1'
    }).returnTo).toBe('/@alice/members-post?comment=1')
    expect(safeReturnPath('/@alice/members-post')).toBe('/@alice/members-post')
    expect(safeReturnPath('//evil.example/@alice/post')).toBe('')
    expect(safeReturnPath('https://evil.example/@alice/post')).toBe('')
    expect(safeReturnPath('/subscribe?blog=alice')).toBe('')
    expect(safeReturnPath('javascript:alert(1)')).toBe('')
    expect(safeReturnPath('')).toBe('')
  })

  it('ignores price, recipient and recurrence parameters from the URL', () => {
    const parsed = parseSubscribeQuery({
      blog: 'alice',
      product: 'alice/membership',
      price: '0.001 HBD',
      amount: '0.001 HBD',
      to: 'mallory',
      recurrence: '24',
      executions: '1'
    })
    expect(parsed.ok).toBe(true)
    expect(parsed).not.toHaveProperty('price')
    expect(parsed).not.toHaveProperty('to')
    expect(parsed).not.toHaveProperty('recurrence')

    const derived = subscribePlanFromPost(PRODUCT_POST, { blog: 'alice' })
    expect(derived.plan.priceLabel).toBe('5.000 HBD')
    expect(derived.plan.amount).toBe('5.000 HBD')
    expect(derived.plan.currency).toBe('HBD')
    expect(derived.plan.recurrence).toBe(730)
    expect(derived.plan.executions).toBe(12)
    expect(derived.plan.product).toBe('alice/membership')
    expect(derived.plan.author).toBe('alice')
  })

  it('refuses a product that belongs to another account or is inactive', () => {
    expect(subscribePlanFromPost(PRODUCT_POST, { blog: 'bob' }).ok).toBe(false)
    const inactive = {
      ...PRODUCT_POST,
      json_metadata: JSON.stringify({
        ...JSON.parse(PRODUCT_POST.json_metadata),
        status: 2
      })
    }
    expect(subscribePlanFromPost(inactive, { blog: 'alice' }).ok).toBe(false)
    expect(subscribePlanFromPost({ author: 'alice', permlink: 'x', json_metadata: '{}' }, { blog: 'alice' }).ok).toBe(false)
  })
})

describe('subscribe payment operations', () => {
  it('builds the exact recurrent transfer and memo', async () => {
    const reader = await generateReaderKeyPair()
    const result = buildSubscribeOperation({
      user: '@Bob',
      plan: plan(),
      readerKey: reader.publicKeyB64,
      sub: SUB
    })
    expect(result).not.toBeNull()
    expect(parseVaultMemo(result.memo)).toEqual({
      product: { author: 'alice', permlink: 'membership' },
      quantity: 1,
      banksia: {
        v: 1,
        plan: 'member',
        reader_key: reader.publicKeyB64,
        sub: SUB,
        gift_for: null
      }
    })
    expect(result.operation).toEqual([
      'recurrent_transfer',
      {
        from: 'bob',
        to: 'alice',
        amount: '5.000 HBD',
        memo: result.memo,
        recurrence: 730,
        executions: 12,
        extensions: []
      }
    ])
  })

  it('builds a one-time transfer with the same memo shape', async () => {
    const reader = await generateReaderKeyPair()
    const result = buildSubscribeOperation({
      user: 'bob',
      plan: plan(),
      readerKey: reader.publicKeyB64,
      sub: SUB,
      oneTime: true
    })
    expect(result.operation).toEqual([
      'transfer',
      {
        from: 'bob',
        to: 'alice',
        amount: '5.000 HBD',
        memo: result.memo
      }
    ])
  })

  it('rejects a payment without a valid reader key or account', async () => {
    const reader = await generateReaderKeyPair()
    expect(buildSubscribeOperation({
      user: 'bob',
      plan: plan(),
      readerKey: 'p256:short',
      sub: SUB
    })).toBeNull()
    expect(buildSubscribeOperation({
      user: 'bad name',
      plan: plan(),
      readerKey: reader.publicKeyB64,
      sub: SUB
    })).toBeNull()
    expect(newSubscriptionId()).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
  })

  it('queues a cancel with the HF28 caveat attached', async () => {
    const reader = await generateReaderKeyPair()
    const memo = buildVaultMemo({
      product: 'alice/membership',
      plan: 'member',
      readerKey: reader.publicKeyB64,
      sub: SUB
    })
    const operation = buildCancelOperation({
      from: 'bob',
      to: 'alice',
      amount: '0.000 HBD',
      recurrence: 730,
      executions: 2,
      memo
    })
    expect(operation).toEqual([
      'recurrent_transfer',
      {
        from: 'bob',
        to: 'alice',
        amount: '0.000 HBD',
        memo,
        recurrence: 730,
        executions: 2,
        extensions: []
      }
    ])
    expect(operation.matching.tested).toBe(false)
    expect(operation.matching.note).toMatch(/testnet/i)
    expect(VAULT_CANCEL_MATCHING.tested).toBe(false)
  })

  it('gives a one-time payment the plan period plus grace, not a fixed month', async () => {
    const reader = await generateReaderKeyPair()
    const memo = buildVaultMemo({
      product: 'alice/membership',
      plan: 'member',
      readerKey: reader.publicKeyB64,
      sub: SUB
    })
    const paidAt = '2026-11-24T10:00:00'
    const history = [[1, {
      trx_id: 'pay-once',
      timestamp: paidAt,
      op: ['transfer', {
        from: 'bob',
        to: 'alice',
        amount: '5.000 HBD',
        memo
      }]
    }]]
    const now = Date.parse('2026-11-27T10:00:00Z')
    const plan = readerPlans(history, [], 'bob', now)[0]
    expect(plan.oneTime).toBe(true)
    expect(plan.accessUntil).toBe(
      new Date(Date.parse(paidAt + 'Z') + (730 + 24) * 60 * 60 * 1000).toISOString()
    )
  })

  it('links a virtual recurring fill to its block instead of an all-zero txid', async () => {
    const reader = await generateReaderKeyPair()
    const memo = buildVaultMemo({
      product: 'alice/membership',
      plan: 'member',
      readerKey: reader.publicKeyB64,
      sub: SUB
    })
    const history = [[1970, {
      trx_id: '0'.repeat(40),
      block: 112086680,
      op_in_trx: 2,
      virtual_op: true,
      timestamp: '2026-11-29T12:57:39',
      op: ['fill_recurrent_transfer', {
        from: 'bob',
        to: 'alice',
        amount: '5.000 HBD',
        memo,
        remaining_executions: 4
      }]
    }]]
    const now = Date.parse('2026-11-29T13:00:00Z')

    const plan = readerPlans(history, [], 'bob', now)[0]
    expect(plan.lastTxid).toBe('')
    expect(plan.lastTxBlock).toBe(112086680)

    const payment = readerPayments(history, 'bob')[0]
    expect(payment.txid).toBe('')
    expect(payment.block).toBe(112086680)
  })

  it('keeps a real transaction id when the latest payment was a transfer', async () => {
    const reader = await generateReaderKeyPair()
    const memo = buildVaultMemo({
      product: 'alice/membership',
      plan: 'member',
      readerKey: reader.publicKeyB64,
      sub: SUB
    })
    const history = [[1971, {
      trx_id: 'a'.repeat(40),
      block: 112086681,
      timestamp: '2026-11-29T12:58:39',
      op: ['transfer', {
        from: 'bob',
        to: 'alice',
        amount: '5.000 HBD',
        memo
      }]
    }]]
    const now = Date.parse('2026-11-29T13:00:00Z')

    const plan = readerPlans(history, [], 'bob', now)[0]
    expect(plan.lastTxid).toBe('a'.repeat(40))
    expect(plan.lastTxBlock).toBe(112086681)
    expect(readerPayments(history, 'bob')[0].txid).toBe('a'.repeat(40))
  })

  it('only marks a plan cancellable when find_recurrent_transfers has an open row', async () => {
    const reader = await generateReaderKeyPair()
    const memo = buildVaultMemo({
      product: 'alice/membership',
      plan: 'member',
      readerKey: reader.publicKeyB64,
      sub: SUB
    })
    const history = [[1, {
      trx_id: 'pay-fill',
      timestamp: '2026-11-24T10:00:00',
      op: ['fill_recurrent_transfer', {
        from: 'bob',
        to: 'alice',
        amount: '5.000 HBD',
        memo,
        remaining_executions: 11
      }]
    }]]
    const now = Date.parse('2026-11-27T10:00:00Z')

    const noOpen = readerPlans(history, [], 'bob', now)
    expect(noOpen[0]).toMatchObject({
      status: 'active',
      hasOpenTransfer: false,
      pairId: 0,
      nextPayment: ''
    })

    const open = [{
      id: 501,
      trigger_date: '2026-12-24T10:00:00',
      from: 'bob',
      to: 'alice',
      amount: '5.000 HBD',
      memo,
      recurrence: 730,
      remaining_executions: 11,
      pair_id: 77
    }]
    const withOpen = readerPlans(history, open, 'bob', now)
    expect(withOpen[0]).toMatchObject({
      status: 'active',
      hasOpenTransfer: true,
      pairId: 77,
      nextPayment: '2026-12-24T10:00:00'
    })
  })

  it('builds the reader registry operation for a second device', async () => {
    const reader = await generateReaderKeyPair()
    const registry = buildReaderRegistry({
      blog: 'alice',
      keys: [{ key: reader.publicKeyB64, label: 'Phone', created: '2026-11-01T00:00:00Z' }]
    })
    const operation = readerRegistryOperation({ account: 'alice', registry })
    expect(operation[0]).toBe('custom_json')
    expect(operation[1]).toEqual({
      required_auths: [],
      required_posting_auths: ['alice'],
      id: 'banksia.vault.reader_key',
      json: JSON.stringify(registry)
    })
  })
})

describe('subscribe grant polling', () => {
  const expires = new Date(Date.now() + 86_400_000).toISOString()

  function pollContext (bulletin, merged = bulletin) {
    const ctx = {
      checking: false,
      plan: { author: 'alice', container: 'banksia-vault' },
      readerKey: { rkt: 'b94c6bc24925c11e' },
      pollError: '',
      granted: false,
      returnTo: '',
      verified: 0,
      resolveViaUnlockModule: async () => bulletin,
      entriesViaUnlockModule: async () => merged,
      stopPolling () {},
      scheduleReturn () {}
    }
    ctx.verifyViaUnlockModule = async () => {
      ctx.verified += 1
      return true
    }
    return ctx
  }

  it('accepts a relay-signed bulletin instead of requiring the blog as signer', async () => {
    const bulletin = {
      v: 1,
      blog: 'alice',
      period: '2026-11',
      seq: 2,
      signer: 'alice-relay',
      delegation: { certHash: 'sha256:abc', delegate_account: 'alice-relay', delegate: 'STM' },
      entries: [{ rkt: 'b94c6bc24925c11e', expires }]
    }
    const ctx = pollContext(bulletin)
    await SubscribePage.methods.checkBulletin.call(ctx)
    expect(ctx.verified).toBe(1)
    expect(ctx.granted).toBe(true)
  })

  it('merges a v2 shard before looking for the reader entry', async () => {
    const manifest = {
      v: 2,
      blog: 'alice',
      period: '2026-11',
      seq: 3,
      signer: 'alice-relay',
      shards: [[0, 1, 'hash']]
    }
    const ctx = pollContext(manifest, {
      ...manifest,
      entries: [{ rkt: 'b94c6bc24925c11e', expires }]
    })
    await SubscribePage.methods.checkBulletin.call(ctx)
    expect(ctx.granted).toBe(true)
  })

  it('uses the plan tier when the reader key holds member and higher-tier entries', async () => {
    const bulletin = {
      v: 1,
      blog: 'alice',
      period: '2026-11',
      seq: 4,
      signer: 'alice-relay',
      delegation: { certHash: 'sha256:abc', delegate_account: 'alice-relay', delegate: 'STM' },
      entries: [
        { rkt: 'b94c6bc24925c11e', tier: 'member', expires: '2020-01-01T00:00:00Z' },
        { rkt: 'b94c6bc24925c11e', tier: 'patron', expires }
      ]
    }
    const ctx = pollContext(bulletin)
    ctx.plan.tier = 'patron'
    await SubscribePage.methods.checkBulletin.call(ctx)
    expect(ctx.granted).toBe(true)

    const memberCtx = pollContext(bulletin)
    memberCtx.plan.tier = 'member'
    await SubscribePage.methods.checkBulletin.call(memberCtx)
    expect(memberCtx.granted).toBe(false)
  })
})
