import { describe, expect, it } from 'vitest'
import {
  SAVED_SEARCH_LIMIT,
  addSavedSearch,
  countNewSince,
  defaultSavedSearches,
  importSavedSearches,
  markSavedSearchSeen,
  newestResultTimestamp,
  normalizeSearchPath,
  normalizeSeenAt,
  readSavedSearches,
  removeSavedSearch,
  savedSearchRecord,
  savedSearchSeenAt,
  serializeSavedSearches,
  writeSavedSearches
} from '../../src/services/savedSearches'

function memoryStorage () {
  const map = new Map()
  return {
    map,
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, value) },
    removeItem (key) { map.delete(key) }
  }
}

describe('saved search records', () => {
  it('only accepts internal /search URLs', () => {
    expect(normalizeSearchPath('/search?q=hive')).toBe('/search?q=hive')
    expect(normalizeSearchPath('https://hive.ausbit.dev/search?q=hive')).toBe('/search?q=hive')
    expect(normalizeSearchPath('https://evil.example/search?q=hive')).toBe('')
    expect(normalizeSearchPath('/@ausbitbank')).toBe('')
    expect(normalizeSearchPath('javascript:alert(1)')).toBe('')
  })

  it('drops records without a label or a valid URL', () => {
    expect(savedSearchRecord({ label: '', url: '/search?q=a' })).toBeNull()
    expect(savedSearchRecord({ label: 'A', url: '/nope' })).toBeNull()
    expect(savedSearchRecord({ label: 'A', url: '/search?q=a', savedAt: 5000 })).toMatchObject({ label: 'A', url: '/search?q=a', savedAt: 5000 })
  })

  it('de-duplicates by URL, keeps newest first and caps the list', () => {
    const older = savedSearchRecord({ label: 'Old', url: '/search?q=a', savedAt: 1000 })
    const newer = savedSearchRecord({ label: 'New', url: '/search?q=a', savedAt: 2000 })
    const list = defaultSavedSearches([older, newer])
    expect(list).toHaveLength(1)
    expect(list[0].label).toBe('New')

    const many = Array.from({ length: SAVED_SEARCH_LIMIT + 5 }, (_, index) =>
      ({ label: 'S' + index, url: '/search?q=' + index, savedAt: index }))
    expect(defaultSavedSearches(many)).toHaveLength(SAVED_SEARCH_LIMIT)
  })

  it('adds and removes searches', () => {
    const base = savedSearchRecord({ label: 'Hive', url: '/search?q=hive', savedAt: 1000 })
    const next = addSavedSearch([base], { label: 'Art', url: '/search?q=art', savedAt: 2000 }, 3000)
    expect(next.map(item => item.label)).toEqual(['Art', 'Hive'])
    expect(removeSavedSearch(next, '/search?q=art').map(item => item.label)).toEqual(['Hive'])
  })
})

describe('saved search seen tracking', () => {
  const base = 1_700_000_000_000
  const at = offset => new Date(base + offset).toISOString()
  const record = () => savedSearchRecord({ label: 'Art', url: '/search?q=art', savedAt: base }, base)

  it('keeps old records without lastSeenAt and falls back to savedAt', () => {
    const old = { label: 'Old', url: '/search?q=old', description: '', savedAt: base }
    const normalized = savedSearchRecord(old, base + 1000)
    expect(normalized.lastSeenAt).toBeUndefined()
    expect(normalized.savedAt).toBe(base)
    expect(savedSearchSeenAt(normalized)).toBe(base)
    expect(savedSearchSeenAt({ savedAt: base })).toBe(base)
    expect(savedSearchSeenAt(null)).toBe(0)
  })

  it('validates and bounds seen timestamps', () => {
    expect(normalizeSeenAt('123.9', 500)).toBe(123)
    expect(normalizeSeenAt(base + 5000, base + 1000)).toBe(base + 1000)
    expect(normalizeSeenAt(base, base + 1000)).toBe(base)
    expect(normalizeSeenAt('nope', base)).toBe(0)
    expect(normalizeSeenAt(-5, base)).toBe(0)
    expect(savedSearchRecord({ label: 'Recent', url: '/search?q=a', savedAt: base, lastSeenAt: base + 500 }, base + 1000))
      .toMatchObject({ lastSeenAt: base + 500 })
  })

  it('counts results newer than the baseline and reports the newest timestamp', () => {
    const items = [
      { created: at(-5000) },
      { created: at(500) },
      { updated: at(600) },
      { created: 'not-a-date' },
      null
    ]
    expect(newestResultTimestamp(items)).toBe(base + 600)
    expect(newestResultTimestamp([])).toBe(0)
    expect(countNewSince(record(), items)).toBe(2)
    expect(countNewSince({ ...record(), lastSeenAt: base + 600 }, items)).toBe(0)
  })

  it('marks only the matching search as seen and never moves it backwards', () => {
    const list = [
      savedSearchRecord({ label: 'Art', url: '/search?q=art', savedAt: base }, base),
      savedSearchRecord({ label: 'Hive', url: '/search?q=hive', savedAt: base }, base)
    ]
    const seen = markSavedSearchSeen(list, '/search?q=art', base + 1000)
    expect(seen[0].lastSeenAt).toBe(base + 1000)
    expect(seen[1].lastSeenAt).toBeUndefined()
    expect(list[0].lastSeenAt).toBeUndefined()

    const older = markSavedSearchSeen(seen, '/search?q=art', base + 500)
    expect(older[0].lastSeenAt).toBe(base + 1000)
    expect(markSavedSearchSeen(list, '/search?q=missing', base + 100)).toEqual(defaultSavedSearches(list, base + 100))
  })

  it('does not count results after a visit sees them, but counts later ones', () => {
    const search = markSavedSearchSeen([record()], '/search?q=art', base + 1000)[0]
    expect(search.lastSeenAt).toBe(base + 1000)
    const items = [{ created: at(900) }, { created: at(2000) }]
    expect(countNewSince(search, items)).toBe(1)
    expect(countNewSince({ ...search, lastSeenAt: base + 2000 }, items)).toBe(0)
  })

  it('reads pre-lastSeenAt storage and preserves lastSeenAt across export/import', () => {
    const storage = memoryStorage()
    storage.setItem('savedSearches', JSON.stringify({
      version: 1,
      searches: [{ label: 'Legacy', url: '/search?q=legacy', description: '', savedAt: base }]
    }))
    const legacy = readSavedSearches(storage, base + 1000)
    expect(legacy).toHaveLength(1)
    expect(legacy[0].lastSeenAt).toBeUndefined()
    expect(savedSearchSeenAt(legacy[0])).toBe(base)

    const seen = markSavedSearchSeen(legacy, '/search?q=legacy', base + 2000)
    const roundTrip = importSavedSearches(serializeSavedSearches(seen))
    expect(roundTrip.error).toBe('')
    expect(roundTrip.searches[0].lastSeenAt).toBe(base + 2000)
    expect(savedSearchSeenAt(roundTrip.searches[0])).toBe(base + 2000)
  })
})

describe('saved search storage', () => {
  it('round-trips through storage', () => {
    const storage = memoryStorage()
    const list = [savedSearchRecord({ label: 'Hive', url: '/search?q=hive', savedAt: 1000 })]
    expect(writeSavedSearches(storage, list)).toBe(true)
    expect(readSavedSearches(storage).map(item => item.label)).toEqual(['Hive'])
  })

  it('tolerates missing or corrupt storage', () => {
    expect(readSavedSearches(memoryStorage())).toEqual([])
    const storage = memoryStorage()
    storage.setItem('savedSearches', '{oops')
    expect(readSavedSearches(storage)).toEqual([])
    expect(writeSavedSearches(null, [])).toBe(false)
  })
})

describe('saved search export and import', () => {
  it('exports a versioned envelope', () => {
    const text = serializeSavedSearches([savedSearchRecord({ label: 'Hive', url: '/search?q=hive' })])
    const parsed = JSON.parse(text)
    expect(parsed.type).toBe('hive-saved-searches')
    expect(parsed.searches).toHaveLength(1)
  })

  it('imports envelopes, arrays and single records', () => {
    expect(importSavedSearches('').error).toMatch(/empty/)
    expect(importSavedSearches('nope').error).toMatch(/valid JSON/)
    expect(importSavedSearches(JSON.stringify([{ label: 'A', url: '/search?q=a' }])).searches).toHaveLength(1)
    expect(importSavedSearches(JSON.stringify({ label: 'B', url: '/search?q=b' })).searches).toHaveLength(1)
    expect(importSavedSearches(JSON.stringify({ searches: [{ label: '', url: '/search' }] })).error).toMatch(/No valid/)
  })
})
