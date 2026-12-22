import { describe, expect, it } from 'vitest'
import {
  SEARCH_OPERATOR_KEYS,
  applySearchOperators,
  dateBoundToTimestamp,
  formatSearchOperator,
  normalizeSearchDate,
  parseSearchOperators,
  removeSearchOperator,
  searchDateMs,
  searchOperatorEntries,
  serializeSearchOperators
} from '../../src/services/search/searchOperators'
import { normalizeSearchState, parseSearchState, searchToQuery } from '../../src/services/unifiedSearch'

describe('search operator parser', () => {
  it('extracts author, tag, community and date bounds from free text', () => {
    const parsed = parseSearchOperators('hive art author:@Alice tag:#Photography,street community:hive-123 after:2026-01-02 before:2026-02-03')
    expect(parsed.text).toBe('hive art')
    expect(parsed.operators).toEqual([
      { key: 'author', value: 'alice' },
      { key: 'tag', value: 'photography' },
      { key: 'tag', value: 'street' },
      { key: 'community', value: 'hive-123' },
      { key: 'after', value: '2026-01-02T00:00:00Z' },
      { key: 'before', value: '2026-02-03T00:00:00Z' }
    ])
    expect(parsed.state).toEqual({
      authors: ['alice'],
      tags: ['photography', 'street'],
      communities: ['hive-123'],
      after: '2026-01-02T00:00:00Z',
      before: '2026-02-03T00:00:00Z'
    })
    expect(parsed.invalid).toEqual([])
  })

  it('supports quoted values and comma-separated lists', () => {
    const parsed = parseSearchOperators('tag:"hive-ausbit" author:"alice" after:"2026-03-04T05:06:07Z" notes')
    expect(parsed.text).toBe('notes')
    expect(parsed.operators).toEqual([
      { key: 'tag', value: 'hive-ausbit' },
      { key: 'author', value: 'alice' },
      { key: 'after', value: '2026-03-04T05:06:07Z' }
    ])
    expect(parsed.invalid).toEqual([])
  })

  it('keeps invalid operators in the free-text query instead of dropping them', () => {
    const parsed = parseSearchOperators('tag: author:bad! after:not-a-date art')
    expect(parsed.text).toBe('tag: author:bad! after:not-a-date art')
    expect(parsed.operators).toEqual([])
    expect(parsed.invalid).toEqual(['author:bad!', 'after:not-a-date'])
  })

  it('deduplicates repeated operators and ignores non-operator colons', () => {
    const parsed = parseSearchOperators('tag:art TAG:Art time:12:30 river:bank')
    expect(parsed.operators).toEqual([{ key: 'tag', value: 'art' }])
    expect(parsed.text).toBe('time:12:30 river:bank')
    expect(parsed.invalid).toEqual([])
  })
})

describe('search operator serialization', () => {
  it('round-trips state through chips and search-box syntax', () => {
    const state = {
      authors: ['Alice'],
      tags: ['art', '#hive-123'],
      communities: 'hive-ausbit',
      after: '2026-01-02',
      before: '2026-02-03T04:05:06Z'
    }
    expect(searchOperatorEntries(state)).toEqual([
      { key: 'author', value: 'alice' },
      { key: 'tag', value: 'art' },
      { key: 'tag', value: 'hive-123' },
      { key: 'community', value: 'hive-ausbit' },
      { key: 'after', value: '2026-01-02T00:00:00Z' },
      { key: 'before', value: '2026-02-03T04:05:06Z' }
    ])

    const serialized = serializeSearchOperators(state)
    expect(serialized).toBe('author:alice tag:art tag:hive-123 community:hive-ausbit after:2026-01-02T00:00:00Z before:2026-02-03T04:05:06Z')
    const reparsed = parseSearchOperators(serialized + ' extra text')
    expect(reparsed.text).toBe('extra text')
    expect(reparsed.state).toEqual(applySearchOperators({}, state))
  })

  it('quotes unsafe values and rejects quoted values that cannot be a tag', () => {
    expect(formatSearchOperator('tag', 'hello world')).toBe('tag:"hello world"')
    expect(formatSearchOperator('tag', 'say "hi"')).toBe('tag:"say \\"hi\\""')
    const parsed = parseSearchOperators('tag:"hello world" plain')
    expect(parsed.text).toBe('tag:"hello world" plain')
    expect(parsed.operators).toEqual([])
    expect(parsed.invalid).toEqual(['tag:"hello world"'])
  })

  it('merges parsed operators into state without dropping existing fields', () => {
    const base = {
      query: 'ignored by state',
      type: 'posts',
      authors: ['bob'],
      tags: ['hive'],
      communities: [],
      after: '',
      before: '',
      sort: 'new'
    }
    const merged = applySearchOperators(base, parseSearchOperators('author:alice tag:hive,art community:leofinance after:2026-05-01'))
    expect(merged).toMatchObject({
      query: 'ignored by state',
      type: 'posts',
      authors: ['bob', 'alice'],
      tags: ['hive', 'art'],
      communities: ['leofinance'],
      after: '2026-05-01T00:00:00Z',
      before: '',
      sort: 'new'
    })
  })

  it('maps parsed operators onto the existing search state URL parameters', () => {
    const parsed = parseSearchOperators('author:alice tag:art community:hive-ausbit after:2026-01-02 before:2026-02-03')
    const state = normalizeSearchState(applySearchOperators({ type: 'posts' }, parsed))
    const params = new URLSearchParams(searchToQuery(state))
    expect(params.getAll('author')).toEqual(['alice'])
    expect(params.getAll('tag')).toEqual(['art'])
    expect(params.getAll('community')).toEqual(['hive-ausbit'])
    expect(params.get('after')).toBe('2026-01-02T00:00:00Z')
    expect(params.get('before')).toBe('2026-02-03T00:00:00Z')
    expect(params.get('type')).toBe('posts')
    expect(parseSearchState(searchToQuery(state))).toMatchObject({
      authors: ['alice'],
      tags: ['art'],
      communities: ['hive-ausbit'],
      after: '2026-01-02T00:00:00Z',
      before: '2026-02-03T00:00:00Z'
    })
  })

  it('removes one operator while keeping the other syntax tokens', () => {
    const input = 'author:alice tag:art tag:hive community:leofinance free text'
    expect(removeSearchOperator(input, 'tag', 'art')).toBe('author:alice tag:hive community:leofinance free text')
    expect(removeSearchOperator(input, 'author', 'alice')).toBe('tag:art tag:hive community:leofinance free text')
  })
})

describe('search operator dates and constants', () => {
  it('normalizes valid dates and rejects impossible ones', () => {
    expect(normalizeSearchDate('2026-01-02')).toBe('2026-01-02T00:00:00Z')
    expect(normalizeSearchDate('2026-01-02 03:04')).toBe('2026-01-02T03:04:00Z')
    expect(normalizeSearchDate('2026-01-02T03:04:05Z')).toBe('2026-01-02T03:04:05Z')
    expect(normalizeSearchDate('2026-02-30')).toBe('')
    expect(normalizeSearchDate('2026-13-01')).toBe('')
    expect(normalizeSearchDate('yesterday')).toBe('')
    expect(normalizeSearchDate('')).toBe('')
  })

  it('converts bounds to timestamps and HiveSense block timestamps', () => {
    expect(searchDateMs('2026-01-02')).toBe(Date.UTC(2026, 0, 2))
    expect(searchDateMs('bad')).toBe(0)
    expect(dateBoundToTimestamp('2026-01-02T03:04:05Z')).toBe('2026-01-02 03:04:05')
    expect(dateBoundToTimestamp('bad')).toBe('')
  })

  it('exports the supported operator keys', () => {
    expect(SEARCH_OPERATOR_KEYS).toEqual(['author', 'tag', 'community', 'after', 'before'])
  })
})
