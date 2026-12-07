import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  bridgeRequest: vi.fn(),
  loadCached: vi.fn((_key, fetcher) => fetcher())
}))

vi.mock('../../src/services/api', () => ({
  bridgeRequest: mocks.bridgeRequest
}))

vi.mock('../../src/services/cache', () => ({
  loadCached: mocks.loadCached
}))

const {
  DEFAULT_BLACKLIST_CACHE_KEY,
  DEFAULT_BLACKLIST_SOURCE,
  DEFAULT_BLACKLIST_STORAGE_KEY,
  DEFAULT_BLACKLIST_STORAGE_MAX_AGE_MS,
  defaultBlacklistState,
  ensureDefaultBlacklist,
  normalizeDefaultBlacklistResponse,
  readDefaultBlacklistCache,
  resetDefaultBlacklistState
} = await import('../../src/services/defaultBlacklist')

beforeEach(() => {
  mocks.bridgeRequest.mockReset()
  mocks.loadCached.mockReset()
  mocks.loadCached.mockImplementation((_key, fetcher) => fetcher())
  resetDefaultBlacklistState()
})

describe('default @hiveio warning list', () => {
  it('normalizes and dedupes the public list', () => {
    const snapshot = normalizeDefaultBlacklistResponse([
      { name: 'Alice' },
      { name: 'alice' },
      { name: 'bad.actor' },
      { name: '' },
      '<script>'
    ])
    expect(snapshot.names).toEqual(['alice', 'bad.actor'])
    expect(snapshot.total).toBe(5)
    expect(snapshot.truncated).toBe(false)
  })

  it('rehydrates a recent cache for repeat visits', () => {
    localStorage.setItem(DEFAULT_BLACKLIST_STORAGE_KEY, JSON.stringify({
      sourceId: DEFAULT_BLACKLIST_SOURCE.id,
      savedAt: Date.now() - 60_000,
      names: ['Alice', 'scam'],
      total: 2,
      truncated: false
    }))

    const cached = readDefaultBlacklistCache()
    expect(cached.names).toEqual(['alice', 'scam'])
    expect(cached.total).toBe(2)
  })

  it('ignores a stale, foreign or malformed cache', () => {
    const base = {
      sourceId: DEFAULT_BLACKLIST_SOURCE.id,
      savedAt: Date.now(),
      names: ['scam'],
      total: 1,
      truncated: false
    }
    localStorage.setItem(DEFAULT_BLACKLIST_STORAGE_KEY, JSON.stringify({
      ...base,
      savedAt: Date.now() - DEFAULT_BLACKLIST_STORAGE_MAX_AGE_MS - 1
    }))
    expect(readDefaultBlacklistCache()).toBeNull()

    localStorage.setItem(DEFAULT_BLACKLIST_STORAGE_KEY, JSON.stringify({ ...base, sourceId: 'other' }))
    expect(readDefaultBlacklistCache()).toBeNull()

    localStorage.setItem(DEFAULT_BLACKLIST_STORAGE_KEY, '{not json')
    expect(readDefaultBlacklistCache()).toBeNull()
  })

  it('loads the list into shared state', async () => {
    mocks.bridgeRequest.mockResolvedValue([{ name: 'Alice' }, { name: 'scam' }])

    const state = await ensureDefaultBlacklist()
    expect(mocks.bridgeRequest).toHaveBeenCalledWith('get_follow_list', {
      observer: 'hiveio',
      follow_type: 'blacklisted'
    })
    expect(mocks.loadCached).toHaveBeenCalledWith(
      DEFAULT_BLACKLIST_CACHE_KEY,
      expect.any(Function),
      expect.objectContaining({ force: false })
    )
    expect(state).toBe(defaultBlacklistState)
    expect(state.status).toBe('ready')
    expect(state.names).toEqual(['alice', 'scam'])
    expect(readDefaultBlacklistCache().names).toEqual(['alice', 'scam'])
  })

  it('fails open with an error state instead of rejecting', async () => {
    mocks.bridgeRequest.mockRejectedValue(new Error('node down'))

    const state = await ensureDefaultBlacklist()
    expect(state.status).toBe('error')
    expect(state.error).toBe('node down')
    expect(state.names).toEqual([])
  })

  it('rejects a malformed response and reports it', async () => {
    mocks.bridgeRequest.mockResolvedValue({ result: 'stub' })

    const state = await ensureDefaultBlacklist()
    expect(state.status).toBe('error')
    expect(state.error).toBe('Unexpected default blacklist response')
  })

  it('marks a list above the cap as a partial index', () => {
    const rows = Array.from({ length: 10002 }, (_, index) => ({ name: 'user' + index }))
    const snapshot = normalizeDefaultBlacklistResponse(rows)
    expect(snapshot.names).toHaveLength(10000)
    expect(snapshot.truncated).toBe(true)
    expect(snapshot.total).toBe(10002)
  })
})
