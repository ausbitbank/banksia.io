import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeBitMaskFilter, operations } from '../../src/services/hive/hiveOperations'

const {
  apiGetAccountHistory,
  apiGetAccounts,
  apiGetAccountHistoryFiltered,
  apiGetGlobalProps,
  apiGetHardforkVersion,
  apiGetWitnessesByVote,
  apiGetFollowers,
  apiGetFollowing,
  apiRankedPosts
} = vi.hoisted(() => ({
  apiGetAccounts: vi.fn(),
  apiGetAccountHistory: vi.fn(),
  apiGetAccountHistoryFiltered: vi.fn(),
  apiGetGlobalProps: vi.fn(),
  apiGetHardforkVersion: vi.fn(),
  apiGetWitnessesByVote: vi.fn(),
  apiGetFollowers: vi.fn(),
  apiGetFollowing: vi.fn(),
  apiRankedPosts: vi.fn()
}))

vi.mock('../../src/services/api', () => ({
  apiGetAccounts,
  apiGetAccountHistory,
  apiGetAccountHistoryFiltered,
  apiGetGlobalProps,
  apiGetHardforkVersion,
  apiGetWitnessesByVote,
  apiGetWitnessByAccount: vi.fn(),
  apiGetFollowCount: vi.fn(),
  apiGetFollowers,
  apiGetFollowing,
  apiRankedPosts,
  apiGetMedianHistoryPrice: vi.fn(),
  apiGetTicker: vi.fn(),
  apiGetOpenOrders: vi.fn(),
  bridgeRequest: vi.fn()
}))

async function chainData () {
  return import('../../src/services/chain/chainData')
}

describe('chain data cache', () => {
  beforeEach(() => {
    vi.resetModules()
    apiGetAccounts.mockReset()
    apiGetAccountHistory.mockReset()
    apiGetAccountHistoryFiltered.mockReset()
    apiGetGlobalProps.mockReset()
    apiGetHardforkVersion.mockReset()
    apiGetHardforkVersion.mockResolvedValue('1.28.0')
    apiGetWitnessesByVote.mockReset()
    apiGetFollowers.mockReset()
    apiGetFollowing.mockReset()
    apiRankedPosts.mockReset()
  })

  it('caches account reads, supports force and invalidates by account', async () => {
    apiGetAccounts.mockImplementation(async names => names.map(name => ({ name, balance: '1.000 HIVE' })))
    const data = await chainData()

    expect((await data.fetchAccount('alice')).name).toBe('alice')
    expect((await data.fetchAccount('alice')).name).toBe('alice')
    expect(apiGetAccounts).toHaveBeenCalledTimes(1)

    await data.fetchAccount('alice', { force: true })
    expect(apiGetAccounts).toHaveBeenCalledTimes(2)

    data.invalidateAccountCache('alice')
    await data.fetchAccount('alice')
    expect(apiGetAccounts).toHaveBeenCalledTimes(3)
  })

  it('keeps uint64 operation filters exact instead of rounding them', async () => {
    apiGetAccountHistoryFiltered.mockResolvedValue([])
    const data = await chainData()
    const low = '9302185030334021642'

    await data.fetchAccountHistoryFiltered('alice', { low, high: 0 })

    expect(apiGetAccountHistoryFiltered).toHaveBeenCalledWith(
      'alice', { from: -1, limit: 1000, low, high: null }
    )
  })

  it('rejects a filtered history failure instead of caching unfiltered rows', async () => {
    apiGetAccountHistoryFiltered.mockRejectedValue(new Error('filter unsupported'))
    apiGetAccountHistory.mockResolvedValue([[1, { op: ['transfer', {}] }]])
    const data = await chainData()

    await expect(data.fetchAccountHistoryFiltered('alice', { from: -1, limit: 1000, low: '1' }))
      .rejects.toThrow('filter unsupported')
    expect(apiGetAccountHistory).not.toHaveBeenCalled()

    await expect(data.fetchAccountHistoryFiltered('alice', { from: -1, limit: 1000, low: '1' }))
      .rejects.toThrow('filter unsupported')
    expect(apiGetAccountHistoryFiltered).toHaveBeenCalledTimes(2)
  })

  it('treats an unknown-tag bridge rejection as an empty post search', async () => {
    const error = new Error('Assert Exception')
    error.cause = { data: { message: 'Assert Exception', extension: { assertion_expression: 'Tag nope does not exist' } } }
    apiRankedPosts.mockRejectedValue(error)
    const data = await chainData()

    await expect(data.fetchPostSearch({ tags: 'nope', communities: 'nope' })).resolves.toEqual([])

    apiRankedPosts.mockRejectedValue(new Error('node down'))
    await expect(data.fetchPostSearch({ tags: 'photography' })).rejects.toThrow('node down')
  })

  it('batches missing accounts and reuses cached entries', async () => {
    apiGetAccounts.mockImplementation(async names => names.map(name => ({ name })))
    const data = await chainData()

    expect(await data.fetchAccounts(['alice', 'bob'])).toHaveLength(2)
    expect(apiGetAccounts).toHaveBeenCalledTimes(1)
    expect(apiGetAccounts).toHaveBeenLastCalledWith(['alice', 'bob'])

    expect(await data.fetchAccounts(['alice', 'bob', 'carol'])).toHaveLength(3)
    expect(apiGetAccounts).toHaveBeenCalledTimes(2)
    expect(apiGetAccounts).toHaveBeenLastCalledWith(['carol'])
  })

  it('returns every account even when the cache evicts older entries', async () => {
    const names = Array.from({ length: 450 }, (_, index) => 'user' + String(index).padStart(3, '0'))
    apiGetAccounts.mockImplementation(async batch => batch.map(name => ({ name })))
    const data = await chainData()

    const accounts = await data.fetchAccounts(names)
    expect(accounts).toHaveLength(names.length)
    expect(accounts[0].name).toBe(names[0])
    expect(accounts[accounts.length - 1].name).toBe(names[names.length - 1])
  })

  it('caches global properties and witnesses', async () => {
    apiGetGlobalProps.mockResolvedValue({ head_block_number: 100 })
    apiGetWitnessesByVote.mockResolvedValue([{ owner: 'alice' }])
    const data = await chainData()

    expect((await data.fetchGlobalProps()).head_block_number).toBe(100)
    expect((await data.fetchGlobalProps()).head_block_number).toBe(100)
    expect(apiGetGlobalProps).toHaveBeenCalledTimes(1)

    expect(await data.fetchWitnessesByVote(6)).toHaveLength(1)
    expect(await data.fetchWitnessesByVote(6)).toHaveLength(1)
    expect(apiGetWitnessesByVote).toHaveBeenCalledTimes(1)

    data.invalidateWitnessCache()
    await data.fetchWitnessesByVote(6)
    expect(apiGetWitnessesByVote).toHaveBeenCalledTimes(2)
  })

  it('reads witness rows and the chain head as one fresh snapshot', async () => {
    apiGetGlobalProps.mockResolvedValueOnce({ head_block_number: 100 })
    apiGetWitnessesByVote.mockResolvedValueOnce([{ owner: 'alice', last_confirmed_block_num: 95 }])
    apiGetHardforkVersion.mockResolvedValueOnce('1.28.0')
    const data = await chainData()

    await data.fetchGlobalProps()
    await data.fetchWitnessesByVote(200)

    // A stale witness list beside a newer head is what made every scheduled
    // witness look like it missed blocks after SPA navigation.
    apiGetGlobalProps.mockResolvedValueOnce({ head_block_number: 500 })
    apiGetWitnessesByVote.mockResolvedValueOnce([{ owner: 'alice', last_confirmed_block_num: 495 }])
    apiGetHardforkVersion.mockResolvedValueOnce('1.28.0')

    const snapshot = await data.fetchWitnessSnapshot(200)

    expect(snapshot.headBlock).toBe(500)
    expect(snapshot.hardforkVersion).toBe('1.28.0')
    expect(snapshot.witnesses[0].last_confirmed_block_num).toBe(495)
    expect(apiGetGlobalProps).toHaveBeenCalledTimes(2)
    expect(apiGetWitnessesByVote).toHaveBeenCalledTimes(2)
  })

  it('reports an unknown head instead of a stale one when properties fail', async () => {
    apiGetGlobalProps.mockRejectedValue(new Error('node down'))
    apiGetWitnessesByVote.mockResolvedValue([{ owner: 'alice', last_confirmed_block_num: 95 }])
    const data = await chainData()

    const snapshot = await data.fetchWitnessSnapshot(200)

    expect(snapshot.headBlock).toBe(0)
    expect(snapshot.witnesses).toHaveLength(1)
  })

  it('caches follower and following pages by account and cursor', async () => {
    apiGetFollowers.mockResolvedValue([{ follower: 'alice' }])
    apiGetFollowing.mockResolvedValue([{ following: 'bob' }])
    const data = await chainData()

    expect(await data.fetchConnections('carol', 'followers', { limit: 10 })).toEqual([{ follower: 'alice' }])
    expect(await data.fetchConnections('carol', 'followers', { limit: 10 })).toEqual([{ follower: 'alice' }])
    expect(apiGetFollowers).toHaveBeenCalledTimes(1)
    expect(apiGetFollowers).toHaveBeenCalledWith('carol', '', 10)

    await data.fetchConnections('carol', 'followers', { start: 'alice', limit: 10 })
    expect(apiGetFollowers).toHaveBeenCalledTimes(2)

    expect(await data.fetchConnections('carol', 'following', { limit: 10 })).toEqual([{ following: 'bob' }])
    expect(apiGetFollowing).toHaveBeenCalledWith('carol', '', 10)
  })

  it('pages the viewer following snapshot once and caches it', async () => {
    const first = Array.from({ length: 1000 }, (_, index) => ({ following: 'user' + String(index).padStart(4, '0') }))
    apiGetFollowing
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce([{ following: 'zebra' }])
    const data = await chainData()

    const names = await data.fetchFollowingNames('alice')
    expect(names).toHaveLength(1001)
    expect(names[1001 - 1]).toBe('zebra')
    expect(apiGetFollowing).toHaveBeenNthCalledWith(1, 'alice', '', 1000)
    expect(apiGetFollowing).toHaveBeenNthCalledWith(2, 'alice', 'user0999', 1000)

    expect(await data.fetchFollowingNames('alice')).toHaveLength(1001)
    expect(apiGetFollowing).toHaveBeenCalledTimes(2)
  })

  it('keeps the cached following snapshot in step with follow and unfollow', async () => {
    apiGetFollowing.mockResolvedValue([{ following: 'bob' }])
    const data = await chainData()

    const names = await data.fetchFollowingNames('alice')
    expect(data.rememberFollowing('alice', 'carol', true)).toBe(true)
    expect(data.rememberFollowing('alice', 'bob', false)).toBe(true)
    expect(names).toEqual(['carol'])
    expect(await data.fetchFollowingNames('alice')).toEqual(['carol'])
    expect(data.rememberFollowing('nobody', 'carol', true)).toBe(false)
  })

  it('clears every chain-data cache entry', async () => {
    apiGetAccounts.mockImplementation(async names => names.map(name => ({ name })))
    apiGetGlobalProps.mockResolvedValue({ head_block_number: 1 })
    const data = await chainData()

    await data.fetchAccount('alice')
    await data.fetchGlobalProps()
    data.invalidateAllChainData()

    await data.fetchAccount('alice')
    await data.fetchGlobalProps()
    expect(apiGetAccounts).toHaveBeenCalledTimes(2)
    expect(apiGetGlobalProps).toHaveBeenCalledTimes(2)
  })
})

describe('reward history window', () => {
  const NOW = Date.UTC(2026, 0, 1)
  const DAY_MS = 24 * 60 * 60 * 1000

  function rewardRow (index, at) {
    return [index, {
      op: ['producer_reward', { producer: 'alice', vesting_shares: '1000.000000 VESTS' }],
      timestamp: new Date(at).toISOString().replace('T', ' ').replace('Z', '')
    }]
  }

  function page (startIndex, count, at) {
    return Array.from({ length: count }, (_, offset) => rewardRow(startIndex + offset, at))
  }

  beforeEach(() => {
    vi.resetModules()
    apiGetAccountHistoryFiltered.mockReset()
  })

  it('pages backwards until the window start and filters to reward operations', async () => {
    const recent = page(5000, 1000, NOW - 60 * 60 * 1000)
    const boundary = page(4000, 5, NOW - 40 * DAY_MS)
    apiGetAccountHistoryFiltered
      .mockResolvedValueOnce(recent)
      .mockResolvedValueOnce(boundary)
    const data = await chainData()

    const result = await data.fetchAccountRewardHistory('alice', {
      windowDays: 30,
      now: NOW
    })

    expect(result.rows).toHaveLength(1005)
    expect(result.pages).toBe(2)
    expect(result.truncated).toBe(false)
    expect(result.complete).toBe(true)
    expect(apiGetAccountHistoryFiltered).toHaveBeenNthCalledWith(
      1, 'alice', { from: -1, limit: 1000, low: expect.any(String), high: expect.any(String), signal: null }
    )
    expect(apiGetAccountHistoryFiltered).toHaveBeenNthCalledWith(
      2, 'alice', { from: 4999, limit: 1000, low: expect.any(String), high: expect.any(String), signal: null }
    )
  })

  it('fetches curation history with a curation-only bitmask', async () => {
    const curation = [5000, {
      op: ['curation_reward', {
        curator: 'alice',
        reward: '1000000.000000 VESTS',
        author: 'bob',
        permlink: 'post-1'
      }],
      timestamp: new Date(NOW - 60 * 60 * 1000).toISOString().replace('T', ' ').replace('Z', '')
    }]
    apiGetAccountHistoryFiltered.mockResolvedValueOnce([curation])
    const data = await chainData()

    const result = await data.fetchAccountCurationRewards('alice', {
      windowDays: 30,
      now: NOW
    })

    const [low, high] = makeBitMaskFilter([operations.curation_reward])
    expect(result.rows).toHaveLength(1)
    expect(apiGetAccountHistoryFiltered).toHaveBeenCalledWith(
      'alice', { from: -1, limit: 1000, low, high, signal: null }
    )
  })

  it('stops at the page budget and reports a truncated sample', async () => {
    apiGetAccountHistoryFiltered
      .mockResolvedValueOnce(page(5000, 1000, NOW - 60 * 60 * 1000))
      .mockResolvedValueOnce(page(4000, 1000, NOW - 60 * 60 * 1000))
    const data = await chainData()

    const result = await data.fetchAccountRewardHistory('alice', {
      windowDays: 365,
      maxPages: 2,
      now: NOW
    })

    expect(result.rows).toHaveLength(2000)
    expect(result.pages).toBe(2)
    expect(result.truncated).toBe(true)
    expect(result.complete).toBe(false)
    expect(apiGetAccountHistoryFiltered).toHaveBeenCalledTimes(2)
  })

  it('reports an exhausted account as complete rather than truncated', async () => {
    apiGetAccountHistoryFiltered.mockResolvedValueOnce(page(1, 5, NOW - 2 * DAY_MS))
    const data = await chainData()

    const result = await data.fetchAccountRewardHistory('alice', {
      windowDays: 30,
      now: NOW
    })

    expect(result.rows).toHaveLength(5)
    expect(result.truncated).toBe(false)
    expect(result.complete).toBe(true)
  })

  it('keeps the pages that loaded when a later page fails', async () => {
    apiGetAccountHistoryFiltered
      .mockResolvedValueOnce(page(5000, 1000, NOW - 60 * 60 * 1000))
      .mockRejectedValueOnce(new Error('node fell over'))
    const data = await chainData()

    const result = await data.fetchAccountRewardHistory('alice', {
      windowDays: 365,
      now: NOW
    })

    expect(result.rows).toHaveLength(1000)
    expect(result.truncated).toBe(true)
    expect(result.failed).toBe('node fell over')
  })

  it('resumes from the sequence reported by a history gap', async () => {
    const gap = Object.assign(new Error('gap'), {
      data: { stack: [{ data: { sequence: 42 } }] }
    })
    apiGetAccountHistoryFiltered
      .mockRejectedValueOnce(gap)
      .mockResolvedValueOnce(page(1, 5, NOW - 2 * DAY_MS))
    const data = await chainData()

    const result = await data.fetchAccountRewardHistory('alice', { windowDays: 30, now: NOW })

    expect(result.rows).toHaveLength(5)
    expect(apiGetAccountHistoryFiltered).toHaveBeenNthCalledWith(
      2, 'alice', { from: 42, limit: 1000, low: expect.any(String), high: expect.any(String), signal: null }
    )
  })

  it('clamps the final reward page limit and treats a full clamped page as exhausted', async () => {
    const first = page(501, 1000, NOW - 60 * 60 * 1000)
    const tail = page(0, 501, NOW - 60 * 60 * 1000)
    apiGetAccountHistoryFiltered
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(tail)
    const data = await chainData()

    const result = await data.fetchAccountRewardHistory('alice', { windowDays: 30, now: NOW })

    expect(result.rows).toHaveLength(1501)
    expect(result.pages).toBe(2)
    expect(result.complete).toBe(true)
    expect(result.truncated).toBe(false)
    expect(apiGetAccountHistoryFiltered).toHaveBeenNthCalledWith(
      2, 'alice', { from: 500, limit: 501, low: expect.any(String), high: expect.any(String), signal: null }
    )
  })
})
