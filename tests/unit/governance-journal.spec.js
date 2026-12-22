import { describe, expect, it } from 'vitest'
import {
  JOURNAL_KEY,
  MAX_JOURNAL_ENTRIES,
  addJournalNote,
  clearJournal,
  exportJournalCsv,
  exportJournalJson,
  importJournalJson,
  isJournalEnabled,
  loadJournal,
  recordJournalEntry,
  recordQueuedAction,
  removeJournalEntry,
  removeJournalNote,
  setJournalEnabled
} from '../../src/services/governance/governanceJournal'

function memoryStorage () {
  const data = new Map()
  return {
    getItem (key) {
      return data.has(key) ? data.get(key) : null
    },
    setItem (key, value) {
      data.set(key, String(value))
    },
    removeItem (key) {
      data.delete(key)
    }
  }
}

const BASE_TIME = Date.parse('2026-12-22T12:00:00Z')

function queuedEntry (overrides = {}) {
  return {
    type: 'witness-vote',
    summary: 'Witness vote queued for @bob',
    status: 'queued',
    meta: { witness: 'bob', approve: true },
    ...overrides
  }
}

describe('governance journal opt-in and storage', () => {
  it('stays off until the account opts in', () => {
    const storage = memoryStorage()
    expect(isJournalEnabled('alice', storage)).toBe(false)
    expect(loadJournal('alice', storage)).toEqual([])
    expect(recordQueuedAction('alice', queuedEntry(), { storage, now: BASE_TIME })).toBeNull()

    expect(setJournalEnabled('@Alice', true, { storage, now: BASE_TIME })).toBe(true)
    expect(isJournalEnabled('alice', storage)).toBe(true)
    expect(isJournalEnabled('bob', storage)).toBe(false)
    expect(recordQueuedAction('bob', queuedEntry(), { storage, now: BASE_TIME })).toBeNull()
  })

  it('records queued actions, private notes and removes them', () => {
    const storage = memoryStorage()
    setJournalEnabled('alice', true, { storage, now: BASE_TIME })

    const witness = recordQueuedAction('alice', queuedEntry(), { storage, now: BASE_TIME })
    expect(witness).toMatchObject({
      type: 'witness-vote',
      summary: 'Witness vote queued for @bob',
      status: 'queued',
      timestamp: BASE_TIME,
      note: ''
    })
    expect(witness.id).toMatch(/^entry-/)

    const proposal = recordQueuedAction('alice', {
      type: 'proposal-vote',
      summary: 'Proposal support queued for #42',
      meta: { proposalId: 42, approve: true }
    }, { storage, now: BASE_TIME + 1000 })
    const proxy = recordQueuedAction('alice', {
      type: 'proxy-change',
      summary: 'Proxy set to @trusted'
    }, { storage, now: BASE_TIME + 2000 })
    const renewal = recordQueuedAction('alice', {
      type: 'renewal',
      summary: 'Witness ballot renewal queued'
    }, { storage, now: BASE_TIME + 3000 })
    expect(recordJournalEntry('alice', { type: 'unknown', summary: 'nope' }, { storage, now: BASE_TIME + 4000 })).toBeNull()

    expect(loadJournal('alice', storage).map(entry => entry.id)).toEqual([
      renewal.id,
      proxy.id,
      proposal.id,
      witness.id
    ])

    const noted = addJournalNote('alice', witness.id, 'Keep this witness for infrastructure', { storage })
    expect(noted.note).toBe('Keep this witness for infrastructure')
    expect(loadJournal('alice', storage).find(entry => entry.id === witness.id).note).toBe('Keep this witness for infrastructure')

    expect(removeJournalNote('alice', witness.id, { storage }).note).toBe('')
    expect(addJournalNote('alice', witness.id, 'again', { storage }).note).toBe('again')
    expect(removeJournalEntry('alice', witness.id, { storage })).toBe(true)
    expect(removeJournalEntry('alice', witness.id, { storage })).toBe(false)
    expect(loadJournal('alice', storage)).toHaveLength(3)
  })

  it('isolates accounts and clears on request', () => {
    const storage = memoryStorage()
    setJournalEnabled('alice', true, { storage })
    setJournalEnabled('bob', true, { storage })
    recordQueuedAction('alice', queuedEntry(), { storage, now: BASE_TIME })
    recordQueuedAction('bob', queuedEntry({ summary: 'Bob action' }), { storage, now: BASE_TIME + 1 })

    expect(loadJournal('alice', storage)).toHaveLength(1)
    expect(loadJournal('bob', storage)).toHaveLength(1)

    expect(clearJournal('alice', storage)).toBe(true)
    expect(loadJournal('alice', storage)).toEqual([])
    expect(isJournalEnabled('alice', storage)).toBe(false)
    expect(loadJournal('bob', storage)).toHaveLength(1)
    expect(JSON.parse(storage.getItem(JOURNAL_KEY)).accounts.bob.entries).toHaveLength(1)
  })

  it('bounds entries and redacts key-shaped text and sensitive metadata', () => {
    const storage = memoryStorage()
    setJournalEnabled('alice', true, { storage })
    for (let index = 0; index < MAX_JOURNAL_ENTRIES + 15; index += 1) {
      recordQueuedAction('alice', queuedEntry({ summary: 'Action ' + index }), {
        storage,
        now: BASE_TIME + index * 1000
      })
    }
    const entries = loadJournal('alice', storage)
    expect(entries).toHaveLength(MAX_JOURNAL_ENTRIES)
    expect(entries[0].summary).toBe('Action ' + (MAX_JOURNAL_ENTRIES + 14))
    expect(entries[entries.length - 1].summary).toBe('Action 15')
    expect(new Set(entries.map(entry => entry.id)).size).toBe(MAX_JOURNAL_ENTRIES)

    const fakeKey = 'STM' + 'A'.repeat(40)
    const secret = recordJournalEntry('alice', {
      type: 'proxy-change',
      summary: 'Key ' + fakeKey + ' should not persist',
      meta: {
        proxy: 'trusted',
        privateKey: fakeKey,
        note: fakeKey
      }
    }, { storage, now: BASE_TIME + 500_000 })
    expect(secret.summary).not.toContain(fakeKey)
    expect(secret.summary).toContain('[redacted-key]')
    expect(secret.meta).toEqual({ proxy: 'trusted', note: '[redacted-key]' })
    expect(JSON.stringify(loadJournal('alice', storage))).not.toContain(fakeKey)
  })
})

describe('governance journal export and import', () => {
  it('exports versioned JSON and CSV with CSV escaping', () => {
    const storage = memoryStorage()
    setJournalEnabled('alice', true, { storage })
    const entry = recordQueuedAction('alice', queuedEntry({
      summary: 'Witness "vote", with comma\nand newline'
    }), { storage, now: BASE_TIME })
    addJournalNote('alice', entry.id, 'Private note, with comma', { storage })

    const json = JSON.parse(exportJournalJson('@Alice', { storage, now: BASE_TIME + 5000 }))
    expect(json).toMatchObject({
      version: 1,
      account: 'alice',
      exportedAt: '2026-12-22T12:00:05.000Z'
    })
    expect(json.entries).toHaveLength(1)
    expect(json.entries[0]).toMatchObject({
      id: entry.id,
      type: 'witness-vote',
      note: 'Private note, with comma'
    })

    const csv = exportJournalCsv('alice', { storage })
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('id,time,type,summary,status,note')
    expect(csv).toContain('"Witness ""vote"", with comma\nand newline"')
    expect(csv).toContain('"Private note, with comma"')
    expect(exportJournalJson('', { storage })).toBe('')
    expect(exportJournalCsv('', { storage })).toBe('')
  })

  it('imports JSON, sanitizes and deduplicates entries, and respects account ownership', () => {
    const fakeKey = 'STM' + 'B'.repeat(40)
    const payload = JSON.stringify({
      version: 1,
      account: 'alice',
      entries: [
        {
          id: 'entry-1',
          type: 'witness-vote',
          timestamp: BASE_TIME,
          summary: 'Vote ' + fakeKey,
          status: 'confirmed',
          note: 'private',
          meta: { witness: 'bob', token: 'drop-me' }
        },
        {
          id: 'entry-2',
          type: 'proposal-vote',
          timestamp: BASE_TIME + 1000,
          summary: 'Proposal #1',
          status: 'not-a-status',
          note: '',
          meta: { proposalId: 1 }
        },
        { id: 'bad', type: 'unknown', timestamp: BASE_TIME, summary: 'ignored' }
      ]
    })

    const storage = memoryStorage()
    const result = importJournalJson('alice', payload, { storage, now: BASE_TIME + 10_000 })
    expect(result.ok).toBe(true)
    expect(result.imported).toBe(2)
    expect(result.skipped).toBe(1)
    expect(isJournalEnabled('alice', storage)).toBe(true)
    expect(result.entries.map(entry => entry.id)).toEqual(['entry-2', 'entry-1'])
    expect(result.entries[1].summary).toContain('[redacted-key]')
    expect(result.entries[1].meta).toEqual({ witness: 'bob' })
    expect(result.entries[0].status).toBe('queued')
    expect(JSON.stringify(result.entries)).not.toContain(fakeKey)

    const duplicate = importJournalJson('alice', payload, { storage, now: BASE_TIME + 20_000 })
    expect(duplicate.ok).toBe(true)
    expect(duplicate.imported).toBe(0)
    expect(duplicate.skipped).toBe(3)

    const wrongAccount = importJournalJson('bob', payload, { storage })
    expect(wrongAccount.ok).toBe(false)
    expect(wrongAccount.error).toContain('@alice')
    expect(isJournalEnabled('bob', storage)).toBe(false)

    const malformed = importJournalJson('alice', '{not json', { storage })
    expect(malformed.ok).toBe(false)
    expect(malformed.error).toMatch(/not valid JSON/i)

    const missingEntries = importJournalJson('alice', JSON.stringify({ account: 'alice' }), { storage })
    expect(missingEntries.ok).toBe(false)

    const replace = importJournalJson('alice', {
      account: 'alice',
      entries: [{ id: 'entry-3', type: 'renewal', timestamp: BASE_TIME + 3000, summary: 'Renewal' }]
    }, { storage, now: BASE_TIME + 30_000, merge: false })
    expect(replace.ok).toBe(true)
    expect(replace.imported).toBe(1)
    expect(loadJournal('alice', storage).map(entry => entry.id)).toEqual(['entry-3'])

    const anonymous = importJournalJson('alice', [
      { id: 'entry-4', type: 'proxy-change', timestamp: BASE_TIME + 4000, summary: 'Proxy' }
    ], { storage, now: BASE_TIME + 40_000 })
    expect(anonymous.ok).toBe(true)
    expect(loadJournal('alice', storage).map(entry => entry.id)).toEqual(['entry-4', 'entry-3'])
  })

  it('fails cleanly when local storage is unavailable', () => {
    const broken = {
      getItem () { throw new Error('blocked') },
      setItem () { throw new Error('blocked') }
    }
    expect(setJournalEnabled('alice', true, { storage: broken })).toBe(false)
    expect(recordQueuedAction('alice', queuedEntry(), { storage: broken, force: true })).toBeNull()
    expect(loadJournal('alice', broken)).toEqual([])
    expect(importJournalJson('alice', { entries: [] }, { storage: broken }).ok).toBe(false)
  })
})
