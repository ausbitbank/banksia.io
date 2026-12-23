import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as v4vapp from 'src/services/v4vapp'
import PosPage from 'src/pages/pos.vue'
import { loadTillLedger } from 'src/services/shop/till'
import {
  posAmount,
  posCurrency,
  posInvoiceMessage,
  posKeypad,
  posReceiveCurrency,
  posSessionTotals
} from '../../src/services/pos'

vi.mock('src/services/v4vapp', () => ({
  bridgeFeePolicy: vi.fn(() => ({ fixed: 0, ppm: 0 })),
  checkInvoice: vi.fn(),
  createInvoice: vi.fn(),
  getBridgeStatus: vi.fn(),
  isBridgeUnavailable: vi.fn(() => false)
}))

describe('point of sale helpers', () => {
  it('applies keypad presses with the currency precision', () => {
    expect(posKeypad('', '1', { decimals: 3 })).toBe('1')
    expect(posKeypad('1', '0', { decimals: 3 })).toBe('10')
    expect(posKeypad('0', '5', { decimals: 3 })).toBe('5')
    expect(posKeypad('0', '.', { decimals: 3 })).toBe('0.')
    expect(posKeypad('1.2', '3', { decimals: 3 })).toBe('1.23')
    expect(posKeypad('1.234', '5', { decimals: 3 })).toBe('1.234')
    expect(posKeypad('10', '.', { decimals: 0 })).toBe('10')
    expect(posKeypad('12', 'backspace', { decimals: 3 })).toBe('1')
    expect(posKeypad('12', 'clear', { decimals: 3 })).toBe('')
    expect(posKeypad('1.2', '.', { decimals: 3 })).toBe('1.2')
  })

  it('parses positive amounts only', () => {
    expect(posAmount('12.5')).toBe(12.5)
    expect(posAmount('0')).toBe(0)
    expect(posAmount('')).toBe(0)
    expect(posAmount('nope')).toBe(0)
  })

  it('sanitises the public invoice message', () => {
    expect(posInvoiceMessage('Coffee | table 4')).toBe('Coffee / table 4 · POS via banksia.io')
    expect(posInvoiceMessage('  ')).toBe('POS via banksia.io')
    expect(posInvoiceMessage('x'.repeat(400))).toHaveLength(241)
  })

  it('picks the receive asset and currency defaults', () => {
    expect(posReceiveCurrency('hive')).toBe('hive')
    expect(posReceiveCurrency('hbd')).toBe('hbd')
    expect(posReceiveCurrency('sats')).toBe('hbd')
    expect(posReceiveCurrency('sats', 'HIVE')).toBe('hive')
    expect(posCurrency('sats')).toMatchObject({ decimals: 0 })
    expect(posCurrency('usd')).toMatchObject({ decimals: 2 })
    expect(posCurrency('nope')).toMatchObject({ value: 'sats' })
  })

  it('totals only the local session', () => {
    expect(posSessionTotals()).toEqual({ count: 0, sats: 0 })
    expect(posSessionTotals([
      { sats: 1000 },
      { sats: '2345' },
      { sats: null }
    ])).toEqual({ count: 3, sats: 3345 })
  })
})

function posPageContext (overrides = {}) {
  const ctx = {
    ...PosPage.data(),
    $route: { params: { account: 'alice' } },
    ...overrides
  }
  for (const [name, method] of Object.entries(PosPage.methods)) {
    if (ctx[name] === undefined) ctx[name] = method.bind(ctx)
  }
  for (const name of ['account', 'validAccount', 'canCreate']) {
    Object.defineProperty(ctx, name, {
      configurable: true,
      get: () => PosPage.computed[name].call(ctx)
    })
  }
  ctx.setMeta = vi.fn()
  ctx.startPolling = vi.fn()
  ctx.stopPolling = vi.fn()
  return ctx
}

describe('POS page Till persistence', () => {
  beforeEach(() => {
    localStorage.clear()
    v4vapp.createInvoice.mockReset()
    v4vapp.createInvoice.mockResolvedValue({
      rHash: 'pos-hash',
      paymentRequest: 'lnbc1',
      amountSats: 1000
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('saves the POS sale and marks it paid through the shared Till helper', async () => {
    const ctx = posPageContext({ currency: 'hbd', amount: '12.5', memo: 'Coffee' })
    await ctx.create()
    expect(ctx.tillError).toBe('')
    expect(ctx.tillSaleId).not.toBe('')
    expect(ctx.tillSaleRef).toMatch(/^TILL-\d{8}-\d{4,}$/)
    expect(ctx.invoice.rHash).toBe('pos-hash')

    let ledger = loadTillLedger('alice')
    expect(ledger.sales).toHaveLength(1)
    expect(ledger.sales[0].status).toBe('invoice')
    expect(ledger.sales[0].invoice.rHash).toBe('pos-hash')

    expect(ctx.recordTillPaid()).toBe(true)
    expect(ctx.tillError).toBe('')
    ledger = loadTillLedger('alice')
    expect(ledger.sales).toHaveLength(1)
    expect(ledger.sales[0].status).toBe('paid')
    expect(ledger.sales[0].payment).toMatchObject({ method: 'bridge', txId: 'pos-hash', amount: 12.5, asset: 'HBD' })
  })

  it('surfaces a visible warning instead of claiming a sale was recorded when storage fails', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const ctx = posPageContext({ currency: 'hbd', amount: '12.5', memo: 'Coffee' })
    await ctx.create()
    expect(ctx.tillError).toMatch(/This sale could not be saved to the Till ledger/)
    expect(ctx.tillSaleId).toBe('')
    expect(ctx.tillSaleRef).toBe('')
    expect(ctx.invoice.rHash).toBe('pos-hash')
    expect(ctx.status).toBe('open')
    expect(loadTillLedger('alice').sales).toHaveLength(0)
    setItem.mockRestore()
  })

  it('does not report a paid invoice as recorded when saving the paid Till sale fails', async () => {
    const ctx = posPageContext({ currency: 'hbd', amount: '12.5', memo: 'Coffee' })
    await ctx.create()
    expect(ctx.recordTillPaid).toBeTypeOf('function')
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(ctx.recordTillPaid()).toBe(false)
    expect(ctx.tillError).toMatch(/This invoice is paid, but the Till sale could not be saved as paid/)
    expect(loadTillLedger('alice').sales[0].status).toBe('invoice')
    setItem.mockRestore()
    expect(ctx.recordTillPaid()).toBe(true)
    expect(ctx.tillError).toBe('')
    expect(loadTillLedger('alice').sales[0].status).toBe('paid')
  })
})
