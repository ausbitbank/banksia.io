import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures.js'
import { loginAs, waitForApp } from './helpers.js'
import { mockHiveAccountReads } from './hive-fixtures.js'

// The export only includes transfer and keepsats rows, so a live account with
// a quiet history can legitimately return one row. Pin a small history instead
// of depending on whatever the public node returns at run time.
test.use({ serviceWorkers: 'block' })

const HISTORY = [
  [2, {
    trx_id: 'b'.repeat(64),
    block: 90000010,
    timestamp: '2026-12-02T09:30:00',
    op: ['transfer', { from: 'alice', to: 'ausbitbank', amount: '5.000 HIVE', memo: 'e2e incoming' }],
    virtual_op: 0
  }],
  [1, {
    trx_id: 'a'.repeat(64),
    block: 90000005,
    timestamp: '2026-12-01T08:00:00',
    op: ['transfer', { from: 'ausbitbank', to: 'bob', amount: '20.000 HBD', memo: 'e2e outgoing' }],
    virtual_op: 0
  }]
]

// Downloads need a real Chromium; this spec is excluded from the Obscura suite.
test.describe('Wallet CSV export', () => {
  test('downloads the loaded activity as a tax-friendly CSV', async ({ page }) => {
    test.setTimeout(180000)
    await loginAs(page, 'ausbitbank')
    await mockHiveAccountReads(page, { accountHistory: HISTORY })
    await page.goto('/@ausbitbank/wallet')
    await waitForApp(page)

    const button = page.getByRole('button', { name: 'Export loaded activity as CSV' }).first()
    await expect(button).toBeVisible({ timeout: 60000 })

    const downloadPromise = page.waitForEvent('download')
    await button.click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/^hive-wallet-ausbitbank-\d{4}-\d{2}-\d{2}\.csv$/)

    const path = await download.path()
    expect(path).toBeTruthy()
    const csv = await readFile(path, 'utf8')
    const lines = csv.trim().split(/\r?\n/)
    expect(lines[0]).toBe('timestamp,rail,direction,asset,amount,sats,fee_sats,hive_equivalent,counterparty,invoice_hash,parent_id,txid,status')
    expect(lines.length).toBeGreaterThan(2)
    for (const line of lines.slice(1)) {
      expect(line.split(',').length).toBeGreaterThanOrEqual(13)
    }
  })
})
