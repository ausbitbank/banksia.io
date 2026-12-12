import { describe, expect, it } from 'vitest'
import {
  addKeyword,
  defaultShortFormPrefs,
  hidePost,
  loadShortFormPrefs,
  markSeen,
  muteApp,
  muteAuthor,
  normalizeShortFormPrefs,
  readShortFormPrefs,
  removeKeyword,
  resetShortFormPrefs,
  saveShortFormPrefs,
  shortFormPrefsKey,
  toggleFormat,
  unhidePost,
  unmuteApp,
  unmuteAuthor,
  writeShortFormPrefs
} from '../../src/services/shortForm/shortFormPrefs'

function storage (initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    dump: () => Object.fromEntries(map)
  }
}

describe('short-form preference normalisation', () => {
  it('returns complete defaults for missing data', () => {
    expect(defaultShortFormPrefs()).toMatchObject({
      mode: 'following',
      hideSeen: false,
      hideGameApps: true,
      formats: ['snaps', 'waves', 'threads', 'dbuzz', 'moments'],
      mutedAuthors: [],
      mutedApps: [],
      mutedKeywords: [],
      hidden: [],
      seen: []
    })
  })

  it('repairs invalid modes, formats and lists', () => {
    const prefs = normalizeShortFormPrefs({
      mode: 'chaos',
      formats: ['THREADS', 'unknown', 'threads'],
      mutedAuthors: ['Alice', 'alice', ''],
      mutedApps: ['HiveGrove'],
      mutedKeywords: [' Giveaway ', 'giveaway'],
      hidden: ['Alice/Post-1'],
      seen: ['Bob/Post-2', 'bob/post-2']
    })
    expect(prefs.mode).toBe('following')
    expect(prefs.formats).toEqual(['threads'])
    expect(prefs.mutedAuthors).toEqual(['alice'])
    expect(prefs.mutedApps).toEqual(['hivegrove'])
    expect(prefs.mutedKeywords).toEqual(['giveaway'])
    expect(prefs.hidden).toEqual(['alice/post-1'])
    expect(prefs.seen).toEqual(['bob/post-2'])
  })
})

describe('short-form preference storage', () => {
  it('uses a per-account key', () => {
    expect(shortFormPrefsKey('AusbitBank')).toBe('shorts:feed:prefs:v1:ausbitbank')
    expect(shortFormPrefsKey('')).toBe('shorts:feed:prefs:v1:guest')
  })

  it('round-trips preferences through a storage object', () => {
    const store = storage()
    const saved = writeShortFormPrefs({ mode: 'discover', hideSeen: true }, store, 'test-key')
    expect(saved.mode).toBe('discover')
    expect(saved.hideSeen).toBe(true)
    expect(readShortFormPrefs(store, 'test-key')).toMatchObject({ mode: 'discover', hideSeen: true })
  })

  it('falls back to defaults on malformed or unavailable storage', () => {
    const broken = storage({ 'test-key': '{not json' })
    expect(readShortFormPrefs(broken, 'test-key').mode).toBe('following')
    const throwing = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') }
    }
    expect(() => readShortFormPrefs(throwing, 'test-key')).not.toThrow()
    expect(() => writeShortFormPrefs({}, throwing, 'test-key')).not.toThrow()
    expect(() => resetShortFormPrefs(throwing, 'test-key')).not.toThrow()
  })

  it('convenience helpers load and save by account', () => {
    const account = 'unit-test-user'
    saveShortFormPrefs({ hideSeen: true }, account)
    expect(loadShortFormPrefs(account).hideSeen).toBe(true)
    resetShortFormPrefs(undefined, shortFormPrefsKey(account))
    expect(loadShortFormPrefs(account).hideSeen).toBe(false)
  })
})

describe('short-form preference actions', () => {
  it('marks posts seen newest-first without duplicates', () => {
    const prefs = normalizeShortFormPrefs({ seen: ['alice/p1'] })
    const next = markSeen(prefs, { author: 'Alice', permlink: 'P2' })
    expect(next.seen).toEqual(['alice/p2', 'alice/p1'])
    expect(markSeen(next, { author: 'alice', permlink: 'p1' }).seen).toEqual(['alice/p1', 'alice/p2'])
  })

  it('hides and restores a post', () => {
    const hidden = hidePost(defaultShortFormPrefs(), { author: 'Alice', permlink: 'P1' })
    expect(hidden.hidden).toEqual(['alice/p1'])
    expect(unhidePost(hidden, 'alice/p1').hidden).toEqual([])
  })

  it('mutes and unmutes authors and apps', () => {
    const muted = muteAuthor(muteApp(defaultShortFormPrefs(), 'HiveGrove'), 'Alice')
    expect(muted.mutedAuthors).toEqual(['alice'])
    expect(muted.mutedApps).toEqual(['hivegrove'])
    expect(unmuteAuthor(muted, 'ALICE').mutedAuthors).toEqual([])
    expect(unmuteApp(muted, 'hivegrove').mutedApps).toEqual([])
  })

  it('adds and removes keywords', () => {
    const withWord = addKeyword(defaultShortFormPrefs(), ' Giveaway ')
    expect(withWord.mutedKeywords).toEqual(['giveaway'])
    expect(removeKeyword(withWord, 'giveaway').mutedKeywords).toEqual([])
  })

  it('toggles a format without touching the others', () => {
    const off = toggleFormat(defaultShortFormPrefs(), 'waves')
    expect(off.formats).toEqual(['snaps', 'threads', 'dbuzz', 'moments'])
    const on = toggleFormat(off, 'waves')
    expect(on.formats).toEqual(['snaps', 'threads', 'dbuzz', 'moments', 'waves'])
    expect(toggleFormat(defaultShortFormPrefs(), 'unknown').formats).toEqual(defaultShortFormPrefs().formats)
  })
})
