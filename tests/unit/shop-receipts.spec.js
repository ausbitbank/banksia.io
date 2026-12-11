import { describe, expect, it } from 'vitest'
import {
  buildShopReceiptHtml,
  ordersExportFileName,
  ordersToCsv,
  shopReceiptFileName
} from '../../src/services/shop/shopReceipts'
import {
  buildShopRenewalReminder,
  shopReminderFileName
} from '../../src/services/shop/shopReminders'

const ORDER = {
  kind: 'purchase',
  direction: 'out',
  counterparty: 'alice',
  author: 'alice',
  permlink: 'managed-hosting',
  title: 'Managed <hosting>',
  quantity: 2,
  amount: '50.000 HBD',
  currency: 'HBD',
  timestamp: '2026-11-27T10:00:00',
  txid: 'abc123',
  memo: '{"product":"alice/managed-hosting","quantity":2}'
}

describe('shop receipts', () => {
  it('escapes public product and memo text in the HTML receipt', () => {
    const html = buildShopReceiptHtml({
      account: 'buyer',
      counterparty: 'alice',
      amount: '50.000 HBD',
      timestamp: ORDER.timestamp,
      txid: 'abc123',
      product: 'Managed <hosting>',
      quantity: 2,
      memo: '{"note":"<script>"}'
    })
    expect(html).toContain('Banksia shop receipt')
    expect(html).toContain('@buyer')
    expect(html).toContain('@alice')
    expect(html).toContain('Managed &lt;hosting&gt;')
    expect(html).not.toContain('<script>')
    expect(shopReceiptFileName(ORDER)).toBe('banksia-shop-receipt-abc123.html')
  })

  it('exports CSV with quoted cells and stable column order', () => {
    const csv = ordersToCsv([ORDER])
    expect(csv.split('\n')[0]).toBe(
      'record,date,product,product_ref,quantity,amount,currency,counterparty,transaction,memo'
    )
    expect(csv).toContain('Managed <hosting>')
    expect(csv).toContain('alice/managed-hosting')
    expect(csv).toContain('"{""product"":""alice/managed-hosting"",""quantity"":2}"')
    expect(ordersExportFileName('Buyer', 'purchases', new Date('2026-12-05T00:00:00Z')))
      .toBe('banksia-shop-purchases-buyer-2026-12-05.csv')
  })
})

describe('shop reminders', () => {
  it('builds a UTC calendar event with an alarm', () => {
    const ics = buildShopRenewalReminder({
      account: 'buyer',
      seller: 'alice',
      amount: '50.000 HBD',
      nextPayment: '2026-12-27T10:00:00Z',
      product: 'alice/managed-hosting',
      now: new Date('2026-12-05T00:00:00Z')
    })
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('DTSTART:20261227T100000Z')
    expect(ics).toContain('SUMMARY:Hive Open Market payment to @alice')
    expect(ics).toContain('TRIGGER:-PT60M')
    expect(shopReminderFileName('Alice')).toBe('banksia-shop-renewal-alice.ics')
  })

  it('returns empty text without a usable date', () => {
    expect(buildShopRenewalReminder({ nextPayment: 'not a date' })).toBe('')
  })
})
