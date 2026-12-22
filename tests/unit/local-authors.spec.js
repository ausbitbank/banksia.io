import { describe, expect, it } from 'vitest'
import {
  MAX_LOCAL_AUTHORS,
  addLocalAuthor,
  emptyLocalAuthors,
  importLocalAuthors,
  localAuthorCount,
  localAuthorSources,
  mergeLocalAuthors,
  normalizeLocalAuthor,
  normalizeLocalAuthors,
  readLocalAuthors,
  removeLocalAuthor,
  serializeLocalAuthors,
  toggleLocalAuthor,
  writeLocalAuthors
} from '../../src/services/localAuthors'

function memoryStorage () {
  const map = new Map()
  return {
    map,
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, value) }
  }
}

function quasarStorage () {
  const map = new Map()
  return {
    map,
    get (key) { return map.has(key) ? map.get(key) : null },
    set (key, value) { map.set(key, value) }
  }
}

describe('local author values', () => {
  it('normalizes Hive accounts and rejects invalid names', () => {
    expect(normalizeLocalAuthor('@Alice')).toBe('alice')
    expect(normalizeLocalAuthor('  hive.blog ')).toBe('hive.blog')
    expect(normalizeLocalAuthor('ab')).toBe('')
    expect(normalizeLocalAuthor('not a name')).toBe('')
    expect(normalizeLocalAuthor('alice!')).toBe('')
    expect(normalizeLocalAuthor('')).toBe('')
  })

  it('normalizes bare, nested and array payloads with a cap', () => {
    expect(normalizeLocalAuthors(['@Alice', 'alice', 'bad name'])).toMatchObject({ authors: ['alice'] })
    expect(normalizeLocalAuthors({ authors: { authors: ['Bob', '@bob'] } })).toMatchObject({ authors: ['bob'] })
    const many = Array.from({ length: MAX_LOCAL_AUTHORS + 5 }, (_, index) => 'user' + String(index).padStart(3, '0'))
    const state = normalizeLocalAuthors({ authors: [...many, ...many] })
    expect(state.authors).toHaveLength(MAX_LOCAL_AUTHORS)
    expect(normalizeLocalAuthors(null)).toEqual(emptyLocalAuthors())
    expect(normalizeLocalAuthors('nope')).toEqual(emptyLocalAuthors())
  })

  it('counts and flattens authors into merge sources', () => {
    const state = normalizeLocalAuthors({ authors: ['alice', 'bob'] })
    expect(localAuthorCount(state)).toBe(2)
    expect(localAuthorSources(state)).toEqual([
      { type: 'author', value: 'alice' },
      { type: 'author', value: 'bob' }
    ])
  })
})

describe('local author mutations', () => {
  it('adds, removes, toggles and merges without duplicates', () => {
    let state = addLocalAuthor(emptyLocalAuthors(), '@Alice', 1000)
    expect(state).toMatchObject({ authors: ['alice'], updatedAt: 1000 })
    state = toggleLocalAuthor(state, 'bob', 2000)
    expect(state.authors).toEqual(['alice', 'bob'])
    expect(toggleLocalAuthor(state, 'ALICE', 3000).authors).toEqual(['bob'])
    expect(removeLocalAuthor(state, 'bob').authors).toEqual(['alice'])
    expect(addLocalAuthor(state, 'bad name', 4000)).toEqual(state)
    const merged = mergeLocalAuthors({ authors: ['alice'] }, { authors: ['@Alice', 'carol'] }, 5000)
    expect(merged).toEqual({ version: 1, authors: ['alice', 'carol'], updatedAt: 5000 })
  })

  it('caps additions at MAX_LOCAL_AUTHORS', () => {
    let state = emptyLocalAuthors()
    for (let index = 0; index < MAX_LOCAL_AUTHORS + 3; index++) {
      state = addLocalAuthor(state, 'user' + String(index).padStart(3, '0'), 1000 + index)
    }
    expect(state.authors).toHaveLength(MAX_LOCAL_AUTHORS)
    expect(localAuthorCount(state)).toBe(MAX_LOCAL_AUTHORS)
  })
})

describe('local author storage and portability', () => {
  it('round-trips through raw and Quasar storage', () => {
    const state = addLocalAuthor(emptyLocalAuthors(), 'alice', 1000)
    const raw = memoryStorage()
    expect(writeLocalAuthors(raw, state)).toBe(true)
    expect(readLocalAuthors(raw).authors).toEqual(['alice'])
    const quasar = quasarStorage()
    expect(writeLocalAuthors(quasar, state)).toBe(true)
    expect(readLocalAuthors(quasar).authors).toEqual(['alice'])
  })

  it('survives blocked, corrupt or missing storage', () => {
    const bad = { getItem: () => '{not json', setItem: () => { throw new Error('blocked') } }
    expect(readLocalAuthors(bad)).toEqual(emptyLocalAuthors())
    expect(writeLocalAuthors(bad, { authors: ['alice'] })).toBe(false)
    expect(readLocalAuthors(null)).toEqual(emptyLocalAuthors())
    expect(writeLocalAuthors(null, { authors: ['alice'] })).toBe(false)
  })

  it('exports and imports valid accounts with skipped counts', () => {
    const text = serializeLocalAuthors({ authors: ['alice', 'bob'] })
    expect(JSON.parse(text)).toMatchObject({
      type: 'hive-local-authors',
      version: 1,
      authors: { authors: ['alice', 'bob'] }
    })
    const imported = importLocalAuthors(text)
    expect(imported.error).toBe('')
    expect(imported.state.authors).toEqual(['alice', 'bob'])
    expect(imported.skipped).toBe(0)

    const mixed = importLocalAuthors(JSON.stringify({ authors: ['@Alice', 'alice', 'bad name'] }))
    expect(mixed.state.authors).toEqual(['alice'])
    expect(mixed.skipped).toBe(2)
    expect(importLocalAuthors('').error).toBeTruthy()
    expect(importLocalAuthors('{bad').error).toBeTruthy()
    expect(importLocalAuthors(JSON.stringify({ authors: ['bad name'] })).error).toBeTruthy()
  })
})
