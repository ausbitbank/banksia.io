import { describe, expect, it } from 'vitest'
import {
  MAX_QUICK_DRAFTS,
  MAX_QUICK_DRAFT_CHARS,
  QUICK_DRAFT_STORAGE_KEY,
  clearQuickDraft,
  clearQuickDrafts,
  normalizeQuickDraft,
  normalizeQuickDrafts,
  quickDraftScope,
  readQuickDraft,
  readQuickDrafts,
  writeQuickDraft
} from '../../src/services/quickDrafts'

function storage (initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    dump: () => Object.fromEntries(map)
  }
}

describe('quick draft scopes', () => {
  it('separates short posts by account and format', () => {
    expect(quickDraftScope({ kind: 'short', account: 'Alice', format: 'snaps' }))
      .toBe('short:alice:snaps')
    expect(quickDraftScope({ kind: 'short', account: 'alice', format: 'threads' }))
      .not.toBe(quickDraftScope({ kind: 'short', account: 'alice', format: 'snaps' }))
    expect(quickDraftScope({ kind: 'short', account: 'alice', format: 'snaps' }))
      .not.toBe(quickDraftScope({ kind: 'short', account: 'bob', format: 'snaps' }))
  })

  it('scopes comments by target post or reply and edit mode', () => {
    const root = quickDraftScope({
      kind: 'comment',
      account: 'alice',
      parentAuthor: 'Peak.Snaps',
      parentPermlink: 'Snap-Container-1'
    })
    const reply = quickDraftScope({
      kind: 'comment',
      account: 'alice',
      parentAuthor: 'bob',
      parentPermlink: 'reply-1'
    })
    const edit = quickDraftScope({
      kind: 'comment',
      account: 'alice',
      mode: 'edit',
      author: 'alice',
      permlink: 'comment-1'
    })
    expect(root).toBe('comment:alice:peak.snaps/snap-container-1')
    expect(reply).not.toBe(root)
    expect(edit).toBe('comment:edit:alice:alice/comment-1')
    expect(quickDraftScope({ kind: 'comment', account: 'alice', parentAuthor: 'bob' })).toBe('')
  })

  it('falls back to a guest scope when logged out', () => {
    expect(quickDraftScope({ kind: 'short', account: '', format: 'waves' })).toBe('short:guest:waves')
  })
})

describe('quick draft normalisation', () => {
  it('keeps only the body and timestamp and drops key-like fields', () => {
    const draft = normalizeQuickDraft({
      body: 'hello draft',
      updatedAt: 1700000000000,
      postingKey: '5Jsecret',
      activeKey: '5Ksecret',
      username: 'alice'
    })
    expect(draft).toEqual({ body: 'hello draft', updatedAt: 1700000000000 })
    expect(Object.keys(draft)).toEqual(['body', 'updatedAt'])
  })

  it('drops empty drafts and bounds the body length', () => {
    expect(normalizeQuickDraft({ body: '   ' })).toBeNull()
    expect(normalizeQuickDraft(null)).toBeNull()
    const long = normalizeQuickDraft({ body: 'x'.repeat(MAX_QUICK_DRAFT_CHARS + 50) })
    expect(long.body).toHaveLength(MAX_QUICK_DRAFT_CHARS)
  })

  it('bounds the stored map to the newest drafts', () => {
    const raw = {}
    for (let i = 0; i < MAX_QUICK_DRAFTS + 5; i++) {
      raw['short:alice:format-' + i] = { body: 'draft ' + i, updatedAt: 1000 + i }
    }
    const normalized = normalizeQuickDrafts(raw)
    expect(Object.keys(normalized)).toHaveLength(MAX_QUICK_DRAFTS)
    expect(normalized['short:alice:format-0']).toBeUndefined()
    expect(normalized['short:alice:format-' + (MAX_QUICK_DRAFTS + 4)]).toBeDefined()
  })

  it('repairs corrupt stored maps', () => {
    expect(normalizeQuickDrafts(null)).toEqual({})
    expect(normalizeQuickDrafts('nope')).toEqual({})
    expect(normalizeQuickDrafts({ 'short:alice:snaps': { body: '' } })).toEqual({})
  })
})

describe('quick draft storage', () => {
  it('writes, reads, updates and clears one scoped draft', () => {
    const store = storage()
    const scope = quickDraftScope({ kind: 'short', account: 'alice', format: 'snaps' })
    writeQuickDraft(scope, 'first', { storage: store, now: 100 })
    expect(readQuickDraft(scope, { storage: store })).toEqual({ body: 'first', updatedAt: 100 })

    writeQuickDraft(scope, 'second', { storage: store, now: 200 })
    expect(readQuickDraft(scope, { storage: store }).body).toBe('second')

    clearQuickDraft(scope, { storage: store })
    expect(readQuickDraft(scope, { storage: store })).toBeNull()
    expect(store.getItem(QUICK_DRAFT_STORAGE_KEY)).toBeNull()
  })

  it('removes a draft when its body is cleared', () => {
    const store = storage()
    const scope = quickDraftScope({ kind: 'short', account: 'alice', format: 'snaps' })
    writeQuickDraft(scope, 'keep me', { storage: store, now: 100 })
    expect(writeQuickDraft(scope, '   ', { storage: store, now: 200 })).toBeNull()
    expect(readQuickDraft(scope, { storage: store })).toBeNull()
  })

  it('keeps separate drafts for separate targets and accounts', () => {
    const store = storage()
    const snaps = quickDraftScope({ kind: 'short', account: 'alice', format: 'snaps' })
    const threads = quickDraftScope({ kind: 'short', account: 'alice', format: 'threads' })
    const comment = quickDraftScope({ kind: 'comment', account: 'alice', parentAuthor: 'bob', parentPermlink: 'post-1' })
    writeQuickDraft(snaps, 'snap draft', { storage: store, now: 100 })
    writeQuickDraft(threads, 'thread draft', { storage: store, now: 200 })
    writeQuickDraft(comment, 'comment draft', { storage: store, now: 300 })
    expect(readQuickDraft(snaps, { storage: store }).body).toBe('snap draft')
    expect(readQuickDraft(threads, { storage: store }).body).toBe('thread draft')
    expect(readQuickDraft(comment, { storage: store }).body).toBe('comment draft')

    clearQuickDraft(snaps, { storage: store })
    expect(readQuickDraft(snaps, { storage: store })).toBeNull()
    expect(readQuickDraft(threads, { storage: store }).body).toBe('thread draft')
  })

  it('recovers from corrupt JSON and clears every draft', () => {
    const store = storage({ [QUICK_DRAFT_STORAGE_KEY]: '{broken' })
    expect(readQuickDrafts(store)).toEqual({})
    const scope = quickDraftScope({ kind: 'short', account: 'alice', format: 'snaps' })
    writeQuickDraft(scope, 'draft', { storage: store, now: 100 })
    clearQuickDrafts(store)
    expect(store.getItem(QUICK_DRAFT_STORAGE_KEY)).toBeNull()
  })

  it('never persists key-like fields passed through storage', () => {
    const store = storage({
      [QUICK_DRAFT_STORAGE_KEY]: JSON.stringify({
        'short:alice:snaps': { body: 'text', updatedAt: 10, key: '5Jsecret', postingKey: '5Ksecret' }
      })
    })
    const draft = readQuickDraft('short:alice:snaps', { storage: store })
    expect(draft).toEqual({ body: 'text', updatedAt: 10 })
    expect(Object.keys(draft)).toEqual(['body', 'updatedAt'])

    writeQuickDraft('short:alice:snaps', 'fresh', { storage: store, now: 20 })
    const raw = store.getItem(QUICK_DRAFT_STORAGE_KEY)
    expect(raw).not.toContain('5Jsecret')
    expect(raw).not.toContain('5Ksecret')
    expect(JSON.parse(raw)).toEqual({
      'short:alice:snaps': { body: 'fresh', updatedAt: 20 }
    })
  })
})
