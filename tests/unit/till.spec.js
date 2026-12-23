import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TillPage from 'src/pages/till.vue'

import {
  TILL_MAX_CATALOG,
  TILL_MAX_SALES,
  TILL_STORAGE_KEY,
  archiveCatalogItem,
  createCatalogItem,
  createSale,
  dailyClose,
  dailyCloseToCsv,
  emptyTillLedger,
  findSale,
  loadTillLedger,
  markPaid,
  mergeTillLedgers,
  mergeTillLedgersDetailed,
  saveTillLedgerDetailed,
  markSalePaidByReference,
  markSaleUnmatched,
  matchIncomingTransfer,
  normalizeIncomingTransfers,
  parseTransferRowsText,
  receiptData,
  receiptText,
  recordInvoice,
  recordManualPayment,
  recordPaidFromPos,
  refundSale,
  refundTransferOperation,
  saveTillLedger,
  tillAssetFromPosCurrency,
  tillStorageKey,
  updateCatalogItem,
  updateTillSettings,
  voidSale
} from 'src/services/shop/till'

const NOW = Date.UTC(2026, 11, 22, 12, 0, 0)
const ALICE = 'alice'
const BOB = 'bob'

function memoryStorage () {
  const data = new Map()
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
    clear: () => data.clear()
  }
}

function setupItem (ledger, overrides = {}) {
  const result = createCatalogItem(ledger, {
    name: 'Coffee',
    sku: 'COF-1',
    price: { asset: 'HBD', amount: 3.5 },
    ...overrides
  }, { now: NOW })
  expect(result.ok).toBe(true)
  return result
}

function setupSale (ledger = emptyTillLedger(ALICE), overrides = {}, now = NOW) {
  const result = createSale(ledger, {
    account: ALICE,
    asset: 'HBD',
    memo: 'Table 4',
    items: [{ name: 'Coffee', quantity: 2, unitPrice: 5 }],
    ...overrides
  }, { now })
  expect(result.ok).toBe(true)
  return result
}

function setupPaidSale (overrides = {}, paymentOverrides = {}) {
  const created = setupSale(undefined, overrides)
  const paid = markSalePaidByReference(created.ledger, {
    saleId: created.sale.id,
    txId: 'tx-paid',
    from: BOB,
    amount: created.sale.total.amount,
    asset: created.sale.total.asset,
    method: 'bridge',
    ...paymentOverrides
  }, { now: NOW + 1000 })
  expect(paid.ok).toBe(true)
  return paid
}

describe('till catalog', () => {
  it('creates, updates and archives catalog items with normalized values', () => {
    const created = setupItem(emptyTillLedger(ALICE), { name: '  Coffee  ', sku: ' COF-1 ' })
    const item = created.item
    expect(item.id).toMatch(/^item-/)
    expect(item.name).toBe('Coffee')
    expect(item.sku).toBe('COF-1')
    expect(item.price).toEqual({ asset: 'HBD', amount: 3.5 })
    expect(item.active).toBe(true)
    expect(item.createdAt).toBe(NOW)
    expect(item.updatedAt).toBe(NOW)

    const updated = updateCatalogItem(created.ledger, {
      id: item.id,
      name: 'Iced Coffee',
      price: { asset: 'HBD', amount: 4 }
    }, { now: NOW + 500 })
    expect(updated.ok).toBe(true)
    expect(updated.item.name).toBe('Iced Coffee')
    expect(updated.item.sku).toBe('COF-1')
    expect(updated.item.price).toEqual({ asset: 'HBD', amount: 4 })
    expect(updated.item.createdAt).toBe(NOW)
    expect(updated.item.updatedAt).toBe(NOW + 500)

    const archived = archiveCatalogItem(updated.ledger, { id: item.id }, { now: NOW + 900 })
    expect(archived.ok).toBe(true)
    expect(archived.item.active).toBe(false)
    expect(archived.ledger.catalog[0].active).toBe(false)

    // Archiving twice is a harmless no-op.
    const again = archiveCatalogItem(archived.ledger, { id: item.id }, { now: NOW + 1000 })
    expect(again.ok).toBe(true)
  })

  it('rejects invalid items, missing ids and caps the catalog at 200 items', () => {
    const empty = emptyTillLedger(ALICE)
    expect(createCatalogItem(empty, { name: '', price: { asset: 'HBD', amount: 1 } }, { now: NOW }).ok).toBe(false)
    expect(createCatalogItem(empty, { name: 'Bad price', price: { asset: 'HBD', amount: 0 } }, { now: NOW }).ok).toBe(false)
    expect(createCatalogItem(empty, { name: 'Bad asset', price: { asset: 'DOGE', amount: 1 } }, { now: NOW }).ok).toBe(false)
    expect(updateCatalogItem(empty, { id: 'missing', name: 'Nope' }, { now: NOW }).ok).toBe(false)
    expect(archiveCatalogItem(empty, { id: 'missing' }, { now: NOW }).ok).toBe(false)

    let ledger = empty
    for (let index = 0; index < TILL_MAX_CATALOG; index += 1) {
      const result = createCatalogItem(ledger, {
        name: `Item ${index}`,
        price: { asset: 'HBD', amount: 1 }
      }, { now: NOW + index })
      expect(result.ok).toBe(true)
      ledger = result.ledger
    }
    expect(ledger.catalog).toHaveLength(TILL_MAX_CATALOG)
    const overflow = createCatalogItem(ledger, { name: 'Overflow', price: { asset: 'HBD', amount: 1 } }, { now: NOW })
    expect(overflow.ok).toBe(false)
    expect(overflow.ledger).toBe(ledger)
  })
})

describe('till sales and ledger storage', () => {
  it('computes totals, catalog lines, sale refs and asset checks', () => {
    const itemResult = setupItem(emptyTillLedger(ALICE))
    const created = createSale(itemResult.ledger, {
      account: ALICE,
      asset: 'HBD',
      memo: ' Two coffees ',
      items: [
        { itemId: itemResult.item.id, quantity: 2 },
        { name: 'Beans', quantity: 3, unitPrice: 1.25 }
      ]
    }, { now: NOW })
    expect(created.ok).toBe(true)
    const sale = created.sale
    expect(sale.saleRef).toBe('TILL-20261222-0001')
    expect(sale.status).toBe('open')
    expect(sale.memo).toBe('Two coffees')
    expect(sale.items).toEqual([
      { itemId: itemResult.item.id, name: 'Coffee', quantity: 2, unitPrice: 3.5, subtotal: 7 },
      { name: 'Beans', quantity: 3, unitPrice: 1.25, subtotal: 3.75 }
    ])
    expect(sale.total).toEqual({ asset: 'HBD', amount: 10.75 })
    expect(created.ledger.settings.nextNumber).toBe(2)

    const next = createSale(created.ledger, {
      account: ALICE,
      asset: 'HBD',
      items: [{ name: 'Tea', quantity: 1, unitPrice: 2 }]
    }, { now: NOW + 5000 })
    expect(next.sale.saleRef).toBe('TILL-20261222-0002')

    expect(createSale(created.ledger, {
      account: 'Not A Hive Account!',
      items: [{ name: 'Tea', quantity: 1, unitPrice: 2 }]
    }, { now: NOW }).ok).toBe(false)
    expect(createSale(created.ledger, {
      account: ALICE,
      asset: 'HIVE',
      items: [{ itemId: itemResult.item.id, quantity: 1 }]
    }, { now: NOW }).ok).toBe(false)
    expect(createSale(created.ledger, {
      account: ALICE,
      items: [{ itemId: 'missing-item', quantity: 1 }]
    }, { now: NOW }).ok).toBe(false)
    expect(createSale(created.ledger, {
      account: ALICE,
      asset: 'HBD',
      items: [{ name: 'Free', quantity: 1, unitPrice: 0 }]
    }, { now: NOW }).ok).toBe(false)
    expect(createSale(created.ledger, { account: ALICE, items: [] }, { now: NOW }).ok).toBe(false)
  })

  it('uses defaultAsset when no sale asset is supplied and can update it', () => {
    const empty = emptyTillLedger(ALICE)
    const updated = updateTillSettings(empty, { defaultAsset: 'hive' }, { now: NOW })
    expect(updated.ok).toBe(true)
    expect(updated.ledger.settings.defaultAsset).toBe('HIVE')
    expect(updateTillSettings(updated.ledger, { defaultAsset: 'NOPE' }, { now: NOW }).ok).toBe(false)
    const sale = setupSale(updated.ledger, { asset: undefined, items: [{ name: 'Tea', quantity: 1, unitPrice: 2.5 }] })
    expect(sale.sale.total).toEqual({ asset: 'HIVE', amount: 2.5 })
  })

  it('bounds the sales ledger at 500 entries without resetting sale numbers', () => {
    let ledger = emptyTillLedger(ALICE)
    let lastSale = null
    for (let index = 0; index < TILL_MAX_SALES + 1; index += 1) {
      const created = setupSale(ledger, {
        asset: 'HBD',
        items: [{ name: 'Tea', quantity: 1, unitPrice: 1 }]
      }, NOW + index * 1000)
      ledger = created.ledger
      lastSale = created.sale
    }
    expect(ledger.sales).toHaveLength(TILL_MAX_SALES)
    expect(lastSale.saleRef).toBe('TILL-20261222-0501')
    expect(ledger.sales[0].id).toBe(lastSale.id)
    expect(ledger.sales.some(sale => sale.saleRef === 'TILL-20261222-0001')).toBe(false)
    expect(ledger.settings.nextNumber).toBe(502)
  })

  it('persists per account, survives corrupt data and trims malformed records on load', () => {
    const storage = memoryStorage()
    const ledgerResult = setupSale(undefined, { items: [{ name: 'Tea', quantity: 2, unitPrice: 2.5 }] })
    const withItem = setupItem(ledgerResult.ledger, { price: { asset: 'HIVE', amount: 1.25 } })
    const invoiced = recordInvoice(withItem.ledger, {
      saleId: ledgerResult.sale.id,
      invoice: { rHash: 'hash-1', paymentRequest: 'lnbc1', amountSats: 5000, memo: 'Tea' }
    }, { now: NOW + 10 })
    expect(invoiced.ok).toBe(true)

    expect(saveTillLedger(invoiced.ledger, { storage })).toBe(true)
    expect(tillStorageKey(ALICE)).toBe(`${TILL_STORAGE_KEY}:${ALICE}`)
    expect(storage.getItem('banksia.till.v1:alice')).toContain('TILL-20261222-0001')
    const loaded = loadTillLedger(ALICE, { storage })
    expect(loaded.account).toBe(ALICE)
    expect(loaded.catalog).toHaveLength(1)
    expect(loaded.sales).toHaveLength(1)
    expect(loaded.sales[0].invoice.rHash).toBe('hash-1')
    expect(loaded.settings.nextNumber).toBe(2)
    expect(loadTillLedger(BOB, { storage }).sales).toHaveLength(0)

    storage.setItem(tillStorageKey(ALICE), '{not json')
    expect(loadTillLedger(ALICE, { storage }).sales).toHaveLength(0)
    expect(loadTillLedger(ALICE, { storage }).account).toBe(ALICE)

    const corrupt = {
      version: 99,
      account: ALICE,
      settings: { account: ALICE, defaultAsset: 'DOGE', nextNumber: -3 },
      catalog: [
        { id: 'good', name: 'Good', price: { asset: 'HBD', amount: 2 }, active: true, createdAt: NOW },
        { id: 'bad', name: '', price: { asset: 'HBD', amount: 2 } },
        { id: 'good', name: 'Duplicate', price: { asset: 'HBD', amount: 2 } }
      ],
      sales: [
        { id: 'sale-good', saleRef: 'TILL-20261222-0007', createdAt: NOW, items: [{ name: 'Tea', quantity: 1, unitPrice: 2, subtotal: 2 }], total: { asset: 'HBD', amount: 2 }, status: 'paid', payment: { method: 'manual', amount: 2, asset: 'HBD' } },
        { id: 'sale-bad', saleRef: 'BAD', createdAt: NOW, items: [], total: { asset: 'HBD', amount: 2 }, status: 'paid' },
        { id: 'sale-bad-status', saleRef: 'TILL-20261222-0008', createdAt: NOW, items: [{ name: 'Tea', quantity: 1, unitPrice: 2, subtotal: 2 }], total: { asset: 'HBD', amount: 2 }, status: 'weird' }
      ]
    }
    storage.setItem(tillStorageKey(ALICE), JSON.stringify(corrupt))
    const normalized = loadTillLedger(ALICE, { storage })
    expect(normalized.catalog).toHaveLength(1)
    expect(normalized.catalog[0].id).toBe('good')
    expect(normalized.sales).toHaveLength(1)
    expect(normalized.sales[0].id).toBe('sale-good')
    expect(normalized.settings).toEqual({ account: ALICE, defaultAsset: 'HBD', nextNumber: 8 })

    expect(loadTillLedger(ALICE, { storage: null }).sales).toHaveLength(0)
    expect(saveTillLedger(invoiced.ledger, { storage: { setItem: () => { throw new Error('quota') } } })).toBe(false)
    expect(saveTillLedger(emptyTillLedger(''), { storage })).toBe(false)
  })
})

describe('till payments and statuses', () => {
  it('stores invoices and marks sales paid by reference or manually', () => {
    const created = setupSale()
    const invoiced = recordInvoice(created.ledger, {
      saleId: created.sale.id,
      invoice: { rHash: ' invoice-hash ', paymentRequest: 'lnbc1', memo: 'Table 4 TILL-20261222-0001' }
    }, { now: NOW + 100 })
    expect(invoiced.ok).toBe(true)
    expect(invoiced.sale.status).toBe('invoice')
    expect(invoiced.sale.invoice.rHash).toBe('invoice-hash')
    expect(recordInvoice(invoiced.ledger, { saleId: created.sale.id, invoice: {} }, { now: NOW }).ok).toBe(false)
    expect(recordInvoice(created.ledger, { saleId: 'missing', invoice: { rHash: 'x' } }, { now: NOW }).ok).toBe(false)

    expect(markSalePaidByReference(invoiced.ledger, {
      saleId: created.sale.id,
      txId: '',
      amount: 10,
      asset: 'HBD'
    }, { now: NOW }).ok).toBe(false)
    expect(markSalePaidByReference(invoiced.ledger, {
      saleId: created.sale.id,
      txId: 'tx',
      amount: 5,
      asset: 'HBD'
    }, { now: NOW }).ok).toBe(false)
    expect(markSalePaidByReference(invoiced.ledger, {
      saleId: created.sale.id,
      txId: 'tx',
      amount: 10,
      asset: 'HIVE'
    }, { now: NOW }).ok).toBe(false)
    expect(markSalePaidByReference(invoiced.ledger, {
      saleId: created.sale.id,
      txId: 'tx',
      from: 'not valid!',
      amount: 10,
      asset: 'HBD'
    }, { now: NOW }).ok).toBe(false)

    const paid = markSalePaidByReference(invoiced.ledger, {
      saleId: created.sale.id,
      txId: ' tx-hash ',
      from: '@Bob',
      amount: 10,
      asset: 'HBD',
      method: 'bridge'
    }, { now: NOW + 1000 })
    expect(paid.ok).toBe(true)
    expect(paid.sale.status).toBe('paid')
    expect(paid.sale.payment).toEqual({
      method: 'bridge',
      txId: 'tx-hash',
      from: 'bob',
      amount: 10,
      asset: 'HBD',
      matchedAt: NOW + 1000
    })
    expect(markSalePaidByReference(paid.ledger, {
      saleId: created.sale.id,
      txId: 'tx2',
      amount: 10,
      asset: 'HBD'
    }, { now: NOW }).ok).toBe(false)

    const manualInput = setupSale()
    const manual = recordManualPayment(manualInput.ledger, {
      saleId: manualInput.sale.id,
      amount: 12,
      asset: 'HBD'
    }, { now: NOW + 2000 })
    expect(manual.ok).toBe(true)
    expect(manual.sale.status).toBe('paid')
    expect(manual.sale.payment).toEqual({ method: 'manual', amount: 12, asset: 'HBD', matchedAt: NOW + 2000 })

    const alias = setupSale()
    const aliased = markPaid(alias.ledger, {
      saleId: alias.sale.id,
      txId: 'tx-alias',
      amount: alias.sale.total.amount,
      asset: 'HBD'
    }, { now: NOW })
    expect(aliased.ok).toBe(true)
    expect(aliased.sale.status).toBe('paid')
  })

  it('supports unmatched and void transitions without bypassing paid/refunded guards', () => {
    const created = setupSale()
    const unmatched = markSaleUnmatched(created.ledger, { saleId: created.sale.id, reason: 'No memo' }, { now: NOW + 10 })
    expect(unmatched.ok).toBe(true)
    expect(unmatched.sale.status).toBe('unmatched')
    expect(unmatched.sale.unmatchedReason).toBe('No memo')
    const voided = voidSale(unmatched.ledger, { saleId: created.sale.id, reason: 'Walked away' }, { now: NOW + 20 })
    expect(voided.ok).toBe(true)
    expect(voided.sale.status).toBe('void')
    expect(voided.sale.voidedAt).toBe(NOW + 20)
    expect(markSalePaidByReference(voided.ledger, {
      saleId: created.sale.id,
      txId: 'tx',
      amount: 10,
      asset: 'HBD'
    }, { now: NOW }).ok).toBe(false)

    const paid = setupPaidSale()
    expect(voidSale(paid.ledger, { saleId: paid.sale.id }, { now: NOW }).ok).toBe(false)
    const refunded = refundSale(paid.ledger, { saleId: paid.sale.id, reason: 'Wrong order' }, { now: NOW + 2000 })
    expect(refunded.ok).toBe(true)
    expect(voidSale(refunded.ledger, { saleId: paid.sale.id }, { now: NOW }).ok).toBe(false)
    expect(markSalePaidByReference(refunded.ledger, {
      saleId: paid.sale.id,
      txId: 'late',
      amount: 10,
      asset: 'HBD'
    }, { now: NOW }).ok).toBe(false)
    expect(markSaleUnmatched(paid.ledger, { saleId: paid.sale.id }, { now: NOW }).ok).toBe(false)
  })
})

describe('till incoming transfer matching', () => {
  const rawRow = (overrides = {}, bodyOverrides = {}) => ({
    tx: {
      trx_id: 'tx1',
      timestamp: '2026-12-22T12:05:00',
      block: 100,
      op_in_trx: 1,
      op: ['transfer', {
        from: BOB,
        to: ALICE,
        amount: '10.000 HBD',
        memo: 'Order TILL-20261222-0001 thanks',
        ...bodyOverrides
      }],
      ...overrides
    }
  })

  it('finds exact, ambiguous and near matches without marking anything', () => {
    const created = setupSale()
    const sale = created.sale
    const exact = matchIncomingTransfer({ transfers: [rawRow()], sale, account: ALICE })
    expect(exact.ambiguous).toBe(false)
    expect(exact.matches).toHaveLength(1)
    expect(exact.match).toMatchObject({ txId: 'tx1', from: BOB, to: ALICE, amount: 10, asset: 'HBD' })
    expect(exact.nearMatches).toHaveLength(0)
    expect(created.ledger.sales[0].status).toBe('open')

    // Recipient filter rejects transfers to someone else.
    expect(matchIncomingTransfer({ transfers: [rawRow({}, { to: 'carol' })], sale, account: ALICE }).matches).toHaveLength(0)

    // Two distinct exact transfers are ambiguous and never auto-picked.
    const ambiguous = matchIncomingTransfer({
      transfers: [rawRow(), rawRow({ trx_id: 'tx2' })],
      sale,
      account: ALICE
    })
    expect(ambiguous.ambiguous).toBe(true)
    expect(ambiguous.match).toBeNull()
    expect(ambiguous.matches).toHaveLength(2)

    const low = matchIncomingTransfer({ transfers: [rawRow({}, { amount: '9.000 HBD' })], sale, account: ALICE })
    expect(low.match).toBeNull()
    expect(low.matches).toHaveLength(0)
    expect(low.nearMatches).toHaveLength(1)
    expect(low.nearMatches[0].reasons).toEqual(['amount'])

    const wrongAsset = matchIncomingTransfer({ transfers: [rawRow({}, { amount: '10.000 HIVE' })], sale, account: ALICE })
    expect(wrongAsset.match).toBeNull()
    expect(wrongAsset.nearMatches[0].reasons).toEqual(['asset'])

    const bothWrong = matchIncomingTransfer({ transfers: [rawRow({}, { amount: '5.000 HIVE' })], sale, account: ALICE })
    expect(bothWrong.nearMatches[0].reasons).toEqual(['asset', 'amount'])

    // Sale reference must be a whole token in the memo.
    const prefixAmbiguity = matchIncomingTransfer({
      transfers: [rawRow({}, { memo: 'Order TILL-20261222-00011' })],
      sale,
      account: ALICE
    })
    expect(prefixAmbiguity.matches).toHaveLength(0)
    expect(prefixAmbiguity.nearMatches).toHaveLength(0)

    const noRef = matchIncomingTransfer({
      transfers: [rawRow({}, { memo: 'Order without reference' })],
      sale,
      account: ALICE
    })
    expect(noRef.matches).toHaveLength(0)
    expect(noRef.nearMatches).toHaveLength(0)
  })

  it('normalizes plain objects and pasted JSON/CSV conservatively', () => {
    const plain = normalizeIncomingTransfers([
      { txId: 'tx-plain', from: '@Bob', to: '@Alice', amount: 10, asset: 'HBD', memo: 'TILL-20261222-0001' },
      { txId: 'tx-wrong-asset', from: BOB, to: ALICE, amount: 10, asset: 'SATS', memo: 'TILL-20261222-0001' },
      { txId: 'tx-bad-account', from: 'Bad!', to: ALICE, amount: '10.000 HBD', memo: 'TILL-20261222-0001' },
      { txId: '0000000000000000', from: BOB, to: ALICE, amount: '10.000 HBD', memo: 'zero txid' }
    ], { account: ALICE })
    expect(plain).toHaveLength(2)
    expect(plain[0]).toMatchObject({ txId: 'tx-plain', from: BOB, to: ALICE, amount: 10, asset: 'HBD' })
    expect(plain[1]).toMatchObject({ txId: '', from: BOB, to: ALICE })
    expect(normalizeIncomingTransfers('not a list')).toEqual([])

    const jsonText = JSON.stringify([{ tx: rawRow().tx }])
    const fromJson = parseTransferRowsText(jsonText, { account: ALICE })
    expect(fromJson).toHaveLength(1)
    expect(fromJson[0].txId).toBe('tx1')

    const csv = [
      'txid,from,to,amount,asset,memo,timestamp',
      'tx-csv,bob,alice,10.000 HBD,HBD,"Order TILL-20261222-0001",2026-12-22T12:06:00'
    ].join('\n')
    const fromCsv = parseTransferRowsText(csv, { account: ALICE })
    expect(fromCsv).toHaveLength(1)
    expect(fromCsv[0]).toMatchObject({ txId: 'tx-csv', from: BOB, to: ALICE, amount: 10, asset: 'HBD', memo: 'Order TILL-20261222-0001' })

    expect(parseTransferRowsText('{bad json', { account: ALICE })).toEqual([])
    expect(parseTransferRowsText('foo,bar\n1,2', { account: ALICE })).toEqual([])
    expect(parseTransferRowsText('', { account: ALICE })).toEqual([])

    const sale = setupSale().sale
    const matched = matchIncomingTransfer({ transfers: fromCsv, sale, account: ALICE })
    expect(matched.match?.txId).toBe('tx-csv')
  })
})

describe('till refunds and daily close', () => {
  it('records a negative refund entry and builds an explicit transfer operation only', () => {
    const paid = setupPaidSale({ items: [{ name: 'Coffee', quantity: 2, unitPrice: 5 }] })
    const refunded = refundSale(paid.ledger, {
      saleId: paid.sale.id,
      reason: 'Damaged cup'
    }, { now: NOW + 5000 })
    expect(refunded.ok).toBe(true)
    expect(refunded.sale.status).toBe('refunded')
    expect(refunded.sale.refundedAt).toBe(NOW + 5000)
    expect(refunded.sale.refundReason).toBe('Damaged cup')
    expect(refunded.refund).toMatchObject({
      saleRef: 'TILL-20261222-0002',
      status: 'refunded',
      refundOf: paid.sale.id,
      refundedAt: NOW + 5000,
      memo: 'Refund: Damaged cup',
      total: { asset: 'HBD', amount: -10 },
      payment: {}
    })
    expect(refunded.refund.items).toEqual([
      { name: 'Coffee', quantity: 2, unitPrice: 5, subtotal: -10 }
    ])
    expect(refunded.ledger.sales).toHaveLength(2)
    expect(findSale(refunded.ledger, paid.sale.id).status).toBe('refunded')
    expect(refunded.ledger.settings.nextNumber).toBe(3)

    expect(refundSale(refunded.ledger, { saleId: paid.sale.id }, { now: NOW }).ok).toBe(false)
    expect(refundSale(paid.ledger, { saleId: refunded.refund.id }, { now: NOW }).ok).toBe(false)
    expect(refundSale(refunded.ledger, { saleId: refunded.refund.id }, { now: NOW }).ok).toBe(false)
  })

  it('rejects refunding unpaid sales and refund entries, and builds safe transfer ops', () => {
    const open = setupSale()
    expect(refundSale(open.ledger, { saleId: open.sale.id }, { now: NOW }).ok).toBe(false)
    expect(refundTransferOperation(open.sale)).toBeNull()

    const paid = setupPaidSale()
    expect(refundTransferOperation(paid.sale)).toBeNull()
    const refunded = refundSale(paid.ledger, { saleId: paid.sale.id, reason: 'Returned' }, { now: NOW + 5000 })
    const op = refundTransferOperation(refunded.sale)
    expect(op).toEqual(['transfer', {
      from: ALICE,
      to: BOB,
      amount: '10.000 HBD',
      memo: 'Refund TILL-20261222-0001 - Returned'
    }])
    expect(refundTransferOperation(refunded.refund)).toBeNull()
    // Calling the builder must not modify the sale or ledger.
    const saleBefore = JSON.stringify(refunded.sale)
    const ledgerBefore = JSON.stringify(refunded.ledger)
    refundTransferOperation(refunded.sale)
    expect(JSON.stringify(refunded.sale)).toBe(saleBefore)
    expect(JSON.stringify(refunded.ledger)).toBe(ledgerBefore)

    // Unpaid/unknown payer or non-Hive asset cannot produce a transfer.
    const manualNoFrom = setupSale()
    const manualPaid = recordManualPayment(manualNoFrom.ledger, {
      saleId: manualNoFrom.sale.id,
      amount: 10,
      asset: 'HBD'
    }, { now: NOW + 1000 })
    const manualRefund = refundSale(manualPaid.ledger, { saleId: manualNoFrom.sale.id }, { now: NOW + 2000 })
    expect(refundTransferOperation(manualRefund.sale)).toBeNull()

    const hbdItem = createCatalogItem(emptyTillLedger(ALICE), {
      name: 'Stamp',
      price: { asset: 'SATS', amount: 1000 }
    }, { now: NOW })
    const satsSale = createSale(hbdItem.ledger, {
      account: ALICE,
      asset: 'SATS',
      items: [{ itemId: hbdItem.item.id, quantity: 1 }]
    }, { now: NOW })
    const satsPaid = markSalePaidByReference(satsSale.ledger, {
      saleId: satsSale.sale.id,
      txId: 'tx-sats',
      from: BOB,
      amount: 1000,
      asset: 'SATS'
    }, { now: NOW + 1000 })
    const satsRefund = refundSale(satsPaid.ledger, { saleId: satsSale.sale.id }, { now: NOW + 2000 })
    expect(refundTransferOperation(satsRefund.sale)).toBeNull()
  })

  it('summarizes a day by status/asset and exports CSV', () => {
    let ledger = emptyTillLedger(ALICE)
    const paySale = setupSale(ledger, { items: [{ name: 'Paid', quantity: 1, unitPrice: 10 }] }, NOW)
    ledger = paySale.ledger
    const paid = markSalePaidByReference(ledger, {
      saleId: paySale.sale.id,
      txId: 'tx-paid',
      from: BOB,
      amount: 10,
      asset: 'HBD'
    }, { now: NOW + 100 })
    ledger = paid.ledger
    const refunded = refundSale(ledger, { saleId: paySale.sale.id, reason: 'Return' }, { now: NOW + 200 })
    ledger = refunded.ledger

    const invoiceSale = setupSale(ledger, { items: [{ name: 'Invoice', quantity: 1, unitPrice: 5 }] }, NOW + 1000)
    ledger = recordInvoice(invoiceSale.ledger, {
      saleId: invoiceSale.sale.id,
      invoice: { rHash: 'inv-hash' }
    }, { now: NOW + 1100 }).ledger

    const openSale = setupSale(ledger, { asset: 'HIVE', items: [{ name: 'Open', quantity: 1, unitPrice: 2 }] }, NOW + 2000)
    ledger = openSale.ledger

    const voidSaleResult = setupSale(ledger, { items: [{ name: 'Void', quantity: 1, unitPrice: 100 }] }, NOW + 3000)
    ledger = voidSale(voidSaleResult.ledger, { saleId: voidSaleResult.sale.id }, { now: NOW + 3100 }).ledger

    const unmatchedSale = setupSale(ledger, { items: [{ name: 'Unmatched', quantity: 1, unitPrice: 1 }] }, NOW + 4000)
    ledger = markSaleUnmatched(unmatchedSale.ledger, { saleId: unmatchedSale.sale.id }, { now: NOW + 4100 }).ledger

    const otherDay = setupSale(ledger, { items: [{ name: 'Tomorrow', quantity: 1, unitPrice: 50 }] }, NOW + 24 * 60 * 60 * 1000)
    ledger = otherDay.ledger

    const report = dailyClose({ date: '2026-12-22', sales: ledger.sales, account: ALICE })
    expect(report.ok).toBe(true)
    expect(report.count).toBe(6)
    expect(report.netCount).toBe(5)
    expect(report.unmatchedCount).toBe(1)
    expect(report.byAsset).toEqual({ HBD: 6, HIVE: 2 })
    expect(report.byStatus).toEqual({
      open: { count: 1, byAsset: { HIVE: 2 } },
      invoice: { count: 1, byAsset: { HBD: 5 } },
      unmatched: { count: 1, byAsset: { HBD: 1 } },
      void: { count: 1, byAsset: { HBD: 100 } },
      refunded: { count: 2, byAsset: { HBD: 0 } }
    })
    expect(dailyClose({ date: '2026-12-22', sales: ledger.sales, account: BOB }).count).toBe(0)
    expect(dailyClose({ date: 'not-a-date', sales: ledger.sales }).ok).toBe(false)

    const csv = dailyCloseToCsv(report)
    expect(csv.split('\r\n')[0]).toBe('"date","account","status","asset","amount","count","unmatched_count"')
    expect(csv).toContain('"2026-12-22","alice","refunded","HBD","0.000 HBD","2","1"')
    expect(csv).toContain('"2026-12-22","alice","void","HBD","100.000 HBD","1","1"')
    expect(csv).toContain('"2026-12-22","alice","total","HBD","6.000 HBD","5","1"')
    expect(csv).toContain('"2026-12-22","alice","total","HIVE","2.000 HIVE","5","1"')
    expect(csv).not.toContain('"tomorrow"')
    expect(dailyCloseToCsv({ date: 'bad', sales: [] })).toBe('"date","account","status","asset","amount","count","unmatched_count"\r\n')
  })
})

describe('till receipts and POS helper', () => {
  it('renders receipt text and render-ready data', () => {
    const itemResult = setupItem(emptyTillLedger(ALICE))
    const created = createSale(itemResult.ledger, {
      account: ALICE,
      asset: 'HBD',
      memo: 'Morning order',
      items: [
        { itemId: itemResult.item.id, quantity: 2 },
        { name: 'Beans', quantity: 1, unitPrice: 3.75 }
      ]
    }, { now: NOW })
    const paid = markSalePaidByReference(created.ledger, {
      saleId: created.sale.id,
      txId: 'tx-receipt',
      from: BOB,
      amount: 10.75,
      asset: 'HBD',
      method: 'bridge'
    }, { now: NOW + 1000 })

    const data = receiptData(paid.sale)
    expect(data).toMatchObject({
      title: 'Till receipt',
      account: ALICE,
      saleRef: 'TILL-20261222-0001',
      status: 'paid',
      statusLabel: 'Paid',
      total: { asset: 'HBD', amount: 10.75, label: '10.750 HBD' },
      memo: 'Morning order'
    })
    expect(data.items[0]).toMatchObject({ unitPriceLabel: '3.500 HBD', subtotalLabel: '7.000 HBD' })
    expect(data.payment).toMatchObject({ method: 'bridge', amountLabel: '10.750 HBD', from: BOB })

    const text = receiptText(paid.sale)
    expect(text).toContain('Till receipt')
    expect(text).toContain('Merchant: @alice')
    expect(text).toContain('Sale: TILL-20261222-0001')
    expect(text).toContain('Status: Paid')
    expect(text).toContain('Coffee x 2 @ 3.500 HBD = 7.000 HBD')
    expect(text).toContain('Beans x 1 @ 3.750 HBD = 3.750 HBD')
    expect(text).toContain('Total: 10.750 HBD')
    expect(text).toContain('Note: Morning order')
    expect(text).toContain('Payment: Bridge payment · 10.750 HBD · from @bob · ref tx-receipt')
    expect(text).toContain('Local device ledger receipt. Not a server-issued receipt.')

    const refunded = refundSale(paid.ledger, { saleId: paid.sale.id, reason: 'Cold' }, { now: NOW + 2000 })
    const refundData = receiptData(refunded.refund)
    expect(refundData).toMatchObject({ title: 'Till refund', isRefund: true, refundOf: paid.sale.id, statusLabel: 'Refunded' })
    expect(refundData.total.label).toBe('-10.750 HBD')
    const refundText = receiptText(refunded.refund)
    expect(refundText).toContain('Till refund')
    expect(refundText).toContain(`Refund of: ${paid.sale.id}`)
    expect(refundText).toContain('Total: -10.750 HBD')
    expect(refundText).toContain('Refund reason: Cold')
    expect(receiptData(null)).toBeNull()
    expect(receiptText({})).toBe('')
  })

  it('records POS sales in one call with bridge or manual payment fallback', () => {
    expect(tillAssetFromPosCurrency('sats')).toBe('SATS')
    expect(tillAssetFromPosCurrency('HBD')).toBe('HBD')
    expect(tillAssetFromPosCurrency('doge')).toBe('')

    const empty = emptyTillLedger(ALICE)
    const bridge = recordPaidFromPos(empty, {
      account: ALICE,
      amount: 2500,
      currency: 'sats',
      memo: 'POS coffee',
      invoice: { rHash: 'pos-hash', paymentRequest: 'lnbc1' }
    }, { now: NOW })
    expect(bridge.ok).toBe(true)
    expect(bridge.sale.saleRef).toBe('TILL-20261222-0001')
    expect(bridge.sale.total).toEqual({ asset: 'SATS', amount: 2500 })
    expect(bridge.sale.memo).toBe('POS coffee')
    expect(bridge.sale.status).toBe('paid')
    expect(bridge.sale.invoice.rHash).toBe('pos-hash')
    expect(bridge.sale.payment).toMatchObject({ method: 'bridge', txId: 'pos-hash', amount: 2500, asset: 'SATS' })

    const noInvoice = recordPaidFromPos(empty, {
      account: ALICE,
      amount: 12.5,
      currency: 'hbd',
      txId: 'manual-ref',
      from: BOB
    }, { now: NOW })
    expect(noInvoice.ok).toBe(true)
    expect(noInvoice.sale.total).toEqual({ asset: 'HBD', amount: 12.5 })
    expect(noInvoice.sale.payment).toMatchObject({ method: 'bridge', txId: 'manual-ref', from: BOB })

    const cash = recordPaidFromPos(empty, {
      account: ALICE,
      amount: 4,
      currency: 'usd'
    }, { now: NOW })
    expect(cash.ok).toBe(true)
    expect(cash.sale.status).toBe('paid')
    expect(cash.sale.payment).toMatchObject({ method: 'manual', amount: 4, asset: 'USD' })
    expect(cash.sale.payment.txId).toBeUndefined()

    const pending = recordPaidFromPos(empty, {
      account: ALICE,
      amount: 5,
      currency: 'hbd',
      paid: false,
      invoice: { rHash: 'pending-hash' }
    }, { now: NOW })
    expect(pending.ok).toBe(true)
    expect(pending.sale.status).toBe('invoice')

    const invalid = recordPaidFromPos(empty, { account: ALICE, amount: 5, currency: 'doge' }, { now: NOW })
    expect(invalid.ok).toBe(false)
    expect(invalid.ledger).toBe(empty)
    expect(recordPaidFromPos(empty, { account: ALICE, amount: 0, currency: 'hbd' }, { now: NOW }).ok).toBe(false)
    expect(recordPaidFromPos(empty, { account: ALICE, amount: 5, currency: 'hbd', invoice: {} }, { now: NOW }).ok).toBe(false)

    const staged = recordPaidFromPos(empty, {
      account: ALICE,
      amount: 2500,
      currency: 'sats',
      memo: 'Two-phase POS',
      paid: false
    }, { now: NOW })
    expect(staged.ok).toBe(true)
    expect(staged.sale.status).toBe('open')
    const invoiced = recordPaidFromPos(staged.ledger, {
      saleId: staged.sale.id,
      account: ALICE,
      currency: 'sats',
      amount: 2500,
      invoice: { rHash: 'phase-hash', paymentRequest: 'lnbc1' },
      paid: false
    }, { now: NOW + 10 })
    expect(invoiced.ok).toBe(true)
    expect(invoiced.ledger.sales).toHaveLength(1)
    expect(invoiced.sale.status).toBe('invoice')
    expect(invoiced.sale.invoice.rHash).toBe('phase-hash')
    const connected = recordPaidFromPos(invoiced.ledger, {
      saleId: staged.sale.id,
      account: ALICE,
      txId: 'phase-hash'
    }, { now: NOW + 20 })
    expect(connected.ok).toBe(true)
    expect(connected.ledger.sales).toHaveLength(1)
    expect(connected.sale.status).toBe('paid')
    expect(connected.sale.payment).toMatchObject({ method: 'bridge', txId: 'phase-hash', amount: 2500, asset: 'SATS' })
    const wrongAsset = recordPaidFromPos(staged.ledger, {
      saleId: staged.sale.id,
      currency: 'hbd',
      paid: false
    }, { now: NOW + 30 })
    expect(wrongAsset.ok).toBe(false)
    expect(recordPaidFromPos(staged.ledger, { saleId: 'missing', paid: false }).ok).toBe(false)
  })
})

describe('till concurrent ledger merging', () => {
  it('merges concurrent catalog, sales, invoices and refunds by entity revision', () => {
    const baseItem = setupItem(emptyTillLedger(ALICE), { name: 'Coffee' }).ledger
    const baseSale = setupSale(baseItem, { memo: 'Base sale' }, NOW)
    const base = baseSale.ledger
    const branchA = setupSale(base, { items: [{ name: 'Tea', quantity: 1, unitPrice: 6 }] }, NOW + 1000)
    const branchB = setupItem(base, { name: 'Cake', sku: 'CAKE-1', price: { asset: 'HBD', amount: 7 } })
    const branchBInvoiced = recordInvoice(branchB.ledger, {
      saleId: baseSale.sale.id,
      invoice: { rHash: 'base-hash', paymentRequest: 'lnbc1', amountSats: 1000, memo: 'Base sale' }
    }, { now: NOW + 2000 })
    expect(branchA.ok).toBe(true)
    expect(branchBInvoiced.ok).toBe(true)

    const detailed = mergeTillLedgersDetailed(branchA.ledger, branchBInvoiced.ledger, { now: NOW + 3000 })
    expect(detailed.conflicts).toEqual([])
    const merged = detailed.ledger
    expect(merged.catalog.map(item => item.name)).toEqual(expect.arrayContaining(['Coffee', 'Cake']))
    expect(merged.sales).toHaveLength(2)
    expect(merged.sales.find(sale => sale.id === baseSale.sale.id).invoice.rHash).toBe('base-hash')
    expect(merged.sales.find(sale => sale.memo === 'Table 4')).toBeTruthy()
    expect(merged.settings.nextNumber).toBe(3)
  })

  it('uses updatedAt for legacy revision-0 entities and rejects concurrent same-revision conflicts', () => {
    const legacyA = {
      account: ALICE,
      revision: 0,
      updatedAt: NOW,
      catalog: [{ id: 'item-1', name: 'Old', price: { asset: 'HBD', amount: 1 }, active: true, createdAt: NOW, updatedAt: NOW }]
    }
    const legacyB = {
      account: ALICE,
      revision: 0,
      updatedAt: NOW + 1000,
      catalog: [{ id: 'item-1', name: 'Newer', price: { asset: 'HBD', amount: 1 }, active: true, createdAt: NOW, updatedAt: NOW + 1000 }]
    }
    const mergedLegacy = mergeTillLedgers(legacyA, legacyB, { now: NOW + 2000 })
    expect(mergedLegacy.catalog[0].name).toBe('Newer')

    const base = setupItem(emptyTillLedger(ALICE), { name: 'Original' }).ledger
    const editA = updateCatalogItem(base, { id: base.catalog[0].id, name: 'Tab A' }, { now: NOW + 1000 })
    const editB = updateCatalogItem(base, { id: base.catalog[0].id, name: 'Tab B' }, { now: NOW + 2000 })
    const conflict = mergeTillLedgersDetailed(editA.ledger, editB.ledger, { now: NOW + 3000 })
    expect(conflict.conflicts).toEqual([{ kind: 'catalog', id: base.catalog[0].id }])
  })

  it('saves with read-merge-write and rejects stale conflicting commits without clobbering storage', () => {
    const storage = memoryStorage()
    const base = setupSale(undefined, { memo: 'Shared base' }, NOW).ledger
    expect(saveTillLedger(base, { storage })).toBe(true)

    const remoteTab = setupItem(base, { name: 'Remote item', price: { asset: 'HBD', amount: 2 } })
    const staleTab = setupSale(base, { items: [{ name: 'Stale sale', quantity: 1, unitPrice: 8 }] }, NOW + 1000)
    expect(saveTillLedger(remoteTab.ledger, { storage })).toBe(true)

    const savedStale = saveTillLedgerDetailed(staleTab.ledger, { storage })
    expect(savedStale.ok).toBe(true)
    expect(savedStale.conflict).toBe(false)
    const merged = loadTillLedger(ALICE, { storage })
    expect(merged.catalog.map(item => item.name)).toContain('Remote item')
    expect(merged.sales.map(sale => sale.items[0].name)).toEqual(expect.arrayContaining(['Coffee', 'Stale sale']))
    expect(savedStale.ledger.sales).toHaveLength(merged.sales.length)

    const conflictBase = loadTillLedger(ALICE, { storage })
    const conflictA = updateCatalogItem(conflictBase, { id: conflictBase.catalog[0].id, name: 'Winner' }, { now: NOW + 2000 })
    const conflictB = updateCatalogItem(conflictBase, { id: conflictBase.catalog[0].id, name: 'Loser' }, { now: NOW + 3000 })
    expect(saveTillLedger(conflictA.ledger, { storage })).toBe(true)
    const before = storage.getItem(tillStorageKey(ALICE))
    const rejected = saveTillLedgerDetailed(conflictB.ledger, { storage })
    expect(rejected.ok).toBe(false)
    expect(rejected.conflict).toBe(true)
    expect(rejected.error).toMatch(/changed in another tab/)
    expect(storage.getItem(tillStorageKey(ALICE))).toBe(before)
    expect(loadTillLedger(ALICE, { storage }).catalog[0].name).toBe('Winner')

    expect(saveTillLedgerDetailed(staleTab.ledger, { storage: { getItem: () => null, setItem: () => { throw new Error('quota') } } }).ok).toBe(false)
  })
})

function tillPageContext (overrides = {}) {
  const ctx = {
    ...TillPage.data(),
    $route: { params: { account: ALICE } },
    $q: {
      notify: vi.fn(),
      dialog: vi.fn(() => ({
        onOk: fn => {
          fn()
          return { onOk: () => ctx.$q.dialog, onCancel: () => ctx.$q.dialog }
        }
      }))
    },
    ...overrides
  }
  for (const [name, method] of Object.entries(TillPage.methods)) {
    if (ctx[name] === undefined) ctx[name] = method.bind(ctx)
  }
  for (const name of ['account', 'validAccount', 'selectedSale', 'canPaySelected']) {
    Object.defineProperty(ctx, name, {
      configurable: true,
      get: () => TillPage.computed[name].call(ctx)
    })
  }
  ctx.setMeta = vi.fn()
  return ctx
}

describe('till page persistence', () => {
  beforeEach(() => {
    localStorage.clear()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('persists before mutating page state and shows the storage error on failure', () => {
    const ctx = tillPageContext()
    ctx.syncAccount()
    const withItem = setupItem(emptyTillLedger(ALICE), { name: 'Coffee', price: { asset: 'HBD', amount: 3 } }).ledger
    ctx.ledger = withItem
    const created = setupSale(withItem, { items: [{ itemId: withItem.catalog[0].id, quantity: 1 }] })
    expect(created.ok).toBe(true)

    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(ctx.commit(created.ledger)).toBe(false)
    expect(ctx.ledger).toBe(withItem)
    expect(ctx.ledger.sales).toHaveLength(0)
    expect(ctx.storageError).toMatch(/Could not save to local storage/)
    expect(loadTillLedger(ALICE).sales).toHaveLength(0)
    setItem.mockRestore()

    expect(ctx.commit(created.ledger)).toBe(true)
    expect(ctx.ledger.sales).toHaveLength(1)
    expect(ctx.storageError).toBe('')
    expect(loadTillLedger(ALICE).sales).toHaveLength(1)
  })

  it('aborts every mutation caller on failed persistence instead of reporting success', () => {
    const ctx = tillPageContext()
    const catalog = setupItem(emptyTillLedger(ALICE), { name: 'Coffee', price: { asset: 'HBD', amount: 3 } })
    const openSale = setupSale(catalog.ledger, { items: [{ itemId: catalog.item.id, quantity: 1 }] })
    const paid = markSalePaidByReference(openSale.ledger, {
      saleId: openSale.sale.id,
      txId: 'tx-paid',
      from: BOB,
      amount: openSale.sale.total.amount,
      asset: openSale.sale.total.asset
    }, { now: NOW + 1000 })
    expect(paid.ok).toBe(true)
    ctx.ledger = openSale.ledger
    ctx.saleAsset = 'HBD'
    ctx.selectedSaleId = openSale.sale.id
    ctx.cart = [{ itemId: catalog.item.id, name: catalog.item.name, unitPrice: catalog.item.price.amount, quantity: 1 }]
    ctx.manualAmount = '3'
    ctx.manualTxId = 'tx-manual'
    ctx.manualFrom = BOB

    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })

    ctx.createSaleFromCart()
    expect(ctx.cart).toHaveLength(1)
    expect(ctx.ledger.sales).toHaveLength(1)
    expect(ctx.$q.notify).toHaveBeenLastCalledWith(expect.objectContaining({ color: 'negative' }))

    ctx.recordManual()
    expect(ctx.manualTxId).toBe('tx-manual')
    expect(ctx.manualAmount).toBe('3')
    expect(ctx.ledger.sales[0].status).toBe('open')
    expect(ctx.$q.notify).toHaveBeenLastCalledWith(expect.objectContaining({ color: 'negative' }))

    ctx.flagUnmatched()
    expect(ctx.ledger.sales[0].status).toBe('open')
    expect(ctx.$q.notify).toHaveBeenLastCalledWith(expect.objectContaining({ color: 'negative' }))

    ctx.markPaidFromTransfer({ txId: 'transfer-tx', from: BOB, amount: 3, asset: 'HBD' })
    expect(ctx.ledger.sales[0].status).toBe('open')
    expect(ctx.$q.notify).toHaveBeenLastCalledWith(expect.objectContaining({ color: 'negative' }))

    ctx.confirmVoid()
    expect(ctx.ledger.sales[0].status).toBe('open')
    expect(ctx.$q.notify).toHaveBeenLastCalledWith(expect.objectContaining({ color: 'negative' }))

    ctx.ledger = paid.ledger
    ctx.selectedSaleId = openSale.sale.id
    ctx.refundReason = 'Cold coffee'
    ctx.$q.notify.mockClear()
    ctx.confirmRefund()
    expect(ctx.ledger.sales).toHaveLength(1)
    expect(ctx.ledger.sales[0].status).toBe('paid')
    expect(ctx.refundReason).toBe('Cold coffee')
    expect(ctx.$q.notify).toHaveBeenLastCalledWith(expect.objectContaining({ color: 'negative' }))
    expect(ctx.$q.notify.mock.calls.some(call => call[0]?.color === 'positive')).toBe(false)
    setItem.mockRestore()
  })

  it('reloads another tab ledger on storage events and clears deleted selections', () => {
    const ctx = tillPageContext()
    ctx.syncAccount()
    const remote = setupSale(undefined, { items: [{ name: 'Remote tea', quantity: 1, unitPrice: 2 }] }, NOW)
    expect(saveTillLedger(remote.ledger)).toBe(true)
    ctx.selectedSaleId = 'deleted-sale'

    ctx.onTillStorage({ key: tillStorageKey(BOB) })
    expect(ctx.ledger.sales).toHaveLength(0)

    ctx.onTillStorage({ key: tillStorageKey(ALICE) })
    expect(ctx.ledger.sales.map(sale => sale.id)).toEqual([remote.sale.id])
    expect(ctx.selectedSaleId).toBe('')
  })
})
