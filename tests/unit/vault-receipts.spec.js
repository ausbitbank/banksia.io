import { describe, expect, it } from 'vitest'
import { buildVaultReceiptHtml, receiptFileName } from '../../src/services/vault/vaultReceipts'

describe('vault receipts', () => {
  it('builds a self-contained receipt with public payment fields', () => {
    const html = buildVaultReceiptHtml({
      account: 'bob',
      creator: 'alice',
      amount: '5.000 HBD',
      timestamp: '2026-12-01T10:00:00Z',
      txid: 'abc123',
      product: 'alice/membership',
      now: new Date('2026-12-02T00:00:00Z')
    })

    expect(html).toContain('<!doctype html>')
    expect(html).toContain('@bob')
    expect(html).toContain('@alice')
    expect(html).toContain('5.000 HBD')
    expect(html).toContain('abc123')
    expect(html).toContain('alice/membership')
    expect(html).toContain('Banksia takes no fee')
    expect(html).not.toContain('<script')
  })

  it('escapes account and product text', () => {
    const html = buildVaultReceiptHtml({
      account: '<b>bad</b>',
      creator: 'alice',
      amount: '1.000 HBD',
      product: '<img src=x onerror=alert(1)>'
    })
    expect(html).toContain('&lt;b&gt;bad&lt;/b&gt;')
    expect(html).not.toContain('<img src=x')
  })

  it('names the file after the transaction or block', () => {
    expect(receiptFileName({ txid: 'abc/123' })).toBe('banksia-receipt-abc123.html')
    expect(receiptFileName({ block: 1234 })).toBe('banksia-receipt-1234.html')
  })
})
