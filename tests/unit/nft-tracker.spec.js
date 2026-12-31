import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  NFT_TRACKER_HOSTS,
  encodeNftTagFilter,
  fetchNftInstances,
  fetchNftInstancesByTrx,
  fetchNftSyncStatus,
  fetchNftTrxResults,
  fetchNftTypes,
  nftTrackerHostsFromBeacon,
  resetNftTrackerCache,
  resetNftTrackerHosts
} from '../../src/services/hive/nftTracker'
import {
  decodeNftCustomJson,
  decodeNftInstanceId,
  describeNftAction,
  isValidNftTrxId,
  nftInventoryPath,
  nftTypePath,
  normalizeNftAction,
  parseNftInstanceData,
  splitNftSymbol
} from '../../src/services/hive/nftProtocol'

function jsonResponse (body, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => body }
}

afterEach(() => {
  resetNftTrackerCache()
  resetNftTrackerHosts()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('NFT protocol helpers', () => {
  it('splits creator and symbol from a protocol symbol', () => {
    expect(splitNftSymbol('omgomg/HERO')).toEqual({ creator: 'omgomg', symbol: 'HERO' })
    expect(splitNftSymbol('BARE')).toEqual({ creator: '', symbol: 'BARE' })
    expect(splitNftSymbol('')).toEqual({ creator: '', symbol: '' })
  })

  it('accepts only 40-hex transaction ids', () => {
    expect(isValidNftTrxId('62e5752db1bca81663c57422710616baee4807a7')).toBe(true)
    expect(isValidNftTrxId('not-a-trx')).toBe(false)
    expect(isValidNftTrxId('')).toBe(false)
    expect(isValidNftTrxId(null)).toBe(false)
  })

  it('decodes a single action and an array of actions', () => {
    const single = decodeNftCustomJson({
      id: 'NFT',
      json: JSON.stringify({
        action: 'issue',
        symbol: 'omgomg/HERO',
        holder: 'hivetoday',
        data: { level: 1 },
        tags: ['wolf', 'hero'],
        soulbound: true
      })
    })
    expect(single.ok).toBe(true)
    expect(single.actions).toHaveLength(1)
    expect(single.actions[0]).toMatchObject({
      action: 'issue',
      creator: 'omgomg',
      tokenSymbol: 'HERO',
      holder: 'hivetoday',
      tags: ['wolf', 'hero'],
      soulbound: true
    })

    const multiple = decodeNftCustomJson({
      id: 'NFT',
      json: JSON.stringify([
        { action: 'transfer', symbol: 'omgomg/HERO', ids: [1, '2'], to: 'bob' },
        { action: 'soulbind', symbol: 'omgomg/HERO', ids: [3], soulbound: true }
      ])
    })
    expect(multiple.actions).toHaveLength(2)
    expect(multiple.actions[0].ids).toEqual(['1', '2'])
    expect(multiple.actions[1].ids).toEqual(['3'])
  })

  it('reports malformed JSON and ignores non-NFT operations', () => {
    expect(decodeNftCustomJson({ id: 'NFT', json: '{broken' })).toMatchObject({ ok: false, actions: [] })
    expect(decodeNftCustomJson({ id: 'hive-engine', json: '{}' })).toMatchObject({ ok: false, actions: [] })
    expect(decodeNftCustomJson(null)).toMatchObject({ ok: false, actions: [] })
  })

  it('parses instance data that arrives as a JSON string', () => {
    expect(parseNftInstanceData('{"gen":1,"name":"Char"}')).toMatchObject({
      ok: true,
      value: { gen: 1, name: 'Char' }
    })
    expect(parseNftInstanceData('{"gen":1}').pretty).toContain('"gen": 1')
    expect(parseNftInstanceData('plain text')).toMatchObject({ ok: false, value: 'plain text' })
    expect(parseNftInstanceData(null)).toMatchObject({ ok: true, value: null, pretty: '' })
  })

  it('describes actions honestly, including burns', () => {
    const issue = normalizeNftAction({ action: 'issue', symbol: 'a/B', holder: 'bob', soulbound: true })
    expect(describeNftAction(issue)).toBe('issued a/B to @bob · soulbound')

    const transfer = normalizeNftAction({ action: 'transfer', symbol: 'a/B', ids: [1, 2], to: 'null' })
    expect(describeNftAction(transfer)).toBe('transferred 2 tokens of a/B burn')

    const unknown = normalizeNftAction({ action: 'experimental', symbol: 'a/B' })
    expect(describeNftAction(unknown)).toBe('experimental on a/B')
    expect(describeNftAction(null)).toBe('NFT action')
  })

  it('decodes a tracker instance id into block and sequence parts', () => {
    const decoded = decodeNftInstanceId('8238210731433392998282029299184697344')
    expect(decoded).toMatchObject({ blockNum: 103980838, subsequentNo: 0 })
    expect(decoded.typeId).toBeGreaterThan(0)
    expect(decodeNftInstanceId('abc')).toBeNull()
    expect(decodeNftInstanceId('')).toBeNull()
  })

  it('builds encoded route paths', () => {
    expect(nftTypePath('omgomg', 'HERO')).toBe('/nfts/omgomg/HERO')
    expect(nftTypePath('a b', 'c/d')).toBe('/nfts/a%20b/c%2Fd')
    expect(nftInventoryPath('alice')).toBe('/@alice/nfts')
  })
})

describe('nftTracker client', () => {
  it('prefers advertised tracker hosts by score then keeps static fallbacks', () => {
    const hosts = nftTrackerHostsFromBeacon({
      low: { endpoint: 'https://low', score: 30, features: ['nft_tracker_api'] },
      high: { endpoint: 'https://high', score: 90, features: ['nft_tracker_api'] },
      plain: { endpoint: 'https://plain', score: 100, features: ['broadcast'] }
    })
    expect(hosts[0]).toBe('https://high')
    expect(hosts[1]).toBe('https://low')
    expect(hosts).toContain(NFT_TRACKER_HOSTS[0])
    expect(hosts).not.toContain('https://plain')
    expect(nftTrackerHostsFromBeacon(null)).toEqual(NFT_TRACKER_HOSTS)
  })

  it('fails over to the next host on HTTP errors and caches success', async () => {
    const rows = [{ id: 1, creator: 'betterdev', owner: 'betterdev', symbol: 'TEST' }]
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'down' }, { ok: false, status: 503 }))
      .mockResolvedValueOnce(jsonResponse(rows))
    const first = await fetchNftTypes({ hosts: ['https://a', 'https://b'], fetchImpl })
    expect(first).toMatchObject({ ok: true, host: 'https://b', data: rows })
    expect(fetchImpl.mock.calls[0][0]).toBe('https://a/nft-tracker-api/nfts?count=1000')
    expect(fetchImpl.mock.calls[1][0]).toBe('https://b/nft-tracker-api/nfts?count=1000')

    const cached = await fetchNftTypes({ hosts: ['https://a', 'https://b'], fetchImpl })
    expect(cached.data).toEqual(rows)
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    const forced = await fetchNftTypes({ hosts: ['https://c'], fetchImpl: vi.fn().mockResolvedValue(jsonResponse(rows)), force: true })
    expect(forced.host).toBe('https://c')
  })

  it('deduplicates identical in-flight requests', async () => {
    let release
    const gate = new Promise(resolve => { release = resolve })
    const fetchImpl = vi.fn().mockImplementation(async () => {
      await gate
      return jsonResponse([{ id: '1', holder: 'alice', symbol: 'a/B' }])
    })
    const first = fetchNftInstances('a', 'B', { hosts: ['https://a'], fetchImpl })
    const second = fetchNftInstances('a', 'B', { hosts: ['https://a'], fetchImpl })
    release()
    const [one, two] = await Promise.all([first, second])
    expect(one.data).toEqual(two.data)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl.mock.calls[0][0]).toBe('https://a/nft-tracker-api/nfts/a/B?count=100')
  })

  it('rejects invalid transaction ids without calling the network', async () => {
    const fetchImpl = vi.fn()
    for (const call of [fetchNftInstancesByTrx, fetchNftTrxResults]) {
      const result = await call('nope', { hosts: ['https://a'], fetchImpl })
      expect(result.ok).toBe(false)
      expect(result.error).toBe('Invalid transaction ID')
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('queries trx endpoints with lowercased ids and pagination params', async () => {
    const trxId = '62E5752DB1BCA81663C57422710616BAEE4807A7'
    const fetchImpl = vi.fn().mockImplementation(async () => jsonResponse([{ id: 1 }]))
    const instances = await fetchNftInstancesByTrx(trxId, { hosts: ['https://a'], fetchImpl })
    expect(instances.ok).toBe(true)
    expect(fetchImpl.mock.calls[0][0]).toBe('https://a/nft-tracker-api/nfts/by-trx/' + trxId.toLowerCase())

    fetchImpl.mockClear()
    const results = await fetchNftTrxResults(trxId, { hosts: ['https://a'], fetchImpl })
    expect(results.ok).toBe(true)
    expect(fetchImpl.mock.calls[0][0]).toBe('https://a/nft-tracker-api/trx/' + trxId.toLowerCase() + '/results')

    fetchImpl.mockClear()
    await fetchNftInstances('a', 'B', { hosts: ['https://a'], fetchImpl, lastId: '123', count: 99999 })
    expect(fetchImpl.mock.calls[0][0]).toBe('https://a/nft-tracker-api/nfts/a/B?count=1000&last_id=123')
  })

  it('rejects unexpected response shapes and reports all hosts failing', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ not: 'an array' }))
    const result = await fetchNftTypes({ hosts: ['https://a', 'https://b'], fetchImpl })
    expect(result).toEqual({ ok: false, error: 'Unexpected response' })
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    const sync = await fetchNftSyncStatus({ hosts: ['https://a'], fetchImpl: vi.fn().mockResolvedValue(jsonResponse([])) })
    expect(sync.ok).toBe(false)
  })

  it('returns sync status for a valid payload', async () => {
    const data = { last_block_num: 112991362, last_block_time: '2026-12-31T01:11:18' }
    const result = await fetchNftSyncStatus({ hosts: ['https://a'], fetchImpl: vi.fn().mockResolvedValue(jsonResponse(data)) })
    expect(result).toMatchObject({ ok: true, data })
  })

  it('returns Aborted when the caller aborts and never retries another host', async () => {
    const controller = new AbortController()
    const fetchImpl = vi.fn().mockImplementation((url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })))
    }))
    const pending = fetchNftSyncStatus({ hosts: ['https://a', 'https://b'], fetchImpl, signal: controller.signal })
    controller.abort()
    const result = await pending
    expect(result).toMatchObject({ ok: false, error: 'Aborted' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('times out a hanging host and continues', async () => {
    const fetchImpl = vi.fn()
      .mockImplementationOnce((url, { signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })))
      }))
      .mockResolvedValueOnce(jsonResponse([{ id: '1' }]))
    const result = await fetchNftInstancesByTrx('62e5752db1bca81663c57422710616baee4807a7', {
      hosts: ['https://slow', 'https://ok'],
      fetchImpl,
      timeoutMs: 10
    })
    expect(result).toMatchObject({ ok: true, host: 'https://ok' })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('passes holder filtering and encodes tag paths', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse([{ id: '1', holder: 'alice' }]))
    const result = await fetchNftInstances('a', 'B', {
      hosts: ['https://a'],
      fetchImpl,
      holder: 'alice',
      tags: 'rare, epic |fire',
      count: 20
    })
    expect(result.ok).toBe(true)
    expect(fetchImpl.mock.calls[0][0]).toBe('https://a/nft-tracker-api/nfts/a/B/rare,epic|fire?count=20&holder=alice')
    expect(encodeNftTagFilter('')).toBe('')
    expect(encodeNftTagFilter(' , | ')).toBe('')
    expect(encodeNftTagFilter('a b/c')).toBe('a%20b%2Fc')
  })

  it('falls back to the global browser fetch when no fetchImpl is passed', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse([{ id: '1', creator: 'a', symbol: 'B' }]))
    vi.stubGlobal('fetch', fetchImpl)
    const result = await fetchNftTypes({ hosts: ['https://a'], count: 5, force: true })
    expect(result).toMatchObject({ ok: true, host: 'https://a' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl.mock.calls[0][0]).toBe('https://a/nft-tracker-api/nfts?count=5')
  })
})
