import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/services/chain/chainData', () => ({
  fetchAccounts: vi.fn()
}))

vi.mock('../../src/services/api', () => ({
  apiGetFollowers: vi.fn(),
  bridgeRequest: vi.fn()
}))

import { fetchAccounts } from '../../src/services/chain/chainData'
import { apiGetFollowers, bridgeRequest } from '../../src/services/api'
import {
  PEAKD_FOLLOWER_PAGE_SIZE,
  checkPeakdMembership,
  clearBadgeCache,
  describeBadgeValue,
  fetchBadgeSuggestions,
  fetchHiveBuzzBadges,
  fetchHiveBuzzStats,
  fetchPeakdBadgeAccountNames,
  fetchPeakdBadges,
  formatBadgeValue,
  hivebuzzLevelBadge,
  isSafeBadgeImage,
  normalizeBadge,
  resolveProfileBadges
} from '../../src/services/badges'
import { credentialFor, isCredentialBadge } from '../../src/data/badges/credentials'

function jsonResponse (value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function peakdAccount (name, profile) {
  return {
    name,
    posting_json_metadata: JSON.stringify({ profile })
  }
}

function hivebuzzFetch ({ badges = [], stats = {} } = {}) {
  return vi.fn(async url => {
    const target = String(url)
    if (target.includes('/api/stats/')) return jsonResponse(stats)
    if (target.includes('/api/badges/')) return jsonResponse(badges)
    throw new Error('Unexpected HiveBuzz request: ' + target)
  })
}

beforeEach(() => {
  clearBadgeCache()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('credential allowlist', () => {
  it('only recognises curated issuer badges', () => {
    expect(isCredentialBadge('peakd', 'badge-069069')).toBe(true)
    expect(credentialFor('peakd', 'badge-069069').issuer).toBe('NFT Showroom')
    expect(isCredentialBadge('peakd', 'badge-100100')).toBe(false)
    expect(isCredentialBadge('peakd', 'Verified')).toBe(false)
  })
})

describe('PeakD membership', () => {
  it('confirms selected badge accounts directly with the follow relationship', async () => {
    bridgeRequest.mockImplementation(async (_method, [badge]) => ({ follows: badge === 'badge-069069' }))
    fetchAccounts.mockResolvedValue([
      peakdAccount('badge-069069', { name: 'NFT Showroom Verified Artist', about: '<p>Verified artist</p>', profile_image: 'https://files.peakd.com/file/a.png' })
    ])
    const theme = {
      profile: {
        badges: {
          showLevel: false,
          selected: [
            { source: 'peakd', id: 'badge-069069' },
            { source: 'peakd', id: 'badge-100100' }
          ]
        }
      }
    }
    const badges = await resolveProfileBadges(theme, 'alice')
    expect(badges).toHaveLength(1)
    expect(badges[0].id).toBe('badge-069069')
    expect(badges[0].verified).toBe(true)
    expect(badges[0].issuer).toBe('NFT Showroom')
    expect(bridgeRequest).toHaveBeenCalledWith('get_relationship_between_accounts', ['badge-069069', 'alice'])
    expect(bridgeRequest).toHaveBeenCalledWith('get_relationship_between_accounts', ['badge-100100', 'alice'])
    expect(fetchAccounts).toHaveBeenCalledWith(['badge-069069'], { force: false })
  })

  it('caches a membership answer for an hour', async () => {
    bridgeRequest.mockResolvedValue({ follows: true })
    expect(await checkPeakdMembership('badge-069069', 'alice')).toBe(true)
    expect(await checkPeakdMembership('badge-069069', 'alice')).toBe(true)
    expect(bridgeRequest).toHaveBeenCalledTimes(1)
  })

  it('paginates followers for the Studio picker', async () => {
    const page = Array.from({ length: PEAKD_FOLLOWER_PAGE_SIZE }, (_, index) => ({ follower: 'user-' + index }))
    page[PEAKD_FOLLOWER_PAGE_SIZE - 1] = { follower: 'badge-424242' }
    apiGetFollowers
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce([{ follower: 'badge-069069' }, { follower: 'alice' }])

    const names = await fetchPeakdBadgeAccountNames('alice')
    expect(names).toEqual(['badge-424242', 'badge-069069'])
    expect(apiGetFollowers).toHaveBeenNthCalledWith(1, 'alice', '', PEAKD_FOLLOWER_PAGE_SIZE)
    expect(apiGetFollowers).toHaveBeenNthCalledWith(2, 'alice', 'badge-424242', PEAKD_FOLLOWER_PAGE_SIZE)
  })

  it('omits images on unknown hosts and ignores invalid accounts', async () => {
    apiGetFollowers.mockResolvedValue([{ follower: 'badge-424242' }])
    fetchAccounts.mockResolvedValue([
      peakdAccount('badge-424242', { name: 'Hive Devs', profile_image: 'https://evil.example/a.png' })
    ])
    expect(await fetchPeakdBadges('alice')).toEqual([])
    expect(await fetchPeakdBadges('Not A Name')).toEqual([])
    expect(apiGetFollowers).toHaveBeenCalledTimes(1)
  })
})

describe('HiveBuzz badges', () => {
  it('keeps only collected badges and sanitises descriptions', async () => {
    vi.stubGlobal('fetch', hivebuzzFetch({
      badges: [
        { id: 'first-post', name: 'first-post', title: 'First post', state: 'on', description: '<b>Posted</b> once', url: 'https://hivebuzz.me/badges/first-post.png' },
        { id: 'off-badge', name: 'off-badge', title: 'Off', state: 'off', url: 'https://hivebuzz.me/badges/off.png' },
        { id: 'exp-badge', name: 'exp-badge', title: 'Expired', state: 'exp', url: 'https://hivebuzz.me/badges/exp.png' }
      ]
    }))
    const badges = await fetchHiveBuzzBadges('alice')
    expect(badges).toHaveLength(1)
    expect(badges[0].description).toBe('Posted once')
    expect(badges[0].verified).toBe(false)
    expect(badges[0].url).toBe('https://hivebuzz.me/@alice')
    expect(hivebuzzLevelBadge('alice', 2).image).toBe('https://hivebuzz.me/api/level/alice')
  })

  it('attaches stats counts while leaving one-off badges without a value', async () => {
    vi.stubGlobal('fetch', hivebuzzFetch({
      badges: [
        { id: 1103, name: 'upvotes', title: 'Upvotes', type: 'activity', state: 'on', level: 0, url: 'https://hivebuzz.me/@alice/upvotes.png' },
        { id: 1104, name: 'payout', title: 'Rewards', type: 'activity', state: 'on', level: 0, url: 'https://hivebuzz.me/@alice/payout.png' },
        { id: 266, name: 'pud', title: '2026-01', description_title: 'Power Up Day 2026-01', type: 'challenge', state: 'on', level: 5, url: 'https://hivebuzz.me/badges/pud.s5.png' },
        { id: 1001, name: 'first-post', title: 'First Post', type: 'activity', state: 'on', level: 0, url: 'https://hivebuzz.me/badges/first-post.png' }
      ],
      stats: { level: 4, upvotes: 90631, payout: 13148 }
    }))
    const badges = await fetchHiveBuzzBadges('alice')
    const byId = Object.fromEntries(badges.map(badge => [badge.id, badge]))
    expect(byId['1103']).toMatchObject({ value: 90631, metric: 'upvotes', unit: '' })
    expect(byId['1104']).toMatchObject({ value: 13148, metric: 'payout', unit: 'HP' })
    expect(byId['266']).toMatchObject({ title: 'Power Up Day 2026-01', value: 5, metric: 'tier', unit: 'tier' })
    expect(byId['1001']).toMatchObject({ value: null, metric: '', unit: '' })
    expect(formatBadgeValue(byId['1001'])).toBe('')
    expect(describeBadgeValue(byId['1001'])).toBe('')
  })

  it('does not invent a zero for a personal badge without a count', async () => {
    vi.stubGlobal('fetch', hivebuzzFetch({
      badges: [
        {
          id: 109,
          name: 'birthday-10',
          title: '10 years on the Hive blockchain',
          type: 'perso',
          state: 'on',
          level: 0,
          url: 'https://hivebuzz.me/badges/birthday-10.png'
        }
      ],
      stats: { level: 1, posts: 311 }
    }))
    const badges = await fetchHiveBuzzBadges('alice')
    expect(badges).toHaveLength(1)
    expect(badges[0]).toMatchObject({ value: null, metric: '', unit: '' })
    expect(formatBadgeValue(badges[0])).toBe('')
  })

  it('parses and caches the HiveBuzz stats used for counts and the level', async () => {
    const fetchMock = hivebuzzFetch({
      badges: [],
      stats: { level: '4', upvotes: '90631', payout: 13148, name: 'alice', shares: '123' }
    })
    vi.stubGlobal('fetch', fetchMock)

    const stats = await fetchHiveBuzzStats('alice')
    expect(stats).toEqual({ level: 4, counts: { upvotes: 90631, payout: 13148 } })
    expect(await fetchHiveBuzzStats('alice')).toBe(stats)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('ignores stats returned for a different account', async () => {
    vi.stubGlobal('fetch', hivebuzzFetch({
      stats: { name: 'mallory', level: 9, upvotes: 1 }
    }))
    expect(await fetchHiveBuzzStats('alice')).toEqual({ level: 0, counts: {} })
  })

  it('formats compact values and full dialog copy', () => {
    expect(formatBadgeValue({ value: 90631, metric: 'upvotes' }, { compact: true })).toBe('90.6K')
    expect(formatBadgeValue({ value: 13148, metric: 'payout', unit: 'HP' })).toBe('13,148 HP')
    expect(formatBadgeValue({ value: 5, metric: 'tier', unit: 'tier' })).toBe('Lv 5')
    expect(describeBadgeValue({ value: 90631, metric: 'upvotes' })).toBe('90,631 upvotes made on HiveBuzz')
    expect(describeBadgeValue({ value: 13148, metric: 'payout' })).toBe('13,148 HP earned on HiveBuzz')
  })

  it('shows earned and unearned badges in the Studio suggestions', async () => {
    apiGetFollowers.mockResolvedValue([])
    vi.stubGlobal('fetch', hivebuzzFetch({
      badges: [
        { id: 'first-post', name: 'first-post', title: 'First post', state: 'on', url: 'https://hivebuzz.me/a.png' },
        { id: 'future', name: 'future', title: 'Future', state: 'off', url: 'https://hivebuzz.me/b.png' }
      ],
      stats: { level: 2 }
    }))
    const suggestions = await fetchBadgeSuggestions('alice')
    expect(suggestions.hivebuzz).toHaveLength(2)
    expect(suggestions.hivebuzz.filter(badge => badge.earned)).toHaveLength(1)
    expect(suggestions.level).toMatchObject({ title: 'Level 2', value: 2, metric: 'level' })
  })

  it('streams picker groups as each source resolves', async () => {
    apiGetFollowers.mockResolvedValue([{ follower: 'badge-424242' }])
    fetchAccounts.mockResolvedValue([
      peakdAccount('badge-424242', { name: 'Hive Devs', profile_image: 'https://files.peakd.com/a.png' })
    ])
    vi.stubGlobal('fetch', hivebuzzFetch({
      badges: [
        { id: 'first-post', name: 'first-post', title: 'First post', state: 'on', url: 'https://hivebuzz.me/a.png' }
      ]
    }))
    const updates = []
    const suggestions = await fetchBadgeSuggestions('alice', { onUpdate: patch => updates.push(patch) })
    expect(updates.some(patch => patch.peakd?.length === 1)).toBe(true)
    expect(updates.some(patch => patch.hivebuzz?.length === 1)).toBe(true)
    expect(suggestions.level).toBeNull()
  })
})

describe('profile badge resolution', () => {
  it('resolves selected badges plus the optional level and omits misses', async () => {
    bridgeRequest.mockImplementation(async (_method, [badge]) => ({ follows: badge === 'badge-069069' }))
    vi.stubGlobal('fetch', hivebuzzFetch({
      badges: [
        { id: 'first-post', name: 'first-post', title: 'First post', state: 'on', url: 'https://hivebuzz.me/a.png' }
      ],
      stats: { level: 2 }
    }))
    apiGetFollowers.mockResolvedValue([])
    fetchAccounts.mockResolvedValue([
      peakdAccount('badge-069069', { name: 'NFT Showroom Verified Artist', profile_image: 'https://files.peakd.com/a.png' })
    ])
    const theme = {
      profile: {
        badges: {
          showLevel: true,
          selected: [
            { source: 'peakd', id: 'badge-069069' },
            { source: 'hivebuzz', id: 'first-post' },
            { source: 'hivebuzz', id: 'missing' }
          ]
        }
      }
    }
    const badges = await resolveProfileBadges(theme, 'alice')
    expect(badges.map(badge => badge.source + ':' + badge.id)).toEqual([
      'hivebuzz:level',
      'peakd:badge-069069',
      'hivebuzz:first-post'
    ])
  })

  it('uses the stats level without loading the whole badge catalog', async () => {
    const fetchMock = hivebuzzFetch({ stats: { level: 4 } })
    vi.stubGlobal('fetch', fetchMock)
    const theme = { profile: { badges: { showLevel: true, selected: [] } } }

    const badges = await resolveProfileBadges(theme, 'alice')
    expect(badges).toHaveLength(1)
    expect(badges[0]).toMatchObject({ id: 'level', title: 'Level 4', value: 4, metric: 'level' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/stats/alice')
  })

  it('hides the level badge when HiveBuzz stats are unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Nope', { status: 503 })))
    const theme = { profile: { badges: { showLevel: true, selected: [] } } }
    expect(await resolveProfileBadges(theme, 'alice')).toEqual([])
  })

  it('adds a count to a selected HiveBuzz badge', async () => {
    vi.stubGlobal('fetch', hivebuzzFetch({
      badges: [
        { id: 1103, name: 'upvotes', title: 'Upvotes', type: 'activity', state: 'on', level: 0, url: 'https://hivebuzz.me/@alice/upvotes.png' }
      ],
      stats: { level: 4, upvotes: 90631 }
    }))
    const theme = {
      profile: {
        badges: {
          showLevel: false,
          selected: [{ source: 'hivebuzz', id: '1103' }]
        }
      }
    }
    const badges = await resolveProfileBadges(theme, 'alice')
    expect(badges).toHaveLength(1)
    expect(badges[0]).toMatchObject({ id: '1103', title: 'Upvotes', value: 90631, metric: 'upvotes' })
  })

  it('normalises untrusted fields', () => {
    const badge = normalizeBadge({
      source: 'peakd',
      id: 'badge-069069',
      title: '<b>Title</b>',
      issuer: '<i>Issuer</i>',
      description: '<script>alert(1)</script>Hello',
      image: 'https://files.peakd.com/a.png',
      url: 'https://peakd.com/b/badge-069069',
      kind: 'credential',
      verified: true,
      value: 5,
      metric: 'tier',
      unit: 'tier'
    })
    expect(badge.title).toBe('Title')
    expect(badge.issuer).toBe('Issuer')
    expect(badge.description).toBe('Hello')
    expect(badge).toMatchObject({ value: 5, metric: 'tier', unit: 'tier' })
    expect(isSafeBadgeImage(badge.image)).toBe(true)
    expect(isSafeBadgeImage('https://evil.example/a.png')).toBe(false)

    const blank = normalizeBadge({
      source: 'hivebuzz',
      id: '109',
      title: '10 years on the Hive blockchain',
      value: null,
      metric: '',
      unit: ''
    })
    expect(blank.value).toBeNull()
    expect(formatBadgeValue(blank)).toBe('')
  })
})
