// Shared order-history reads for the shop buyer, seller and order pages.

import { fetchAccountHistory } from '../chain/chainData'
import { collectOrders } from './shopOrders'

export const SHOP_HISTORY_PAGE_SIZE = 1000
export const SHOP_HISTORY_PAGES = 3

/**
 * Walk recent account history pages. Hive caps a page at 1,000 rows; the
 * cursor is the oldest index seen, not a Banksia-side offset.
 */
export async function fetchAccountOrderHistory (account, {
  pages = SHOP_HISTORY_PAGES,
  limit = SHOP_HISTORY_PAGE_SIZE,
  force = false
} = {}) {
  const name = String(account || '').trim().replace(/^@/, '').toLowerCase()
  if (!name) return []
  const rows = []
  const seen = new Set()
  const pageCount = Math.max(1, Math.min(20, Math.floor(Number(pages) || 1)))
  const pageSize = Math.max(1, Math.min(1000, Math.floor(Number(limit) || 1000)))
  let from = -1
  for (let page = 0; page < pageCount; page += 1) {
    const batch = await fetchAccountHistory(name, { from, limit: pageSize, force })
    if (!Array.isArray(batch) || batch.length === 0) break
    let added = 0
    for (const row of batch) {
      const index = Array.isArray(row) ? row[0] : null
      if (index === null || index === undefined || seen.has(index)) continue
      seen.add(index)
      rows.push(row)
      added += 1
    }
    if (batch.length < pageSize || added === 0) break
    const oldest = Number(Array.isArray(batch[0]) ? batch[0][0] : NaN)
    if (!Number.isInteger(oldest) || oldest <= 0) break
    from = oldest - 1
  }
  return rows
}

export async function loadAccountOrders (account, options = {}) {
  const rows = await fetchAccountOrderHistory(account, options)
  return { ...collectOrders(rows, account), rows }
}

/**
 * Aggregate observed payments. Currencies are never added together because
 * HBD and HIVE have no fixed rate in this surface.
 */
export function summarizeOrders (orders = []) {
  const purchases = Array.isArray(orders.purchases) ? orders.purchases : []
  const sales = Array.isArray(orders.sales) ? orders.sales : []
  const failures = Array.isArray(orders.failures) ? orders.failures : []
  const totalsFor = list => {
    const totals = new Map()
    for (const order of list) {
      if (!order || !order.currency) continue
      const amount = Number.parseFloat(order.amount)
      if (!Number.isFinite(amount) || amount <= 0) continue
      totals.set(order.currency, (totals.get(order.currency) || 0) + amount)
    }
    return [...totals].map(([ticker, amount]) => ({
      ticker,
      amount,
      label: amount.toFixed(3) + ' ' + ticker
    }))
  }
  return {
    purchaseCount: purchases.length,
    saleCount: sales.length,
    failureCount: failures.length,
    purchaseTotals: totalsFor(purchases),
    salesTotals: totalsFor(sales)
  }
}
