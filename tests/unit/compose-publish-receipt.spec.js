import { describe, expect, it } from 'vitest'
import {
  actionSignature,
  canPruneReceiptDraft,
  correlatePublishReceipt,
  createPublishReceipt,
  findQueueEntry,
  makeReceiptKey,
  readPublishReceipts,
  receiptCanRequeue,
  receiptCanRestore,
  receiptCanRetryInQueue,
  removePublishReceipt,
  restoreDraftFromReceipt,
  savePublishReceipt,
  writeOwnerPublishReceipts
} from '../../src/services/publishReceipt'
import { createDraft, normalizeDraft } from '../../src/services/drafts'

const mainAction = ['alice', 'posting', ['comment', { author: 'alice', permlink: 'post', body: 'Body' }]]
const companionAction = ['alice', 'posting', ['comment', { author: 'alice', permlink: 'companion', body: 'Paid' }]]

function memoryStorage () {
  const map = new Map()
  return {
    map,
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, value) },
    removeItem (key) { map.delete(key) }
  }
}

function queuedDraft (overrides = {}) {
  return createDraft({
    owner: 'alice',
    title: 'Queued title',
    body: 'Queued body',
    tags: ['Hive', 'writing'],
    ...overrides
  }, 1000)
}

function entryFor (action, addedAt, status = 'pending', error = '') {
  return { action, meta: { addedAt, status, error } }
}

describe('publish receipts', () => {
  it('fingerprints actions and finds the exact queued entry', () => {
    expect(actionSignature(mainAction)).toBe(actionSignature([...mainAction]))
    expect(actionSignature(mainAction)).not.toBe(actionSignature(companionAction))
    const entries = [
      entryFor(companionAction, 6000),
      entryFor(mainAction, 5000)
    ]
    expect(findQueueEntry(entries, makeReceiptKey(mainAction, 5000))).toEqual({ index: 1, entry: entries[1] })
    expect(findQueueEntry(entries, makeReceiptKey(mainAction, 5001))).toEqual({ index: -1, entry: null })
  })

  it('records the queued draft snapshot with editing metadata', () => {
    const draft = queuedDraft({
      editing: { author: 'alice', permlink: 'old-post', parentAuthor: '', parentPermlink: 'hive-1' }
    })
    const receipt = createPublishReceipt({
      owner: 'Alice',
      draft,
      action: mainAction,
      queuedAt: 5000,
      companions: [{ action: companionAction, queuedAt: 5001 }],
      permlink: 'post',
      url: 'https://banksia.io/@alice/post'
    })
    expect(receipt).toMatchObject({
      owner: 'alice',
      draftId: draft.id,
      draftOwner: 'alice',
      queuedAt: 5000,
      status: 'queued',
      permlink: 'post',
      url: 'https://banksia.io/@alice/post'
    })
    expect(receipt.draftSnapshot.tags).toEqual(['hive', 'writing'])
    expect(receipt.companionKeys).toHaveLength(1)
    expect(receipt.editing).toMatchObject({ permlink: 'old-post' })
    const restored = restoreDraftFromReceipt(receipt)
    expect(restored).toMatchObject({ id: draft.id, owner: 'alice', title: 'Queued title', body: 'Queued body' })
    expect(restored.editing).toMatchObject({ permlink: 'old-post' })
  })

  it('correlates queued, sending, sent, failed and cancelled states', () => {
    const draft = queuedDraft()
    const receipt = createPublishReceipt({ owner: 'alice', draft, action: mainAction, queuedAt: 5000 })

    expect(correlatePublishReceipt(receipt, [entryFor(mainAction, 5000, 'pending')])).toMatchObject({
      status: 'queued', queueFound: true, error: ''
    })
    expect(correlatePublishReceipt(receipt, [entryFor(mainAction, 5000, 'broadcasting')]))
      .toMatchObject({ status: 'sending', queueFound: true })
    expect(correlatePublishReceipt(receipt, [entryFor(mainAction, 5000, 'sent')]))
      .toMatchObject({ status: 'sent', queueFound: true })
    expect(correlatePublishReceipt(receipt, [entryFor(mainAction, 5000, 'failed', 'User rejected')]))
      .toMatchObject({ status: 'failed', queueFound: true, error: 'User rejected' })

    // A sent receipt stays sent after the completed queue entry is cleared.
    const sent = { ...receipt, status: 'sent' }
    expect(correlatePublishReceipt(sent, [])).toMatchObject({ status: 'sent', queueFound: false })
    // An unsent action that disappeared was cancelled before signing.
    expect(correlatePublishReceipt(receipt, [])).toMatchObject({ status: 'cancelled', queueFound: false })
    const cancelRetry = correlatePublishReceipt(receipt, [])
    expect(receiptCanRestore(cancelRetry)).toBe(true)
    expect(receiptCanRequeue(cancelRetry)).toBe(true)
    expect(receiptCanRetryInQueue(cancelRetry)).toBe(false)
    const failedEntry = correlatePublishReceipt(receipt, [entryFor(mainAction, 5000, 'failed', 'Offline')])
    expect(receiptCanRestore(failedEntry)).toBe(true)
    expect(receiptCanRequeue(failedEntry)).toBe(false)
    expect(receiptCanRetryInQueue(failedEntry)).toBe(true)
  })

  it('reports companion status alongside the main action', () => {
    const draft = queuedDraft()
    const receipt = createPublishReceipt({
      owner: 'alice',
      draft,
      action: mainAction,
      queuedAt: 5000,
      companions: [{ action: companionAction, queuedAt: 5001 }]
    })
    const correlated = correlatePublishReceipt(receipt, [
      entryFor(mainAction, 5000, 'sent'),
      entryFor(companionAction, 5001, 'failed', 'Companion failed')
    ])
    expect(correlated.status).toBe('sent')
    expect(correlated.companions).toEqual([
      expect.objectContaining({ found: true, status: 'failed', error: 'Companion failed' })
    ])
  })

  it('prunes only a sent receipt whose stored draft still matches', () => {
    const draft = queuedDraft()
    const receipt = createPublishReceipt({ owner: 'alice', draft, action: mainAction, queuedAt: 5000 })
    const stored = normalizeDraft({ ...draft, updatedAt: 2000 }, 2000)
    const sent = { ...receipt, status: 'sent' }
    expect(canPruneReceiptDraft(sent, stored)).toBe(true)
    expect(canPruneReceiptDraft({ ...sent, status: 'queued' }, stored)).toBe(false)
    expect(canPruneReceiptDraft({ ...sent, prunedAt: 1 }, stored)).toBe(false)
    expect(canPruneReceiptDraft(sent, { ...stored, id: 'other-draft' })).toBe(false)
    expect(canPruneReceiptDraft(sent, { ...stored, body: 'Edited after queueing' })).toBe(false)
  })

  it('persists receipts per owner and keeps other accounts intact', () => {
    const storage = memoryStorage()
    const aliceDraft = queuedDraft()
    const bobDraft = queuedDraft({ owner: 'bob', title: 'Bob post' })
    const alice = createPublishReceipt({ owner: 'alice', draft: aliceDraft, action: mainAction, queuedAt: 5000 })
    const bob = createPublishReceipt({ owner: 'bob', draft: bobDraft, action: companionAction, queuedAt: 5002 })

    expect(savePublishReceipt(storage, alice)).toBe(true)
    expect(savePublishReceipt(storage, bob)).toBe(true)
    expect(readPublishReceipts(storage, 'alice').map(item => item.id)).toEqual([alice.id])
    expect(readPublishReceipts(storage, 'Bob').map(item => item.id)).toEqual([bob.id])

    writeOwnerPublishReceipts(storage, 'alice', [])
    expect(readPublishReceipts(storage, 'alice')).toEqual([])
    expect(readPublishReceipts(storage, 'bob').map(item => item.id)).toEqual([bob.id])

    savePublishReceipt(storage, alice)
    expect(removePublishReceipt(storage, alice.id, 'bob')).toBe(true)
    expect(readPublishReceipts(storage, 'alice')).toHaveLength(1)
    removePublishReceipt(storage, alice.id, 'alice')
    expect(readPublishReceipts(storage, 'alice')).toEqual([])
  })
})
