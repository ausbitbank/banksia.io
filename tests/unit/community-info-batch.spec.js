import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiListCommunities, bridgeRequest } = vi.hoisted(() => ({
  apiListCommunities: vi.fn(),
  bridgeRequest: vi.fn()
}))

vi.mock('../../src/services/api', () => ({ apiListCommunities, bridgeRequest }))

async function chainData () {
  return import('../../src/services/chain/chainData')
}

describe('fetchCommunityInfoBatch', () => {
  beforeEach(() => {
    vi.resetModules()
    apiListCommunities.mockReset()
    bridgeRequest.mockReset()
    apiListCommunities.mockResolvedValue([])
    bridgeRequest.mockImplementation(async (method, params) => ({
      name: params.name,
      title: 'Community ' + params.name,
      subscribers: 10
    }))
  })

  it('does not walk every ranked page for a short subscription list', async () => {
    const data = await chainData()
    const result = await data.fetchCommunityInfoBatch(['hive-111111'], { fallback: true })

    expect(result['hive-111111']).toMatchObject({ title: 'Community hive-111111' })
    expect(apiListCommunities).toHaveBeenCalledTimes(1)
    expect(bridgeRequest).toHaveBeenCalledWith('get_community', expect.objectContaining({
      name: 'hive-111111'
    }))
  })

  it('resolves missing communities by exact name instead of a title search', async () => {
    apiListCommunities.mockResolvedValue([
      { name: 'hive-111111', title: 'Popular' }
    ])
    const data = await chainData()
    const result = await data.fetchCommunityInfoBatch(['hive-111111', 'hive-999999'], { fallback: true })

    expect(result['hive-111111'].title).toBe('Popular')
    expect(result['hive-999999'].title).toBe('Community hive-999999')
    expect(apiListCommunities).toHaveBeenCalledTimes(2)
    expect(bridgeRequest).toHaveBeenCalledTimes(1)
  })

  it('can skip the long-tail pass for picker metadata', async () => {
    const data = await chainData()
    await data.fetchCommunityInfoBatch(['hive-111111'], { fallback: false, maxPages: 1 })

    expect(apiListCommunities).toHaveBeenCalledTimes(1)
    expect(bridgeRequest).not.toHaveBeenCalled()
  })

  it('clamps the ranked page size to the bridge maximum', async () => {
    const data = await chainData()
    await data.fetchCommunityInfoBatch(['hive-111111'], { limit: 500, fallback: false })

    expect(apiListCommunities).toHaveBeenCalledWith({
      last: '',
      limit: 100,
      query: null,
      sort: 'rank'
    })
  })
})
