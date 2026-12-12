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
  SAFETY_FLOOR_STORAGE_KEY,
  SAFETY_FLOOR_STORAGE_MAX_AGE_MS,
  ensureSafetyFloor,
  hydrateSafetyFloorFromCache,
  normalizeSafetyFloorResponse,
  readSafetyFloorCache,
  resetSafetyFloorState,
  safetyFloorState
} = await import('../../src/services/safetyFloor')

function responseFor (observer) {
  if (observer === 'hiveio') return [{ name: 'Alice' }, { name: 'scam' }]
  if (observer === 'hive.blog') return [{ name: 'phish' }, { name: 'Alice' }]
  return []
}

beforeEach(() => {
  mocks.bridgeRequest.mockReset()
  mocks.loadCached.mockReset()
  mocks.loadCached.mockImplementation((_key, fetcher) => fetcher())
  resetSafetyFloorState()
})

describe('safety floor data', () => {
  it('normalizes and dedupes a public list', () => {
    const snapshot = normalizeSafetyFloorResponse([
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

  it('starts with the bundled @hiveio seed before any network read', () => {
    expect(safetyFloorState.names).toContain('danielito19')
    expect(safetyFloorState.names).toContain('iscrak')
    const hiveio = safetyFloorState.sources.find(item => item.id === 'hiveio-blacklist')
    expect(hiveio.status).toBe('seed')
    expect(safetyFloorState.sources.find(item => item.id === 'hive-blog-phishing').status).toBe('idle')
  })

  it('rehydrates both sources from a recent v2 snapshot', () => {
    localStorage.setItem(SAFETY_FLOOR_STORAGE_KEY, JSON.stringify({
      savedAt: Date.now(),
      sources: {
        'hiveio-blacklist': {
          savedAt: Date.now() - 60_000,
          names: ['Alice', 'scam'],
          total: 2,
          truncated: false
        },
        'hive-blog-phishing': {
          savedAt: Date.now() - 120_000,
          names: ['phish'],
          total: 1,
          truncated: false
        }
      }
    }))

    const cached = readSafetyFloorCache()
    expect(Object.keys(cached.sources)).toEqual(['hiveio-blacklist', 'hive-blog-phishing'])
    hydrateSafetyFloorFromCache()
    expect(safetyFloorState.names).toEqual(expect.arrayContaining(['alice', 'scam', 'phish']))
    expect(safetyFloorState.sources.find(item => item.id === 'hiveio-blacklist').status).toBe('ready')
  })

  it('migrates the pre-merge caches for both lists', () => {
    localStorage.setItem('hive:safety-floor:v1', JSON.stringify({
      sourceId: 'hive-blog-phishing',
      savedAt: Date.now() - 60_000,
      names: ['phish'],
      total: 1,
      truncated: false
    }))
    localStorage.setItem('hive:default-blacklist:v1', JSON.stringify({
      sourceId: 'hiveio-blacklist',
      savedAt: Date.now() - 30_000,
      names: ['scam'],
      total: 1,
      truncated: false
    }))

    const cached = readSafetyFloorCache()
    expect(cached.sources['hive-blog-phishing'].names).toEqual(['phish'])
    expect(cached.sources['hiveio-blacklist'].names).toEqual(['scam'])
    hydrateSafetyFloorFromCache()
    expect(safetyFloorState.names).toEqual(expect.arrayContaining(['phish', 'scam']))
  })

  it('ignores a stale, foreign or malformed snapshot', () => {
    localStorage.setItem(SAFETY_FLOOR_STORAGE_KEY, JSON.stringify({
      savedAt: Date.now() - SAFETY_FLOOR_STORAGE_MAX_AGE_MS - 1,
      sources: {
        'hiveio-blacklist': {
          savedAt: Date.now() - SAFETY_FLOOR_STORAGE_MAX_AGE_MS - 1,
          names: ['scam'],
          total: 1,
          truncated: false
        }
      }
    }))
    expect(readSafetyFloorCache()).toBeNull()

    localStorage.setItem(SAFETY_FLOOR_STORAGE_KEY, '{not json')
    expect(readSafetyFloorCache()).toBeNull()

    localStorage.setItem(SAFETY_FLOOR_STORAGE_KEY, JSON.stringify({
      sources: { 'hiveio-blacklist': { savedAt: Date.now(), names: ['<script>'] } }
    }))
    expect(readSafetyFloorCache()).toBeNull()
  })

  it('loads both lists and exposes per-source counts and provenance', async () => {
    mocks.bridgeRequest.mockImplementation((_method, params) => Promise.resolve(responseFor(params.observer)))

    const state = await ensureSafetyFloor()
    expect(mocks.bridgeRequest).toHaveBeenCalledWith('get_follow_list', {
      observer: 'hiveio',
      follow_type: 'blacklisted'
    })
    expect(mocks.bridgeRequest).toHaveBeenCalledWith('get_follow_list', {
      observer: 'hive.blog',
      follow_type: 'muted'
    })
    expect(state.names).toEqual(expect.arrayContaining(['alice', 'scam', 'phish']))
    const hiveio = state.sources.find(item => item.id === 'hiveio-blacklist')
    const hiveblog = state.sources.find(item => item.id === 'hive-blog-phishing')
    expect(hiveio.status).toBe('ready')
    expect(hiveio.names).toEqual(['alice', 'scam'])
    expect(hiveblog.names).toEqual(['phish', 'alice'])
    expect(readSafetyFloorCache().sources['hive-blog-phishing'].names).toEqual(['phish', 'alice'])
  })

  it('only refreshes the requested source', async () => {
    mocks.bridgeRequest.mockImplementation((_method, params) => Promise.resolve(responseFor(params.observer)))

    await ensureSafetyFloor({ force: true, sources: ['hiveio-blacklist'] })
    expect(mocks.bridgeRequest).toHaveBeenCalledTimes(1)
    expect(mocks.bridgeRequest).toHaveBeenCalledWith('get_follow_list', {
      observer: 'hiveio',
      follow_type: 'blacklisted'
    })
  })

  it('does not refetch a source inside its TTL', async () => {
    mocks.bridgeRequest.mockImplementation((_method, params) => Promise.resolve(responseFor(params.observer)))

    await ensureSafetyFloor()
    mocks.bridgeRequest.mockClear()
    await ensureSafetyFloor()
    expect(mocks.bridgeRequest).not.toHaveBeenCalled()
  })

  it('keeps the seed when a source fails and reports the error', async () => {
    mocks.bridgeRequest.mockRejectedValue(new Error('node down'))

    const state = await ensureSafetyFloor()
    expect(state.status).toBe('ready')
    expect(state.error).toBe('node down')
    expect(state.names).toContain('danielito19')
    const hiveblog = state.sources.find(item => item.id === 'hive-blog-phishing')
    expect(hiveblog.status).toBe('error')
    expect(hiveblog.names).toEqual([])
  })

  it('rejects a malformed response per source', async () => {
    mocks.bridgeRequest.mockResolvedValue({ result: 'stub' })

    const state = await ensureSafetyFloor()
    const hiveio = state.sources.find(item => item.id === 'hiveio-blacklist')
    expect(hiveio.error).toBe('Unexpected safety floor response')
    expect(hiveio.status).toBe('ready')
    expect(hiveio.names).toContain('danielito19')
  })

  it('marks a list above the cap as a partial index', () => {
    const rows = Array.from({ length: 10002 }, (_, index) => ({ name: 'user' + index }))
    const snapshot = normalizeSafetyFloorResponse(rows)
    expect(snapshot.names).toHaveLength(10000)
    expect(snapshot.truncated).toBe(true)
    expect(snapshot.total).toBe(10002)
  })
})
