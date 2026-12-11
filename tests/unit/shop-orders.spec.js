import { describe, expect, it } from 'vitest'
import {
  MAX_MEMO_QUANTITY,
  buildCancelOperation,
  collectOrders,
  findCoveredProductPurchase,
  findProductPurchase,
  formatRecurrence,
  orderAmountCoversProduct,
  orderFromHistoryRow,
  parseAmount,
  parseProductRef,
  parsePurchaseMemo,
  productKey,
  productRefLabel,
  subscriptionFromRecurrent
} from '../../src/services/shop/shopOrders'

const MEMO = '{"product":"alice/managed-hosting","quantity":1}'
const ZERO_TXID = '0000000000000000000000000000000000000000'

function historyRow ({
  index = 1,
  trxId = 'trx-1',
  timestamp = '2026-11-27T10:00:00',
  block = 100,
  opInTrx = 0,
  virtualOp = 0,
  op = 'transfer',
  from = 'buyer',
  to = 'alice',
  amount = '25.000 HBD',
  memo = MEMO,
  recurrence,
  executions,
  remainingExecutions
} = {}) {
  const body = { from, to, amount, memo }
  if (recurrence !== undefined) body.recurrence = recurrence
  if (executions !== undefined) body.executions = executions
  if (remainingExecutions !== undefined) body.remaining_executions = remainingExecutions
  return [index, {
    op: [op, body],
    timestamp,
    trx_id: trxId,
    block,
    op_in_trx: opInTrx,
    virtual_op: virtualOp
  }]
}

function recurrentRow (overrides = {}) {
  return {
    id: 501,
    trigger_date: '2026-12-27T10:00:00',
    from: 'buyer',
    to: 'alice',
    amount: '50.000 HBD',
    memo: MEMO,
    recurrence: 730,
    consecutive_failures: 0,
    remaining_executions: 11,
    pair_id: 77,
    ...overrides
  }
}

describe('parsePurchaseMemo', () => {
  it('parses a valid product memo and normalises the author', () => {
    expect(parsePurchaseMemo('{"product":"Alice/managed-hosting","quantity":2}')).toEqual({
      product: { author: 'alice', permlink: 'managed-hosting' },
      quantity: 2
    })
    expect(parsePurchaseMemo('  {"product":"alice/managed-hosting","quantity":1}  ')).toEqual({
      product: { author: 'alice', permlink: 'managed-hosting' },
      quantity: 1
    })
  })

  it('ignores the optional custom key and floors fractional quantities', () => {
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":2.9,"custom":{"note":"gift"}}')).toEqual({
      product: { author: 'alice', permlink: 'managed-hosting' },
      quantity: 2
    })
  })

  it('accepts external quantities above the local cart cap up to a defensive ceiling', () => {
    expect(MAX_MEMO_QUANTITY).toBe(1000000)
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":100}')).toEqual({
      product: { author: 'alice', permlink: 'managed-hosting' },
      quantity: 100
    })
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":1000000}').quantity).toBe(1000000)
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":1000001}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":1000000000}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":0}')).toBeNull()
  })

  it('rejects invalid JSON and non-object roots', () => {
    expect(parsePurchaseMemo('not json')).toBeNull()
    expect(parsePurchaseMemo('')).toBeNull()
    expect(parsePurchaseMemo(null)).toBeNull()
    expect(parsePurchaseMemo('[]')).toBeNull()
    expect(parsePurchaseMemo('"alice/managed-hosting"')).toBeNull()
    expect(parsePurchaseMemo('null')).toBeNull()
  })

  it('rejects missing, unsafe and malformed product references', () => {
    expect(parsePurchaseMemo('{"quantity":1}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"ab/managed-hosting","quantity":1}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"-alice/managed-hosting","quantity":1}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"alice/managed hosting","quantity":1}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting/extra","quantity":1}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"alice/","quantity":1}')).toBeNull()
    expect(parsePurchaseMemo('{"product":42,"quantity":1}')).toBeNull()
  })

  it('rejects missing, non-numeric and non-positive quantities', () => {
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting"}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":"2"}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":0}')).toBeNull()
    expect(parsePurchaseMemo('{"product":"alice/managed-hosting","quantity":-1}')).toBeNull()
  })
})

describe('product references and amounts', () => {
  it('parses author/permlink references and rejects malformed ones', () => {
    expect(parseProductRef('Alice/managed-hosting')).toEqual({
      author: 'alice',
      permlink: 'managed-hosting'
    })
    expect(parseProductRef('alice/a/b')).toBeNull()
    expect(parseProductRef('ab/post')).toBeNull()
    expect(parseProductRef('alice/')).toBeNull()
    expect(parseProductRef('alice')).toBeNull()
    expect(parseProductRef(null)).toBeNull()
  })

  it('builds stable keys and safe display fallbacks', () => {
    expect(productKey({ author: 'Alice', permlink: 'Managed-Hosting' })).toBe('alice/managed-hosting')
    expect(productKey('alice/managed-hosting')).toBe('alice/managed-hosting')
    expect(productKey('bad ref')).toBe('')
    expect(productRefLabel({ author: 'Alice', permlink: 'managed-hosting' })).toBe('alice/managed-hosting')
    expect(productRefLabel({ author: 'bad name', permlink: 'post' })).toBe('')
  })

  it('keeps chain amounts as strings', () => {
    expect(parseAmount('50.000 HBD')).toEqual({ value: '50.000', currency: 'HBD', label: '50.000 HBD' })
    expect(parseAmount('3 hive')).toEqual({ value: '3', currency: 'HIVE', label: '3 HIVE' })
    expect(parseAmount('50.000 USD')).toBeNull()
    expect(parseAmount(50)).toBeNull()
  })

  it('formats recurrences in hours and days', () => {
    expect(formatRecurrence(730)).toBe('30.4 days')
    expect(formatRecurrence(168)).toBe('7 days')
    expect(formatRecurrence(24)).toBe('1 day')
    expect(formatRecurrence(0)).toBe('')
  })
})

describe('history classification', () => {
  it('treats an outgoing product transfer as a purchase', () => {
    expect(orderFromHistoryRow(historyRow(), 'buyer')).toEqual({
      id: 'trx-1:1',
      kind: 'purchase',
      direction: 'out',
      counterparty: 'alice',
      author: 'alice',
      permlink: 'managed-hosting',
      quantity: 1,
      amount: '25.000 HBD',
      currency: 'HBD',
      timestamp: '2026-11-27T10:00:00',
      memo: MEMO,
      txid: 'trx-1',
      recurring: false,
      recurrenceHours: 0,
      remainingExecutions: null,
      block: 100,
      opInTrx: 0,
      virtual: false,
      virtualId: '100:0',
      vault: false
    })
  })

  it('exposes a usable transaction id for receipt links and drops virtual ids', () => {
    expect(orderFromHistoryRow(historyRow({ trxId: 'abc123' }), 'buyer').txid).toBe('abc123')
    expect(orderFromHistoryRow(historyRow({ trxId: '0000000000000000000000000000000000000000' }), 'buyer').txid).toBe('')
  })

  it('marks a Vault membership memo without importing the Vault crypto layer', () => {
    const memo = JSON.stringify({
      product: 'alice/membership',
      quantity: 1,
      banksia: { v: 1, plan: 'member', reader_key: 'p256:abc', sub: 'sub-1234567890123456', gift_for: null }
    })
    const order = orderFromHistoryRow(historyRow({
      memo,
      amount: '5.000 HBD'
    }), 'buyer')
    expect(order).toMatchObject({ vault: true, author: 'alice', permlink: 'membership', amount: '5.000 HBD' })
  })

  it('treats an incoming product transfer as a sale', () => {
    const order = orderFromHistoryRow(historyRow({
      from: 'someone',
      to: 'shop',
      amount: '9.500 HIVE',
      memo: '{"product":"shop/managed-hosting","quantity":1}'
    }), 'shop')
    expect(order).toMatchObject({
      kind: 'sale',
      direction: 'in',
      counterparty: 'someone',
      amount: '9.500 HIVE',
      currency: 'HIVE'
    })
  })

  it('treats a positive recurrent transfer as a plan, not a payment', () => {
    const order = orderFromHistoryRow(historyRow({
      op: 'recurrent_transfer',
      from: 'buyer',
      to: 'alice',
      recurrence: 730,
      executions: 11
    }), 'buyer')
    expect(order).toMatchObject({
      kind: 'plan',
      direction: 'out',
      recurring: true,
      recurrenceHours: 730,
      txid: 'trx-1',
      virtual: false
    })
  })

  it('treats a fill_recurrent_transfer as a real recurring payment', () => {
    const order = orderFromHistoryRow(historyRow({
      index: 7,
      trxId: ZERO_TXID,
      block: 200,
      opInTrx: 1,
      virtualOp: 1,
      op: 'fill_recurrent_transfer',
      from: 'buyer',
      to: 'alice',
      amount: '25.000 HBD',
      remainingExecutions: 9
    }), 'buyer')
    expect(order).toMatchObject({
      id: '200:1',
      kind: 'purchase',
      direction: 'out',
      recurring: true,
      remainingExecutions: 9,
      txid: '',
      block: 200,
      opInTrx: 1,
      virtual: true,
      virtualId: '200:1'
    })
    expect(order.recurrenceHours).toBe(0)
  })

  it('classifies an incoming fill_recurrent_transfer as a sale', () => {
    const order = orderFromHistoryRow(historyRow({
      trxId: ZERO_TXID,
      block: 201,
      opInTrx: 2,
      op: 'fill_recurrent_transfer',
      from: 'someone',
      to: 'shop',
      amount: '9.500 HIVE',
      memo: '{"product":"shop/managed-hosting","quantity":1}',
      remainingExecutions: 3
    }), 'shop')
    expect(order).toMatchObject({ kind: 'sale', direction: 'in', virtual: true, remainingExecutions: 3 })
  })

  it('treats a failed recurrent transfer as a failed renewal', () => {
    const order = orderFromHistoryRow(historyRow({
      trxId: ZERO_TXID,
      block: 300,
      opInTrx: 1,
      op: 'failed_recurrent_transfer',
      from: 'buyer',
      to: 'alice',
      amount: '25.000 HBD',
      remainingExecutions: 4
    }), 'buyer')
    expect(order).toMatchObject({
      id: '300:1',
      kind: 'failed',
      direction: 'out',
      recurring: true,
      remainingExecutions: 4,
      txid: '',
      virtual: true
    })
  })

  it('keeps a zero-amount recurrent transfer as a cancellation, not a plan', () => {
    expect(orderFromHistoryRow(historyRow({
      op: 'recurrent_transfer',
      amount: '0.000 HBD',
      recurrence: 730
    }), 'buyer')).toBeNull()
  })

  it('ignores non-product memos, unrelated accounts, zero amounts and malformed rows', () => {
    expect(orderFromHistoryRow(historyRow({ memo: 'thanks!' }), 'buyer')).toBeNull()
    expect(orderFromHistoryRow(historyRow({ memo: '{"product":"alice/managed-hosting"}' }), 'buyer')).toBeNull()
    expect(orderFromHistoryRow(historyRow({ from: 'a', to: 'b' }), 'buyer')).toBeNull()
    expect(orderFromHistoryRow(historyRow({ to: 'shop' }), 'shop')).toBeNull()
    expect(orderFromHistoryRow(historyRow({ amount: '0.000 HBD' }), 'buyer')).toBeNull()
    expect(orderFromHistoryRow(historyRow({ amount: '25.000 USD' }), 'buyer')).toBeNull()
    expect(orderFromHistoryRow(historyRow({ op: 'vote' }), 'buyer')).toBeNull()
    expect(orderFromHistoryRow(null, 'buyer')).toBeNull()
  })
})

describe('collectOrders', () => {
  it('dedupes rows by trx_id and index and sorts newest first', () => {
    const rows = [
      historyRow({ index: 1, trxId: 'old', timestamp: '2026-11-20T10:00:00' }),
      historyRow({ index: 2, trxId: 'new', timestamp: '2026-11-27T10:00:00' }),
      historyRow({ index: 2, trxId: 'new', timestamp: '2026-11-27T10:00:00' }),
      historyRow({ index: 3, trxId: 'new', timestamp: '2026-11-27T10:00:00', memo: 'not a product' })
    ]
    const { purchases, sales } = collectOrders(rows, 'buyer')
    expect(purchases.map(order => order.id)).toEqual(['new:2', 'old:1'])
    expect(sales).toEqual([])
  })

  it('keeps the same transaction id when the history indexes differ', () => {
    const rows = [
      historyRow({ index: 4, trxId: 'same' }),
      historyRow({ index: 5, trxId: 'same', timestamp: '2026-11-27T11:00:00' })
    ]
    const { purchases } = collectOrders(rows, 'buyer')
    expect(purchases.map(order => order.id)).toEqual(['same:5', 'same:4'])
  })

  it('splits purchases and sales and ignores non-product rows', () => {
    const rows = [
      historyRow({ index: 1, trxId: 'buy', from: 'buyer', to: 'alice' }),
      historyRow({ index: 2, trxId: 'sell', from: 'someone', to: 'buyer', memo: '{"product":"buyer/managed-hosting","quantity":1}' }),
      historyRow({ index: 3, trxId: 'other', from: 'a', to: 'b' }),
      historyRow({ index: 4, trxId: 'chat', memo: 'hello' })
    ]
    const { purchases, sales } = collectOrders(rows, 'buyer')
    expect(purchases.map(order => order.id)).toEqual(['buy:1'])
    expect(sales.map(order => order.id)).toEqual(['sell:2'])
  })

  it('returns empty lists for missing or non-array input', () => {
    expect(collectOrders(null, 'buyer')).toEqual({ purchases: [], sales: [], failures: [] })
    expect(collectOrders([], 'buyer')).toEqual({ purchases: [], sales: [], failures: [] })
  })

  it('keeps plans out of purchases and surfaces failed renewals', () => {
    const rows = [
      historyRow({ index: 1, trxId: 'plan', op: 'recurrent_transfer', recurrence: 730, executions: 12 }),
      historyRow({ index: 2, trxId: 'buy', timestamp: '2026-11-27T10:00:00' }),
      historyRow({
        index: 3,
        trxId: ZERO_TXID,
        block: 400,
        opInTrx: 1,
        op: 'failed_recurrent_transfer',
        timestamp: '2026-11-28T10:00:00',
        remainingExecutions: 2
      })
    ]
    const { purchases, sales, failures } = collectOrders(rows, 'buyer')
    expect(purchases.map(order => order.id)).toEqual(['buy:2'])
    expect(sales).toEqual([])
    expect(failures.map(order => order.id)).toEqual(['400:1'])
  })

  it('dedupes virtual operations by block and op_in_trx', () => {
    const fill = {
      trxId: ZERO_TXID,
      block: 500,
      opInTrx: 3,
      virtualOp: 1,
      op: 'fill_recurrent_transfer',
      remainingExecutions: 8
    }
    const rows = [
      historyRow({ ...fill, index: 10 }),
      historyRow({ ...fill, index: 11 })
    ]
    const { purchases } = collectOrders(rows, 'buyer')
    expect(purchases.map(order => order.id)).toEqual(['500:3'])
  })

  it('finds a purchase only when the buyer paid for that product', () => {
    const rows = [
      historyRow({ index: 1, trxId: 'buy', from: 'buyer', to: 'alice' }),
      historyRow({ index: 2, trxId: 'sell', from: 'someone', to: 'buyer', memo: '{"product":"buyer/other","quantity":1}' })
    ]
    expect(findProductPurchase(rows, 'buyer', { author: 'Alice', permlink: 'managed-hosting' }))
      .toMatchObject({ id: 'buy:1', kind: 'purchase', amount: '25.000 HBD' })
    expect(findProductPurchase(rows, 'buyer', { author: 'alice', permlink: 'another' })).toBeNull()
    expect(findProductPurchase(rows, 'someone', { author: 'alice', permlink: 'managed-hosting' })).toBeNull()
    expect(findProductPurchase(null, 'buyer', { author: 'alice', permlink: 'managed-hosting' })).toBeNull()
  })

  it('finds a covering purchase even after a later underpayment', () => {
    const product = { author: 'alice', permlink: 'managed-hosting', price: 25, currency: 'HIVE:HBD' }
    const rows = [
      historyRow({ index: 1, trxId: 'valid', timestamp: '2026-11-26T10:00:00', from: 'buyer', to: 'alice', amount: '25.000 HBD' }),
      historyRow({ index: 2, trxId: 'tiny', timestamp: '2026-11-27T10:00:00', from: 'buyer', to: 'alice', amount: '0.001 HBD' })
    ]
    expect(findProductPurchase(rows, 'buyer', product)).toMatchObject({ id: 'tiny:2' })
    expect(findCoveredProductPurchase(rows, 'buyer', product)).toMatchObject({ id: 'valid:1' })
  })

  it('counts a fill renewal as a purchase but not a plan creation', () => {
    const fill = historyRow({
      trxId: ZERO_TXID,
      block: 600,
      opInTrx: 1,
      op: 'fill_recurrent_transfer',
      remainingExecutions: 5
    })
    const plan = historyRow({ trxId: 'plan', op: 'recurrent_transfer', recurrence: 730 })
    const product = { author: 'Alice', permlink: 'managed-hosting' }
    expect(findProductPurchase([fill], 'buyer', product)).toMatchObject({ id: '600:1', kind: 'purchase' })
    expect(findProductPurchase([plan], 'buyer', product)).toBeNull()
  })
})

describe('orderAmountCoversProduct', () => {
  const product = { price: 25, ticker: 'HBD', currency: 'HIVE:HBD' }

  it('accepts an exact payment and an overpayment in the same currency', () => {
    expect(orderAmountCoversProduct({ amount: '25.000 HBD', quantity: 1 }, product)).toBe(true)
    expect(orderAmountCoversProduct({ amount: '30.000 HBD', quantity: 1 }, product)).toBe(true)
    expect(orderAmountCoversProduct({ amount: '50.000 HBD', quantity: 2 }, product)).toBe(true)
    expect(orderAmountCoversProduct({ amount: '25.000 HIVE', quantity: 1 }, {
      price: 25,
      currency: 'HIVE:HIVE'
    })).toBe(true)
  })

  it('rejects short payments, currency mismatches and unparseable sides', () => {
    expect(orderAmountCoversProduct({ amount: '24.999 HBD', quantity: 1 }, product)).toBe(false)
    expect(orderAmountCoversProduct({ amount: '25.000 HIVE', quantity: 1 }, product)).toBe(false)
    expect(orderAmountCoversProduct({ amount: 'not an amount', quantity: 1 }, product)).toBe(false)
    expect(orderAmountCoversProduct({ amount: '25.000 HBD', quantity: 1 }, { price: NaN })).toBe(false)
    expect(orderAmountCoversProduct({ amount: '25.000 HBD', quantity: 1 }, null)).toBe(false)
    expect(orderAmountCoversProduct(null, product)).toBe(false)
  })
})

describe('subscriptionFromRecurrent', () => {
  it('parses an active recurring transfer row', () => {
    expect(subscriptionFromRecurrent(recurrentRow())).toEqual({
      id: '501',
      to: 'alice',
      from: 'buyer',
      amount: '50.000 HBD',
      currency: 'HBD',
      memo: MEMO,
      recurrenceHours: 730,
      remainingExecutions: 11,
      nextExecution: '2026-12-27T10:00:00',
      pairId: 77,
      product: { author: 'alice', permlink: 'managed-hosting' },
      vault: false
    })
  })

  it('recognises a Vault membership recurring transfer', () => {
    const memo = JSON.stringify({
      product: 'alice/membership',
      quantity: 1,
      banksia: { v: 1, plan: 'member', reader_key: 'p256:abc', sub: 'sub-1234567890123456', gift_for: null }
    })
    expect(subscriptionFromRecurrent(recurrentRow({
      memo,
      amount: '5.000 HBD'
    }))).toMatchObject({ vault: true, product: { author: 'alice', permlink: 'membership' } })
  })

  it('defaults an absent pair id to zero and a missing count to null', () => {
    const subscription = subscriptionFromRecurrent(recurrentRow({
      pair_id: undefined,
      remaining_executions: undefined
    }))
    expect(subscription.pairId).toBe(0)
    expect(subscription.remainingExecutions).toBeNull()
  })

  it('rejects cancelled, malformed and non-product rows', () => {
    expect(subscriptionFromRecurrent(recurrentRow({ amount: '0.000 HBD' }))).toBeNull()
    expect(subscriptionFromRecurrent(recurrentRow({ memo: 'not a product' }))).toBeNull()
    expect(subscriptionFromRecurrent(recurrentRow({ recurrence: 0 }))).toBeNull()
    expect(subscriptionFromRecurrent(recurrentRow({ from: 'ab' }))).toBeNull()
    expect(subscriptionFromRecurrent(null)).toBeNull()
  })
})

describe('buildCancelOperation', () => {
  it('builds the exact HF28 cancellation with pair_id and executions 2', () => {
    const subscription = subscriptionFromRecurrent(recurrentRow())
    expect(buildCancelOperation(subscription, 'buyer')).toEqual([
      'recurrent_transfer',
      {
        to: 'alice',
        from: 'buyer',
        amount: '0.000 HBD',
        memo: MEMO,
        recurrence: 730,
        executions: 2,
        extensions: [{ type: 1, value: { pair_id: 77 } }]
      }
    ])
  })

  it('uses empty extensions when the pair id is zero', () => {
    const subscription = subscriptionFromRecurrent(recurrentRow({ pair_id: 0, amount: '2.500 HIVE' }))
    expect(buildCancelOperation(subscription, 'buyer')).toEqual([
      'recurrent_transfer',
      {
        to: 'alice',
        from: 'buyer',
        amount: '0.000 HIVE',
        memo: MEMO,
        recurrence: 730,
        executions: 2,
        extensions: []
      }
    ])
  })

  it('accepts a case-insensitive username but refuses another account', () => {
    const subscription = subscriptionFromRecurrent(recurrentRow())
    expect(buildCancelOperation(subscription, 'Buyer')[1].from).toBe('buyer')
    expect(buildCancelOperation(subscription, 'alice')).toBeNull()
    expect(buildCancelOperation(subscription, '')).toBeNull()
  })

  it('returns null for zero-amount, malformed and incomplete subscriptions', () => {
    const subscription = subscriptionFromRecurrent(recurrentRow())
    expect(buildCancelOperation({ ...subscription, amount: '0.000 HBD' }, 'buyer')).toBeNull()
    expect(buildCancelOperation({ ...subscription, memo: '' }, 'buyer')).toBeNull()
    expect(buildCancelOperation({ ...subscription, recurrenceHours: 0 }, 'buyer')).toBeNull()
    expect(buildCancelOperation(null, 'buyer')).toBeNull()
  })
})
