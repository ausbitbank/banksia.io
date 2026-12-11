import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadCached: vi.fn((_key, fetcher) => fetcher()),
  resolveHosts: vi.fn(async () => ['https://sense.example']),
  searchPosts: vi.fn(async () => ({ ok: true, posts: [{ permlink: 'p' }] })),
  searchAuthors: vi.fn(async () => ({ ok: true, authors: ['alice'] })),
  similar: vi.fn(async () => ({ ok: true, posts: [{ permlink: 's' }] }))
}))

vi.mock('../../src/services/cache', () => ({ loadCached: mocks.loadCached }))
vi.mock('../../src/services/hive/hiveSense', () => ({
  resolveHiveSenseHosts: mocks.resolveHosts,
  searchHiveSensePosts: mocks.searchPosts,
  searchHiveSenseAuthors: mocks.searchAuthors,
  fetchSimilarPosts: mocks.similar
}))

const { fetchHiveSenseAuthors, fetchHiveSenseSearch, fetchHiveSenseSimilar } = await import('../../src/services/hive/hiveSenseSearch')

beforeEach(() => {
  vi.clearAllMocks()
})

describe('hiveSenseSearch', () => {
  it('rejects short queries without touching the provider', async () => {
    expect(await fetchHiveSenseSearch('a')).toMatchObject({ ok: false })
    expect(await fetchHiveSenseAuthors('a')).toMatchObject({ ok: false })
    expect(mocks.searchPosts).not.toHaveBeenCalled()
  })

  it('lower-cases and sends the resolved hosts', async () => {
    const result = await fetchHiveSenseSearch('  Hive  ')
    expect(result.ok).toBe(true)
    expect(mocks.searchPosts).toHaveBeenCalledWith('hive', expect.objectContaining({ hosts: ['https://sense.example'] }))
  })

  it('passes undefined hosts when discovery fails', async () => {
    mocks.resolveHosts.mockRejectedValueOnce(new Error('offline'))
    await fetchHiveSenseSearch('hive')
    expect(mocks.searchPosts).toHaveBeenLastCalledWith('hive', expect.objectContaining({ hosts: undefined }))
  })

  it('requires author and permlink for similar posts', async () => {
    expect(await fetchHiveSenseSimilar('', 'slug')).toMatchObject({ ok: false })
    expect(await fetchHiveSenseSimilar('alice', 'slug')).toMatchObject({ ok: true })
  })

  it('normalises the author handle for similar posts and authors', async () => {
    await fetchHiveSenseSimilar('@Alice', 'slug')
    expect(mocks.similar).toHaveBeenCalledWith('alice', 'slug', expect.any(Object))
    await fetchHiveSenseAuthors('Topic')
    expect(mocks.searchAuthors).toHaveBeenCalledWith('topic', expect.any(Object))
  })
})
