import { describe, expect, it } from 'vitest'
import {
  MAX_WRAPPED_ARCHIVE_ACCOUNTS,
  MAX_WRAPPED_SNAPSHOTS_PER_ACCOUNT,
  WRAPPED_ARCHIVE_STORAGE_KEY,
  buildWrappedComparison,
  createWrappedSnapshot,
  exportWrappedArchive,
  exportWrappedSnapshot,
  importWrappedSnapshots,
  listArchivedWrappedAccounts,
  listSavedWrappedSnapshots,
  loadWrappedSnapshot,
  parseWrappedSnapshotExport,
  parseWrappedSnapshotsExport,
  readWrappedArchive,
  removeWrappedSnapshot,
  saveWrappedSnapshot,
  snapshotSourceLabel,
  snapshotTruncation,
  validateWrappedSnapshot
} from '../../src/services/wrappedArchive'

function memoryStorage (initial = {}) {
  const entries = new Map(Object.entries(initial))
  return {
    getItem (key) {
      return entries.has(key) ? entries.get(key) : null
    },
    setItem (key, value) {
      entries.set(key, String(value))
    },
    removeItem (key) {
      entries.delete(key)
    },
    dump () {
      return Object.fromEntries(entries)
    }
  }
}

function makeSummary (year = 2026, overrides = {}) {
  const author = overrides.author || 'alice'
  return {
    year,
    author,
    posts: { count: 10, truncated: false, first: null, last: null, top: null },
    tags: [{ tag: 'hive', count: 3 }],
    replies: {
      count: 4,
      received: 6,
      distinctPartners: 2,
      top: { account: 'bob', count: 3 },
      topPartners: [{ account: 'bob', count: 3 }],
      topCommenters: [{ account: 'carol', count: 2 }]
    },
    words: { total: 1000, posts: 800, comments: 200, averagePerPost: 100 },
    communities: [{ id: 'hive-1', title: 'Community', count: 5 }],
    communitiesTotal: 1,
    rhythm: {
      activeDays: 120,
      longestStreak: { days: 8, start: '2026-03-01', end: '2026-03-08' },
      writingEvents: 14,
      busiestMonth: { label: 'March', count: 5 },
      monthly: [],
      peakPeriod: 'evening',
      peakHour: 20
    },
    supporters: { distinct: 3, totalVotes: 25, top: [{ account: 'dave', votes: 10, estimatedHbd: 1 }] },
    votes: { cast: 50, upvotes: 48, downvotes: 2, distinctAuthors: 9, top: [], truncated: false, available: true },
    governance: { witnessVotes: 4, proposalVotes: 2 },
    discussed: null,
    controversial: null,
    hp: {
      grown: 25,
      rewards: 10,
      author: 5,
      curation: 10,
      benefactor: 0,
      poweredUp: 20,
      poweredDown: 0,
      hbd: 5,
      hive: 5
    },
    historyTruncated: false,
    hasData: true,
    archetype: { title: 'Builder', tagline: 'Builds things', traits: [] },
    ...overrides
  }
}

function makeSnapshot (year = 2026, overrides = {}) {
  return createWrappedSnapshot(makeSummary(year, overrides), { year, savedAt: 1000 + year })
}

describe('wrapped snapshot validation', () => {
  it('creates and validates a versioned snapshot without changing the summary', () => {
    const summary = makeSummary(2026)
    const result = validateWrappedSnapshot({
      kind: 'banksia-wrapped-snapshot',
      version: 1,
      author: 'Alice',
      year: '2026',
      savedAt: 1234,
      origin: 'live',
      summary
    })

    expect(result.ok).toBe(true)
    expect(result.snapshot.author).toBe('alice')
    expect(result.snapshot.year).toBe(2026)
    expect(result.snapshot.truncated.any).toBe(false)
    expect(result.snapshot.summary).not.toBe(summary)
  })

  it('rejects corrupt, missing-section and mismatched snapshots with clear errors', () => {
    expect(validateWrappedSnapshot(null).error).toMatch(/not a valid object/)
    expect(validateWrappedSnapshot({ kind: 'something-else' }).error).toMatch(/not a Banksia Wrapped snapshot/)

    const raw = makeSnapshot(2026)
    expect(validateWrappedSnapshot({ ...raw, version: undefined }).error).toMatch(/missing its version/)
    expect(validateWrappedSnapshot({ ...raw, version: 0 }).error).toMatch(/older version 0/)
    expect(validateWrappedSnapshot({ ...raw, version: 2 }).error).toMatch(/newer version 2/)
    expect(validateWrappedSnapshot({ ...raw, author: 'not a name!' }).error).toMatch(/valid Hive account/)
    expect(validateWrappedSnapshot({ ...raw, year: 2026, summary: { ...raw.summary, year: 2025 } }).error).toMatch(/year/)
    expect(validateWrappedSnapshot({ ...raw, summary: { ...raw.summary, rhythm: null } }).error).toMatch(/rhythm section/)
    expect(validateWrappedSnapshot({ ...raw, summary: { ...raw.summary, replies: { ...raw.summary.replies, topPartners: null } } }).error).toMatch(/topPartners/)
    expect(validateWrappedSnapshot({ ...raw, origin: 'server' }).error).toMatch(/source is not recognised/)
    expect(() => createWrappedSnapshot({ ...raw.summary, hp: null }, { year: 2026 })).toThrow(/hp section/)
  })

  it('flags capped live windows so snapshots stay honest about truncation', () => {
    const summary = makeSummary(2026, {
      historyTruncated: true,
      posts: { ...makeSummary(2026).posts, truncated: true },
      votes: { ...makeSummary(2026).votes, truncated: true }
    })
    const snapshot = createWrappedSnapshot(summary, { year: 2026 })
    expect(snapshotTruncation(snapshot)).toMatchObject({
      posts: true,
      history: true,
      votes: true,
      any: true,
      labels: ['posts', 'history', 'votes']
    })
    expect(snapshotSourceLabel(snapshot)).toMatch(/Saved local snapshot · partial read \(posts, history, votes capped\)/)
    expect(snapshotSourceLabel({ ...snapshot, origin: 'imported' })).toMatch(/^Imported snapshot/)
    expect(snapshotSourceLabel(makeSnapshot(2027))).toMatch(/full saved window/)
  })
})

describe('wrapped local archive', () => {
  it('saves, updates, lists, loads and removes snapshots in a bounded local archive', () => {
    const storage = memoryStorage()
    const first = saveWrappedSnapshot(storage, makeSummary(2026), { now: 1000 })
    expect(first.ok).toBe(true)
    expect(first.snapshot.year).toBe(2026)
    expect(JSON.parse(storage.getItem(WRAPPED_ARCHIVE_STORAGE_KEY)).version).toBe(1)

    saveWrappedSnapshot(storage, makeSummary(2026, { words: { total: 2000 } }), { now: 2000 })
    saveWrappedSnapshot(storage, makeSummary(2025), { now: 1500 })
    saveWrappedSnapshot(storage, makeSummary(2026, { author: 'BOB' }), { now: 1200 })

    const { archive, warning } = readWrappedArchive(storage)
    expect(warning).toBe('')
    expect(listSavedWrappedSnapshots(archive, '@alice').map(item => item.year)).toEqual([2026, 2025])
    expect(listSavedWrappedSnapshots(archive, 'alice')[0].summary.words.total).toBe(2000)
    expect(listArchivedWrappedAccounts(archive).map(group => group.account)).toEqual(['alice', 'bob'])

    const loaded = loadWrappedSnapshot(storage, 'ALICE', '2026')
    expect(loaded.ok).toBe(true)
    expect(loaded.snapshot.summary.words.total).toBe(2000)
    expect(loadWrappedSnapshot(storage, 'alice', '2024').ok).toBe(false)

    const removed = removeWrappedSnapshot(storage, 'alice', 2026)
    expect(removed.ok).toBe(true)
    expect(loadWrappedSnapshot(storage, 'alice', 2026).ok).toBe(false)
    expect(removeWrappedSnapshot(storage, 'alice', 2026).ok).toBe(false)
  })

  it('bounds snapshots per account by most recently saved', () => {
    const storage = memoryStorage()
    const total = MAX_WRAPPED_SNAPSHOTS_PER_ACCOUNT + 2
    for (let index = 0; index < total; index += 1) {
      const year = 2020 + index
      saveWrappedSnapshot(storage, makeSummary(year), { now: 10000 + index * 100 })
    }
    const { archive } = readWrappedArchive(storage)
    const snapshots = listSavedWrappedSnapshots(archive, 'alice')
    expect(snapshots).toHaveLength(MAX_WRAPPED_SNAPSHOTS_PER_ACCOUNT)
    expect(snapshots.map(item => item.year)).not.toContain(2020)
    expect(snapshots.map(item => item.year)).not.toContain(2021)
    expect(snapshots.map(item => item.year)).toContain(2022 + MAX_WRAPPED_SNAPSHOTS_PER_ACCOUNT - 1)
  })

  it('bounds accounts and reports storage failures without throwing', () => {
    const storage = memoryStorage()
    for (let index = 0; index < MAX_WRAPPED_ARCHIVE_ACCOUNTS + 1; index += 1) {
      const author = 'user' + index
      saveWrappedSnapshot(storage, makeSummary(2026, { author }), { now: 5000 + index * 10 })
    }
    const { archive } = readWrappedArchive(storage)
    const accounts = listArchivedWrappedAccounts(archive)
    expect(accounts).toHaveLength(MAX_WRAPPED_ARCHIVE_ACCOUNTS)
    expect(accounts.map(group => group.account)).not.toContain('user0')
    expect(accounts.map(group => group.account)).toContain('user' + MAX_WRAPPED_ARCHIVE_ACCOUNTS)

    const full = memoryStorage()
    full.setItem = () => { throw new Error('quota exceeded') }
    const failed = saveWrappedSnapshot(full, makeSummary(2026), { now: 1000 })
    expect(failed.ok).toBe(false)
    expect(failed.error).toMatch(/local storage/i)
  })

  it('ignores corrupt and unsupported-version archives, and skips invalid stored snapshots', () => {
    const broken = memoryStorage({ [WRAPPED_ARCHIVE_STORAGE_KEY]: '{not json' })
    expect(readWrappedArchive(broken)).toMatchObject({ archive: { version: 1, accounts: {} } })
    expect(readWrappedArchive(broken).warning).toMatch(/corrupt/)

    const older = memoryStorage({ [WRAPPED_ARCHIVE_STORAGE_KEY]: JSON.stringify({ version: 0, accounts: {} }) })
    expect(readWrappedArchive(older).warning).toMatch(/older than supported/)

    const newer = memoryStorage({ [WRAPPED_ARCHIVE_STORAGE_KEY]: JSON.stringify({ version: 99, accounts: {} }) })
    expect(readWrappedArchive(newer).warning).toMatch(/newer than supported/)

    const valid = makeSnapshot(2026)
    const mixed = memoryStorage({
      [WRAPPED_ARCHIVE_STORAGE_KEY]: JSON.stringify({
        version: 1,
        accounts: {
          alice: { 2026: valid, 2025: { kind: 'banksia-wrapped-snapshot', version: 1 } },
          'not a user!': { 2026: valid }
        }
      })
    })
    const result = readWrappedArchive(mixed)
    expect(listSavedWrappedSnapshots(result.archive, 'alice')).toHaveLength(1)
    expect(result.warning).toMatch(/Skipped 2 invalid/)
  })
})

describe('wrapped snapshot export and import', () => {
  it('round-trips a single snapshot and marks imported copies', () => {
    const storage = memoryStorage()
    const snapshot = makeSnapshot(2026)
    const json = exportWrappedSnapshot(snapshot, { exportedAt: 99 })
    const parsed = parseWrappedSnapshotExport(json)
    expect(parsed.ok).toBe(true)
    expect(parsed.snapshot).toMatchObject({ author: 'alice', year: 2026, origin: 'live' })
    expect(parsed.snapshot.summary.words.total).toBe(1000)

    const imported = importWrappedSnapshots(storage, json)
    expect(imported).toMatchObject({ ok: true, imported: 1, skipped: 0, replaced: 0 })
    const saved = loadWrappedSnapshot(storage, 'alice', 2026).snapshot
    expect(saved.origin).toBe('imported')
    expect(snapshotSourceLabel(saved)).toMatch(/^Imported snapshot/)

    const second = importWrappedSnapshots(storage, json)
    expect(second).toMatchObject({ ok: true, imported: 1, replaced: 1 })
  })

  it('exports and imports a multi-account archive envelope with skipped invalid entries', () => {
    const source = memoryStorage()
    saveWrappedSnapshot(source, makeSummary(2026, { author: 'alice' }), { now: 1000 })
    saveWrappedSnapshot(source, makeSummary(2025, { author: 'alice' }), { now: 900 })
    saveWrappedSnapshot(source, makeSummary(2026, { author: 'bob' }), { now: 800 })
    const { archive } = readWrappedArchive(source)

    const envelope = JSON.parse(exportWrappedArchive(archive, { exportedAt: 555 }))
    expect(envelope.kind).toBe('banksia-wrapped-archive')
    expect(envelope.version).toBe(1)
    expect(envelope.snapshots).toHaveLength(3)

    const parsed = parseWrappedSnapshotsExport(JSON.stringify(envelope))
    expect(parsed.ok).toBe(true)
    expect(parsed.snapshots).toHaveLength(3)

    const mixed = { ...envelope, snapshots: [...envelope.snapshots, { version: 1, summary: {} }] }
    const target = memoryStorage()
    const result = importWrappedSnapshots(target, JSON.stringify(mixed))
    expect(result).toMatchObject({ ok: true, imported: 3, skipped: 1, replaced: 0 })
    const restored = readWrappedArchive(target).archive
    expect(listSavedWrappedSnapshots(restored, 'alice')).toHaveLength(2)
    expect(listSavedWrappedSnapshots(restored, 'bob')).toHaveLength(1)
    expect(() => exportWrappedArchive({ version: 1, accounts: {} })).toThrow(/No saved Wrapped snapshots/)
  })

  it('returns readable errors for bad exports and version mismatches', () => {
    expect(parseWrappedSnapshotsExport('').error).toMatch(/Paste or choose/)
    expect(parseWrappedSnapshotsExport('{oops').error).toMatch(/not valid JSON/)
    expect(parseWrappedSnapshotsExport('[]').error).toMatch(/No valid Wrapped snapshots/)
    expect(parseWrappedSnapshotsExport(JSON.stringify({ ...makeSnapshot(2026), version: 0 })).error).toMatch(/older version 0/)
    expect(parseWrappedSnapshotsExport(JSON.stringify({ ...makeSnapshot(2026), version: 9 })).error).toMatch(/newer version 9/)
    expect(parseWrappedSnapshotsExport(JSON.stringify({ kind: 'banksia-wrapped-archive', version: 9, snapshots: [] })).error).toMatch(/newer version 9/)
    expect(parseWrappedSnapshotsExport(JSON.stringify({ kind: 'other', version: 1 })).error).toMatch(/not a Banksia Wrapped snapshot/)
    expect(parseWrappedSnapshotsExport('x'.repeat(600 * 1024)).error).toMatch(/too large/)
    const invalidImport = importWrappedSnapshots(memoryStorage(), '{oops')
    expect(invalidImport.ok).toBe(false)
    expect(invalidImport.error).toMatch(/not valid JSON/)
  })
})

describe('wrapped year-over-year comparison', () => {
  it('compares two summaries with deltas, percentages and an earlier-year baseline', () => {
    const older = makeSummary(2025, {
      posts: { ...makeSummary(2025).posts, count: 10 },
      words: { ...makeSummary(2025).words, total: 1000 },
      hp: { ...makeSummary(2025).hp, grown: 5, hbd: 2, hive: 4 },
      governance: { witnessVotes: 2, proposalVotes: 2 }
    })
    const newer = makeSummary(2026, {
      posts: { ...makeSummary(2026).posts, count: 15 },
      words: { ...makeSummary(2026).words, total: 1500 },
      hp: { ...makeSummary(2026).hp, grown: 8, hbd: 3, hive: 4 },
      governance: { witnessVotes: 3, proposalVotes: 4 }
    })

    const result = buildWrappedComparison(newer, older)
    expect(result.ok).toBe(true)
    expect(result.before.year).toBe(2025)
    expect(result.after.year).toBe(2026)
    const posts = result.rows.find(row => row.key === 'posts')
    expect(posts).toMatchObject({ before: 10, after: 15, delta: 5, percent: 50, direction: 'up' })
    const hp = result.rows.find(row => row.key === 'hpGrown')
    expect(hp).toMatchObject({ before: 5, after: 8, delta: 3, percent: 60 })
    const governance = result.rows.find(row => row.key === 'governanceVotes')
    expect(governance).toMatchObject({ before: 4, after: 7, delta: 3, percent: 75 })
    const hive = result.rows.find(row => row.key === 'hiveRewards')
    expect(hive).toMatchObject({ delta: 0, percent: 0, direction: 'flat' })
    expect(result.warnings).toEqual([])
  })

  it('handles zero baselines, stored snapshots and warns about partial or unavailable reads', () => {
    const zero = makeSummary(2025, {
      posts: { ...makeSummary(2025).posts, count: 0, truncated: true },
      votes: { ...makeSummary(2025).votes, available: false }
    })
    const savedZero = createWrappedSnapshot(zero, { year: 2025, savedAt: 100 })
    const savedNext = createWrappedSnapshot(makeSummary(2026, {
      posts: { ...makeSummary(2026).posts, count: 2 },
      historyTruncated: true
    }), { year: 2026, savedAt: 200 })

    const result = buildWrappedComparison(savedZero, savedNext)
    expect(result.ok).toBe(true)
    const posts = result.rows.find(row => row.key === 'posts')
    expect(posts).toMatchObject({ delta: 2, percent: null, direction: 'up' })
    expect(result.warnings.join(' ')).toMatch(/2025 is a saved snapshot with a partial read \(posts capped\)/)
    expect(result.warnings.join(' ')).toMatch(/Vote history was unavailable for 2025/)
    expect(result.warnings.join(' ')).toMatch(/2026 is a saved snapshot with a partial read \(history capped\)/)
  })

  it('rejects mismatched authors, identical years and invalid input', () => {
    const alice = makeSummary(2025, { author: 'alice' })
    const aliceNext = makeSummary(2026, { author: 'alice' })
    const bob = makeSummary(2026, { author: 'bob' })

    expect(buildWrappedComparison(alice, bob).error).toMatch(/same Hive account/)
    expect(buildWrappedComparison(alice, aliceNext).ok).toBe(true)
    expect(buildWrappedComparison(alice, makeSummary(2025, { author: 'alice' })).error).toMatch(/two different years/)
    expect(buildWrappedComparison(null, aliceNext).error).toMatch(/before snapshot is required/)
    const noRhythm = makeSummary(2026, { author: 'alice' })
    noRhythm.rhythm = null
    expect(buildWrappedComparison(alice, noRhythm).error).toMatch(/rhythm section/)
  })
})
