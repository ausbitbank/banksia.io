import { describe, expect, it, vi } from 'vitest'
import {
  normalizeShortFormat,
  searchShortFormPosts
} from '../../src/services/search/shortFormSearch'

function threadPost (permlink, extra = {}) {
  return {
    author: 'alice',
    permlink,
    title: 'Needle thread ' + permlink,
    body: 'A short-form post with the needle word.',
    created: '2026-01-02T00:00:00',
    updated: '2026-01-02T00:00:00',
    category: 'hive-167922',
    json_metadata: { app: 'leothreads/0.3', tags: ['inleo'] },
    active_votes: [],
    stats: { total_votes: 0, is_pinned: false, hidden: false, gray: false },
    ...extra
  }
}

describe('short-form search formats', () => {
  it('normalizes format ids and falls back to all', () => {
    expect(normalizeShortFormat('threads')).toBe('threads')
    expect(normalizeShortFormat(' THREADS ')).toBe('threads')
    expect(normalizeShortFormat('all')).toBe('all')
    expect(normalizeShortFormat('')).toBe('all')
    expect(normalizeShortFormat('unknown')).toBe('all')
    expect(normalizeShortFormat(null)).toBe('all')
  })

  it('searches only the requested format lazily and enriches results', async () => {
    const request = vi.fn(async (method, params) => {
      if (params.tag !== 'inleo') throw new Error('unexpected tag ' + params.tag)
      return [
        threadPost('needle-one'),
        threadPost('nomatch', { title: 'Something else', body: 'Other words' })
      ]
    })
    const result = await searchShortFormPosts('needle', { format: 'threads', request, limit: 5 })

    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('bridge.get_ranked_posts', expect.objectContaining({ tag: 'inleo' }))
    expect(result.format).toBe('threads')
    expect(result.formats).toEqual(['threads'])
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({
      author: 'alice',
      permlink: 'needle-one',
      shortFormat: 'threads',
      shortFormatLabel: 'Threads'
    })
    expect(result.items[0].shortUrl).toContain('/@alice/needle-one')
    expect(result.done).toBe(true)
    expect(result.errors).toEqual([])
  })

  it('applies search filters alongside the query', async () => {
    const request = vi.fn(async () => [
      threadPost('hive-match'),
      threadPost('other-match', { category: 'hive-other', json_metadata: { app: 'leothreads/0.3', tags: ['other'] } })
    ])
    const matched = await searchShortFormPosts('needle', {
      format: 'threads',
      request,
      filters: { tags: ['inleo'], after: '2026-01-01', before: '2026-02-01' }
    })
    expect(matched.items.map(item => item.permlink)).toEqual(['hive-match'])

    const empty = await searchShortFormPosts('missing-query-term', { format: 'threads', request })
    expect(empty.items).toEqual([])
    expect(empty.errors).toEqual([])
  })

  it('continues from returned cursors on the next page', async () => {
    const all = Array.from({ length: 20 }, (_, index) => threadPost('p' + (index + 1), {
      created: '2026-01-' + String(index + 1).padStart(2, '0') + 'T00:00:00'
    }))
    const later = Array.from({ length: 4 }, (_, index) => threadPost('p' + (index + 21), {
      created: '2026-01-' + String(index + 21).padStart(2, '0') + 'T00:00:00'
    }))
    const calls = []
    const request = vi.fn(async (method, params) => {
      calls.push(params)
      if (!params.start_permlink) return all
      // The cursor re-reads the boundary post and skips it, then serves the tail.
      return [all[19], ...later]
    })

    const first = await searchShortFormPosts('needle', { format: 'threads', request, limit: 5 })
    expect(first.items.map(item => item.permlink)).toEqual(['p5', 'p4', 'p3', 'p2', 'p1'])
    expect(first.done).toBe(false)
    expect(first.cursors.threads).toBeTruthy()

    const second = await searchShortFormPosts('needle', {
      format: 'threads',
      request,
      limit: 5,
      cursors: first.cursors
    })
    expect(calls).toHaveLength(2)
    expect(calls[1]).toMatchObject({ start_author: 'alice', start_permlink: 'p20' })
    expect(second.items.map(item => item.permlink)).toEqual(['p24', 'p23', 'p22', 'p21'])
    expect(second.done).toBe(true)
  })

  it('reports per-format errors without throwing', async () => {
    const request = vi.fn(async () => { throw new Error('node unavailable') })
    const result = await searchShortFormPosts('needle', { format: 'threads', request })
    expect(result.items).toEqual([])
    expect(result.done).toBe(false)
    expect(result.errors).toEqual([{ format: 'threads', message: 'node unavailable' }])
  })
})
