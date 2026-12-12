import { describe, expect, it, vi } from 'vitest'
import { fetchShortFormPoolPage } from '../../src/services/shortForm/shortFormFeed'

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'post-1',
    parent_author: '',
    parent_permlink: '',
    category: 'hive-167922',
    created: '2026-01-01T00:00:00Z',
    json_metadata: { app: 'leothreads/0.3' },
    body: 'A short post',
    stats: { gray: false, hide: false },
    ...overrides
  }
}

function rankedRequest (byTag) {
  return vi.fn(async (method, params) => {
    if (method !== 'bridge.get_ranked_posts') return []
    return byTag[params.tag] || []
  })
}

describe('short-form pool page', () => {
  it('merges formats, tags each post and de-duplicates by author/permlink', async () => {
    const shared = post({ author: 'alice', permlink: 'shared', created: '2026-01-01T02:00:00Z' })
    const request = rankedRequest({
      inleo: [shared, post({ author: 'alice', permlink: 'thread', created: '2026-01-01T01:00:00Z' })],
      'hive-193084': [shared, post({
        author: 'bob',
        permlink: 'buzz',
        created: '2026-01-01T03:00:00Z',
        json_metadata: { app: 'dbuzz', shortForm: true }
      })]
    })

    const page = await fetchShortFormPoolPage({
      formats: ['threads', 'dbuzz'],
      limit: 20,
      request
    })

    expect(page.errors).toEqual([])
    expect(page.items.map(item => item._key || item.author + '/' + item.permlink))
      .toEqual(['bob/buzz', 'alice/shared', 'alice/thread'])
    expect(page.items[0]._format).toBe('dbuzz')
    expect(page.items[1]._format).toBe('threads')
    expect(page.done).toBe(true)
    expect(page.cursors).toEqual({ threads: null, dbuzz: null })
  })

  it('keeps partial results when one format fails', async () => {
    const request = vi.fn(async (method, params) => {
      if (method !== 'bridge.get_ranked_posts') return []
      if (params.tag === 'inleo') throw new Error('node timeout')
      return [post({
        author: 'bob',
        permlink: 'buzz',
        json_metadata: { app: 'dbuzz', shortForm: true }
      })]
    })

    const page = await fetchShortFormPoolPage({
      formats: ['threads', 'dbuzz'],
      limit: 20,
      request
    })

    expect(page.items.map(item => item.author)).toEqual(['bob'])
    expect(page.errors).toEqual([{ format: 'threads', message: 'node timeout' }])
    expect(page.done).toBe(false)
  })

  it('returns an empty page for an empty format list', async () => {
    const request = vi.fn()
    const page = await fetchShortFormPoolPage({ formats: [], limit: 20, request })
    expect(page.items).toEqual([])
    expect(page.done).toBe(true)
    expect(request).not.toHaveBeenCalled()
  })
})
