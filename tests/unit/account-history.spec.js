import { describe, expect, it } from 'vitest'
import {
  collectAccountHistory,
  collectAccountHistoryWindows,
  collectHistorySinceIndex,
  findAccountHistoryBoundary,
  VAULT_HISTORY_FILTER,
  vaultHistorySince
} from '../../src/services/account/accountHistory'

function row (index, timestamp = '2026-11-27T12:00:00') {
  return [index, { timestamp, op: ['transfer', { from: 'bob', to: 'alice' }] }]
}

describe('collectAccountHistory', () => {
  it('walks backwards until the requested time window', async () => {
    const pages = [
      [row(901, '2026-11-27T13:00:00'), row(902, '2026-11-27T13:00:00'), row(903, '2026-11-27T13:00:00'), row(904, '2026-11-27T13:00:00')],
      [row(897, '2026-11-27T11:00:00'), row(898, '2026-11-27T11:00:00'), row(899, '2026-11-27T11:00:00'), row(900, '2026-11-27T11:00:00')],
      [row(893, '2026-11-27T10:00:00'), row(894, '2026-11-27T10:00:00'), row(895, '2026-11-27T10:00:00'), row(896, '2026-11-27T10:00:00')]
    ]
    const calls = []
    const result = await collectAccountHistory({
      account: 'alice',
      fetchPage: async (account, options) => {
        calls.push({ account, ...options })
        return pages[calls.length - 1] || []
      },
      pages: 10,
      limit: 4,
      since: Date.parse('2026-11-27T12:00:00Z')
    })
    expect(result.rows.map(item => item[0])).toEqual([897, 898, 899, 900, 901, 902, 903, 904])
    expect(result.pages).toBe(2)
    expect(result.scanned).toBe(8)
    expect(result.complete).toBe(true)
    expect(result.truncated).toBe(false)
    expect(result.oldestIndex).toBe(897)
    expect(result.newestIndex).toBe(904)
    expect(calls[0].from).toBe(-1)
    expect(calls[1].from).toBe(900)
  })

  it('deduplicates overlapping rows and reports a page-cap truncation', async () => {
    const result = await collectAccountHistory({
      account: 'alice',
      fetchPage: async (_account, { from }) => {
        if (from === -1) return [row(10), row(11)]
        if (from === 9) return [row(9), row(10), row(11)]
        return [row(8), row(9)]
      },
      pages: 2,
      limit: 2,
      since: 0
    })
    expect(result.rows.map(item => item[0])).toEqual([9, 10, 11])
    expect(result.pages).toBe(2)
    expect(result.truncated).toBe(true)
  })

  it('continues below a known oldest index and reports the new oldest', async () => {
    const calls = []
    const result = await collectAccountHistory({
      account: 'alice',
      fetchPage: async (_account, options) => {
        calls.push(options)
        return [row(497), row(498), row(499), row(500)]
      },
      pages: 1,
      limit: 5,
      from: 500
    })
    expect(result.rows.map(item => item[0])).toEqual([497, 498, 499, 500])
    expect(result.oldestIndex).toBe(497)
    expect(result.newestIndex).toBe(500)
    expect(result.complete).toBe(true)
    expect(calls[0].from).toBe(500)
  })

  it('asks for only the rows remaining when a short history would make start < limit - 1', async () => {
    const first = Array.from({ length: 1000 }, (_, index) => row(500 + index))
    const second = Array.from({ length: 500 }, (_, index) => row(index))
    const calls = []
    const result = await collectAccountHistory({
      account: 'alice',
      fetchPage: async (_account, options) => {
        calls.push(options)
        return options.from === -1 ? first : second
      },
      pages: 2,
      limit: 1000,
      since: 0
    })
    expect(calls[1]).toMatchObject({ from: 499, limit: 500 })
    expect(result.rows).toHaveLength(1500)
    expect(result.complete).toBe(true)
  })

  it('allows deep pagination beyond the old fifty-page cap', async () => {
    let page = 0
    const result = await collectAccountHistory({
      account: 'alice',
      fetchPage: async () => {
        page += 1
        return [row(100000 - page * 10), row(100000 - page * 10 + 1)]
      },
      pages: 60,
      limit: 2,
      since: 0
    })
    expect(result.pages).toBe(60)
    expect(result.scanned).toBe(120)
    expect(result.truncated).toBe(true)
  })

  it('returns an empty complete result without an account', async () => {
    const result = await collectAccountHistory({ account: '', fetchPage: async () => [] })
    expect(result).toMatchObject({ rows: [], pages: 0, scanned: 0, complete: true, truncated: false })
  })

  it('defaults the window to 400 days', () => {
    const now = Date.parse('2026-11-27T00:00:00Z')
    expect(vaultHistorySince(now)).toBe(now - 400 * 24 * 60 * 60 * 1000)
  })
})

describe('collectHistorySinceIndex', () => {
  it('returns only rows newer than the last seen index', async () => {
    const calls = []
    const result = await collectHistorySinceIndex({
      account: 'alice',
      afterIndex: 900,
      fetchPage: async (_account, options) => {
        calls.push(options)
        return [row(901), row(902), row(903)]
      }
    })
    expect(result.rows.map(item => item[0])).toEqual([901, 902, 903])
    expect(result.pages).toBe(1)
    expect(result.complete).toBe(true)
    expect(calls[0]).toMatchObject({ from: -1, limit: 100, force: true })
  })

  it('stops once a page reaches the known history', async () => {
    const calls = []
    const result = await collectHistorySinceIndex({
      account: 'alice',
      afterIndex: 900,
      limit: 3,
      fetchPage: async (_account, { from }) => {
        calls.push(from)
        if (from === -1) return [row(901), row(902), row(903)]
        return [row(898), row(899), row(900)]
      }
    })
    expect(result.rows.map(item => item[0])).toEqual([901, 902, 903])
    expect(result.pages).toBe(2)
    expect(calls).toEqual([-1, 900])
  })

  it('clamps the request limit when continuing near the oldest operation', async () => {
    const calls = []
    const result = await collectHistorySinceIndex({
      account: 'alice',
      afterIndex: 0,
      pages: 2,
      limit: 100,
      fetchPage: async (_account, options) => {
        calls.push(options)
        if (options.from === -1) {
          return Array.from({ length: 100 }, (_, offset) => row(5 + offset))
        }
        return [row(0), row(1), row(2), row(3), row(4)]
      }
    })
    expect(calls[1]).toMatchObject({ from: 4, limit: 5 })
    expect(result.rows).toHaveLength(104)
    expect(result.complete).toBe(true)
  })

  it('follows bursts up to the page cap', async () => {
    const result = await collectHistorySinceIndex({
      account: 'alice',
      afterIndex: 10,
      pages: 2,
      limit: 2,
      fetchPage: async (_account, { from }) => {
        if (from === -1) return [row(13), row(14)]
        return [row(11), row(12)]
      }
    })
    expect(result.rows.map(item => item[0])).toEqual([11, 12, 13, 14])
    expect(result.pages).toBe(2)
    expect(result.complete).toBe(false)
  })
})

describe('Vault history filter', () => {
  it('matches the Hive operation bitmask for payments and plans', () => {
    expect(VAULT_HISTORY_FILTER.low).toBe(2 ** 2 + 2 ** 49)
    expect(VAULT_HISTORY_FILTER.high).toBe(2 ** 19 + 2 ** 20)
  })
})

describe('Account history window helpers', () => {
  it('finds the first index inside the requested time window', async () => {
    const rows = Array.from({ length: 101 }, (_, index) => row(
      index,
      index >= 80 ? '2026-11-27T12:00:00' : '2020-01-01T00:00:00'
    ))
    const calls = []
    const result = await findAccountHistoryBoundary({
      account: 'alice',
      since: Date.parse('2026-01-01T00:00:00Z'),
      fetchPage: async (_account, { from, limit }) => {
        calls.push({ from, limit })
        if (from === -1) return [rows[100]]
        return rows[Math.min(from, rows.length - 1)] ? [rows[Math.min(from, rows.length - 1)]] : []
      }
    })

    expect(result.newestIndex).toBe(100)
    expect(result.firstIndex).toBe(80)
    expect(calls[0]).toEqual({ from: -1, limit: 1 })
  })

  it('reads a bounded index range concurrently without gaps', async () => {
    const rows = Array.from({ length: 250 }, (_, index) => row(index))
    const calls = []
    const seen = []
    const result = await collectAccountHistoryWindows({
      account: 'alice',
      firstIndex: 50,
      newestIndex: 249,
      limit: 100,
      concurrency: 2,
      fetchPage: async (_account, { from, limit }) => {
        calls.push({ from, limit })
        return rows.slice(Math.max(0, from - limit + 1), from + 1)
      },
      onPage: batch => { seen.push(...batch.map(item => item[0])) }
    })

    expect(result.pages).toBe(2)
    expect(result.complete).toBe(true)
    expect(calls.map(call => call.from).sort((a, b) => a - b)).toEqual([149, 249])
    expect(seen.sort((a, b) => a - b)).toEqual(Array.from({ length: 200 }, (_, index) => index + 50))
  })
})
