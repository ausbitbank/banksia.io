import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetNftTrackerCache, resetNftTrackerHosts } from '../../src/services/hive/nftTracker'
import { collectNftHoldings, fetchAllNftTypes } from '../../src/services/hive/nftHoldings'

function jsonResponse (body, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => body }
}

function type (id, creator, symbol, extra = {}) {
  return { id, creator, symbol, name: symbol, owner: creator, authorized_issuers: [creator], ...extra }
}

function instance (id, holder, extra = {}) {
  return { id: String(id), holder, data: '{}', tags: [], soulbound: false, created_at: '2026-01-01T00:00:00', updated_at: '2026-01-01T00:00:00', ...extra }
}

afterEach(() => {
  resetNftTrackerCache()
  resetNftTrackerHosts()
  vi.restoreAllMocks()
})

describe('fetchAllNftTypes', () => {
  it('pages through type ids until a short page', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse([type(1, 'a', 'ONE'), type(2, 'b', 'TWO')]))
      .mockResolvedValueOnce(jsonResponse([type(3, 'c', 'THREE')]))
    const result = await fetchAllNftTypes({ pageSize: 2, hosts: ['https://a'], fetchImpl })
    expect(result.ok).toBe(true)
    expect(result.complete).toBe(true)
    expect(result.types.map(row => row.id)).toEqual([1, 2, 3])
    expect(fetchImpl.mock.calls[0][0]).toBe('https://a/nft-tracker-api/nfts?count=2')
    expect(fetchImpl.mock.calls[1][0]).toBe('https://a/nft-tracker-api/nfts?count=2&last_id=2')
  })

  it('stops at the page cap and reports incomplete coverage', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse([type(1, 'a', 'ONE'), type(2, 'b', 'TWO')]))
    const result = await fetchAllNftTypes({ pageSize: 2, maxPages: 2, hosts: ['https://a'], fetchImpl })
    expect(result.ok).toBe(true)
    expect(result.complete).toBe(false)
    expect(result.types).toHaveLength(4)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('returns an error when the first page fails', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse('nope', { ok: false, status: 500 }))
    const result = await fetchAllNftTypes({ hosts: ['https://a'], fetchImpl })
    expect(result).toMatchObject({ ok: false, error: 'HTTP 500' })
  })
})

describe('collectNftHoldings', () => {
  it('queries every collection for the holder and keeps only matching instances', async () => {
    const fetchImpl = vi.fn().mockImplementation(async url => {
      if (url.includes('/nfts?count=')) return jsonResponse([type(1, 'a', 'ONE'), type(2, 'b', 'TWO')])
      if (url.includes('/nfts/a/ONE')) {
        return jsonResponse([instance(11, 'alice', { data: '{"name":"One"}' }), instance(12, 'mallory')])
      }
      if (url.includes('/nfts/b/TWO')) return jsonResponse([])
      throw new Error('unexpected ' + url)
    })
    const progress = []
    const result = await collectNftHoldings('alice', {
      limitPerType: 5,
      hosts: ['https://a'],
      fetchImpl,
      onProgress: event => progress.push(event)
    })
    expect(result.ok).toBe(true)
    expect(result.checked).toBe(2)
    expect(result.total).toBe(2)
    expect(result.failed).toBe(0)
    expect(result.tokenCount).toBe(1)
    expect(result.collections).toHaveLength(1)
    expect(result.collections[0].type.symbol).toBe('ONE')
    expect(result.collections[0].instances.map(row => row.id)).toEqual(['11'])
    expect(result.collections[0].hasMore).toBe(false)
    const holderCalls = fetchImpl.mock.calls.map(call => call[0]).filter(url => url.includes('holder=alice'))
    expect(holderCalls).toHaveLength(2)
    expect(holderCalls[0]).toContain('count=5&holder=alice')
    expect(progress).toHaveLength(2)
  })

  it('pages a collection only when the page is full and marks capped results', async () => {
    const fetchImpl = vi.fn().mockImplementation(async url => {
      if (url.includes('/nfts?count=')) return jsonResponse([type(1, 'a', 'ONE')])
      if (url.includes('last_id=2')) return jsonResponse([instance(3, 'alice')])
      return jsonResponse([instance(1, 'alice'), instance(2, 'alice')])
    })
    const result = await collectNftHoldings('alice', {
      limitPerType: 2,
      maxPagesPerType: 2,
      hosts: ['https://a'],
      fetchImpl
    })
    expect(result.ok).toBe(true)
    expect(result.collections[0].instances.map(row => row.id)).toEqual(['1', '2', '3'])
    expect(result.collections[0].hasMore).toBe(false)

    resetNftTrackerCache()
    const cappedFetch = vi.fn().mockImplementation(async url => {
      if (url.includes('/nfts?count=')) return jsonResponse([type(1, 'a', 'ONE')])
      if (url.includes('last_id=2')) return jsonResponse([instance(3, 'alice'), instance(4, 'alice')])
      return jsonResponse([instance(1, 'alice'), instance(2, 'alice')])
    })
    const capped = await collectNftHoldings('alice', {
      limitPerType: 2,
      maxPagesPerType: 2,
      hosts: ['https://a'],
      fetchImpl: cappedFetch
    })
    expect(capped.collections[0].instances).toHaveLength(4)
    expect(capped.collections[0].hasMore).toBe(true)
    expect(cappedFetch).toHaveBeenCalledTimes(3)
  })

  it('keeps partial results when one collection fails', async () => {
    const fetchImpl = vi.fn().mockImplementation(async url => {
      if (url.includes('/nfts?count=')) return jsonResponse([type(1, 'a', 'ONE'), type(2, 'b', 'TWO')])
      if (url.includes('/nfts/a/ONE')) return jsonResponse([instance(1, 'alice')])
      return jsonResponse({ error: 'boom' }, { ok: false, status: 503 })
    })
    const result = await collectNftHoldings('alice', {
      limitPerType: 2,
      maxPagesPerType: 1,
      hosts: ['https://a'],
      fetchImpl
    })
    expect(result.ok).toBe(true)
    expect(result.failed).toBe(1)
    expect(result.collections).toHaveLength(1)
    expect(result.tokenCount).toBe(1)
  })

  it('aborts without fetching when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn()
    const result = await collectNftHoldings('alice', { hosts: ['https://a'], fetchImpl, signal: controller.signal })
    expect(result).toMatchObject({ ok: false, error: 'Aborted', aborted: true })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
