import { describe, expect, it } from 'vitest'
import {
  MAX_LOCAL_COMMUNITIES,
  MAX_LOCAL_TAGS,
  addLocalCommunity,
  addLocalTag,
  emptyLocalSubscriptions,
  importLocalSubscriptions,
  localSubscriptionCount,
  localSubscriptionSources,
  mergeLocalSubscriptions,
  normalizeLocalCommunity,
  normalizeLocalSubscriptions,
  normalizeLocalTag,
  readLocalSubscriptions,
  removeLocalCommunity,
  removeLocalTag,
  serializeLocalSubscriptions,
  toggleLocalCommunity,
  toggleLocalTag,
  writeLocalSubscriptions
} from '../../src/services/localSubscriptions'

function memoryStorage () {
  const map = new Map()
  return {
    map,
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, value) },
    removeItem (key) { map.delete(key) }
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

describe('local subscription values', () => {
  it('normalizes tags and rejects values Hivemind will not index', () => {
    expect(normalizeLocalTag('#Hive')).toBe('hive')
    expect(normalizeLocalTag('  Art_2026 ')).toBe('art_2026')
    expect(normalizeLocalTag('hive.io')).toBe('')
    expect(normalizeLocalTag('')).toBe('')
    expect(normalizeLocalTag('x'.repeat(65))).toBe('')
  })

  it('normalizes community ids and rejects non-community accounts', () => {
    expect(normalizeLocalCommunity('HIVE-123456')).toBe('hive-123456')
    expect(normalizeLocalCommunity('hive-12345')).toBe('hive-12345')
    expect(normalizeLocalCommunity('alice')).toBe('')
    expect(normalizeLocalCommunity('hive-9999999')).toBe('')
  })
})

describe('normalizeLocalSubscriptions', () => {
  it('accepts the bare state and the export envelope', () => {
    expect(normalizeLocalSubscriptions({ tags: ['#Hive', 'hive'], communities: ['hive-1234556'] }))
      .toMatchObject({ tags: ['hive'], communities: ['hive-1234556'] })
    expect(normalizeLocalSubscriptions({
      subscriptions: { tags: ['art'], communities: ['hive-12345'] }
    })).toMatchObject({ tags: ['art'], communities: ['hive-12345'] })
  })

  it('dedupes, caps and survives junk input', () => {
    const many = Array.from({ length: MAX_LOCAL_TAGS + 5 }, (_, index) => 'tag-' + index)
    const state = normalizeLocalSubscriptions({
      tags: [...many, ...many],
      communities: Array.from({ length: MAX_LOCAL_COMMUNITIES + 5 }, (_, index) => 'hive-' + (123400 + index))
    })
    expect(state.tags).toHaveLength(MAX_LOCAL_TAGS)
    expect(state.communities).toHaveLength(MAX_LOCAL_COMMUNITIES)
    expect(normalizeLocalSubscriptions(null)).toEqual(emptyLocalSubscriptions())
    expect(normalizeLocalSubscriptions('nope')).toEqual(emptyLocalSubscriptions())
  })

  it('counts and flattens follows into merge sources', () => {
    const state = normalizeLocalSubscriptions({ tags: ['art'], communities: ['hive-1234556'] })
    expect(localSubscriptionCount(state)).toBe(2)
    expect(localSubscriptionSources(state)).toEqual([
      { type: 'tag', value: 'art' },
      { type: 'community', value: 'hive-1234556' }
    ])
  })
})

describe('local subscription mutations', () => {
  it('adds, removes and toggles tags', () => {
    let state = addLocalTag(emptyLocalSubscriptions(), '#Art', 1000)
    expect(state.tags).toEqual(['art'])
    expect(state.updatedAt).toBe(1000)
    state = toggleLocalTag(state, 'hive', 2000)
    expect(state.tags).toEqual(['art', 'hive'])
    state = toggleLocalTag(state, 'art', 3000)
    expect(state.tags).toEqual(['hive'])
    expect(removeLocalTag(state, 'hive').tags).toEqual([])
  })

  it('adds, removes and toggles communities', () => {
    let state = addLocalCommunity(emptyLocalSubscriptions(), 'hive-1234556', 1000)
    expect(state.communities).toEqual(['hive-1234556'])
    state = toggleLocalCommunity(state, 'hive-12345', 2000)
    expect(state.communities).toEqual(['hive-1234556', 'hive-12345'])
    state = toggleLocalCommunity(state, 'hive-12345', 3000)
    expect(state.communities).toEqual(['hive-1234556'])
    expect(removeLocalCommunity(state, 'hive-1234556').communities).toEqual([])
  })

  it('ignores invalid values without changing the state', () => {
    const state = addLocalTag(emptyLocalSubscriptions(), 'not a tag', 1000)
    expect(state.tags).toEqual([])
    expect(addLocalCommunity(state, 'alice').communities).toEqual([])
  })

  it('merges two follow sets without duplicates', () => {
    const merged = mergeLocalSubscriptions(
      { tags: ['art', 'hive'], communities: ['hive-123456'] },
      { tags: ['HIVE', 'music'], communities: ['hive-123456', 'hive-234567'] },
      5000
    )
    expect(merged.tags).toEqual(['art', 'hive', 'music'])
    expect(merged.communities).toEqual(['hive-123456', 'hive-234567'])
    expect(merged.updatedAt).toBe(5000)
  })
})

describe('local subscription storage', () => {
  it('round-trips through raw and Quasar storage', () => {
    const state = addLocalTag(addLocalCommunity(emptyLocalSubscriptions(), 'hive-1234556'), 'art', 1000)
    const raw = memoryStorage()
    expect(writeLocalSubscriptions(raw, state)).toBe(true)
    expect(readLocalSubscriptions(raw)).toMatchObject({ tags: ['art'], communities: ['hive-1234556'] })

    const quasar = quasarStorage()
    expect(writeLocalSubscriptions(quasar, state)).toBe(true)
    expect(readLocalSubscriptions(quasar)).toMatchObject({ tags: ['art'] })
  })

  it('tolerates missing or corrupt storage', () => {
    expect(readLocalSubscriptions(memoryStorage())).toEqual(emptyLocalSubscriptions())
    const storage = memoryStorage()
    storage.setItem('localSubscriptions', '{oops')
    expect(readLocalSubscriptions(storage)).toEqual(emptyLocalSubscriptions())
    expect(writeLocalSubscriptions(null, emptyLocalSubscriptions())).toBe(false)
  })
})

describe('local subscription export and import', () => {
  it('exports a versioned envelope', () => {
    const text = serializeLocalSubscriptions({ tags: ['art'], communities: ['hive-1234556'] })
    const parsed = JSON.parse(text)
    expect(parsed.type).toBe('hive-local-subscriptions')
    expect(parsed.version).toBe(1)
    expect(parsed.subscriptions.tags).toEqual(['art'])
  })

  it('imports envelopes, bare state and reports skipped rows', () => {
    expect(importLocalSubscriptions('').error).toMatch(/empty/)
    expect(importLocalSubscriptions('nope').error).toMatch(/valid JSON/)
    expect(importLocalSubscriptions(JSON.stringify({
      subscriptions: { tags: ['art'], communities: ['hive-1234556'] }
    })).state).toMatchObject({ tags: ['art'], communities: ['hive-1234556'] })
    expect(importLocalSubscriptions(JSON.stringify({ tags: ['art', 'bad tag'] })))
      .toMatchObject({ state: { tags: ['art'] }, skipped: 1 })
    expect(importLocalSubscriptions(JSON.stringify({ tags: ['bad tag'] })).error).toMatch(/No valid/)
  })
})
