// Queue-aware publish receipts for the composer.
//
// A receipt correlates the queued signing action with the local draft snapshot
// that produced it. It is stored locally (never on chain) so a reload can
// still show queued/sent/failed status and recover the draft if signing was
// cancelled or failed. The draft is only pruned after its action is sent and
// the stored draft still matches the queued snapshot.

import { readStoredJson, storageSetJson } from 'src/utils/storage'

import { draftContentSnapshot, normalizeDraft, sameDraftContent } from './drafts'
import { t } from '../i18n'

export const PUBLISH_RECEIPTS_KEY = 'composePublishReceipts'
export const PUBLISH_RECEIPT_VERSION = 1
export const MAX_PUBLISH_RECEIPTS = 12
export const MAX_PUBLISH_RECEIPTS_TOTAL = 36

export const RECEIPT_STATUS = {
  QUEUED: 'queued',
  SENDING: 'sending',
  SENT: 'sent',
  FAILED: 'failed',
  CANCELLED: 'cancelled'
}

export const RECEIPT_STATUS_LABELS = {
  get queued () { return t('publishReceipt.status.queued') },
  get sending () { return t('queue.status.sending') },
  get sent () { return t('queue.status.sent') },
  get failed () { return t('queue.status.failed') },
  get cancelled () { return t('publishReceipt.status.cancelled') }
}

function normalizeOwner (value) {
  return String(value || '').trim().toLowerCase()
}

function clean (value, max = 2000) {
  return String(value || '').slice(0, max)
}

/** Small deterministic fingerprint used to correlate a stored receipt. */
export function actionSignature (action) {
  let text
  try {
    text = JSON.stringify(action || null)
  } catch {
    text = String(action || '')
  }
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0') + ':' + text.length
}

export function makeReceiptKey (action, queuedAt) {
  const at = Number(queuedAt)
  return {
    signature: actionSignature(action),
    addedAt: Number.isFinite(at) && at > 0 ? at : 0
  }
}

function normalizeReceiptKey (raw) {
  if (!raw || typeof raw !== 'object') return null
  const signature = clean(raw.signature, 40)
  const addedAt = Number(raw.addedAt)
  if (!signature || !Number.isFinite(addedAt) || addedAt <= 0) return null
  return { signature, addedAt }
}

function normalizeReceipt (raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = clean(raw.id, 160)
  const draftId = clean(raw.draftId, 80)
  const actionKey = normalizeReceiptKey(raw.actionKey)
  if (!id || !draftId || !actionKey) return null
  const status = Object.values(RECEIPT_STATUS).includes(raw.status)
    ? raw.status
    : RECEIPT_STATUS.QUEUED
  return {
    id,
    owner: normalizeOwner(raw.owner),
    draftId,
    draftOwner: raw.draftOwner ? normalizeOwner(raw.draftOwner) : null,
    editing: raw.editing && typeof raw.editing === 'object' ? raw.editing : null,
    draftSnapshot: raw.draftSnapshot && typeof raw.draftSnapshot === 'object' ? raw.draftSnapshot : null,
    actionKey,
    companionKeys: (Array.isArray(raw.companionKeys) ? raw.companionKeys : [])
      .map(normalizeReceiptKey)
      .filter(Boolean),
    permlink: clean(raw.permlink, 255),
    url: clean(raw.url, 2000),
    queuedAt: Number(raw.queuedAt) > 0 ? Number(raw.queuedAt) : actionKey.addedAt,
    status,
    error: clean(raw.error, 500),
    queueStatus: clean(raw.queueStatus, 30),
    queueFound: raw.queueFound === true,
    prunedAt: Number(raw.prunedAt) > 0 ? Number(raw.prunedAt) : null,
    updatedAt: Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : Date.now()
  }
}

export function readAllPublishReceipts (storage) {
  const parsed = readStoredJson(storage, PUBLISH_RECEIPTS_KEY, null)
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.receipts) ? parsed.receipts : []
  const seen = new Set()
  const receipts = []
  for (const raw of list) {
    const receipt = normalizeReceipt(raw)
    if (!receipt || seen.has(receipt.id)) continue
    seen.add(receipt.id)
    receipts.push(receipt)
  }
  return receipts.sort((a, b) => b.queuedAt - a.queuedAt).slice(0, MAX_PUBLISH_RECEIPTS_TOTAL)
}

/** Receipts for one owner (normalised lower-case), newest first. */
export function readPublishReceipts (storage, owner = null) {
  const wanted = owner === null || owner === undefined ? null : normalizeOwner(owner)
  return readAllPublishReceipts(storage)
    .filter(receipt => wanted === null || receipt.owner === wanted)
    .sort((a, b) => b.queuedAt - a.queuedAt)
    .slice(0, MAX_PUBLISH_RECEIPTS)
}

/** Replace the whole stored receipt list. Returns false when storage fails. */
export function writePublishReceipts (storage, receipts) {
  const normalized = (Array.isArray(receipts) ? receipts : [])
    .map(normalizeReceipt)
    .filter(Boolean)
    .sort((a, b) => b.queuedAt - a.queuedAt)
  const seen = new Set()
  const perOwner = new Map()
  const total = []
  for (const receipt of normalized) {
    if (seen.has(receipt.id)) continue
    seen.add(receipt.id)
    const count = perOwner.get(receipt.owner) || 0
    if (count >= MAX_PUBLISH_RECEIPTS) continue
    perOwner.set(receipt.owner, count + 1)
    total.push(receipt)
    if (total.length >= MAX_PUBLISH_RECEIPTS_TOTAL) break
  }
  return storageSetJson(storage, PUBLISH_RECEIPTS_KEY, {
    version: PUBLISH_RECEIPT_VERSION,
    receipts: total
  })
}

/** Replace only one owner's receipts, preserving other accounts' records. */
export function writeOwnerPublishReceipts (storage, owner, receipts) {
  const wanted = normalizeOwner(owner)
  const others = readAllPublishReceipts(storage).filter(receipt => receipt.owner !== wanted)
  const own = (Array.isArray(receipts) ? receipts : [])
    .map(normalizeReceipt)
    .filter(receipt => receipt && receipt.owner === wanted)
  return writePublishReceipts(storage, [...others, ...own])
}

export function savePublishReceipt (storage, receipt) {
  const normalized = normalizeReceipt(receipt)
  if (!normalized) return false
  const all = readAllPublishReceipts(storage)
  const index = all.findIndex(item => item.id === normalized.id)
  if (index >= 0) all[index] = normalized
  else all.unshift(normalized)
  return writePublishReceipts(storage, all)
}

export function removePublishReceipt (storage, id, owner = null) {
  const wanted = owner === null || owner === undefined ? null : normalizeOwner(owner)
  const all = readAllPublishReceipts(storage)
  const next = all.filter(receipt => !(receipt.id === id && (wanted === null || receipt.owner === wanted)))
  if (next.length === all.length) return true
  return writePublishReceipts(storage, next)
}

/**
 * Create a receipt correlated to the just-queued action. `queuedAt` is the
 * queue entry's `meta.addedAt`; `companions` carries optional companion keys.
 */
export function createPublishReceipt ({
  owner = '',
  draft,
  action,
  queuedAt,
  companions = [],
  permlink = '',
  url = '',
  now = Date.now()
} = {}) {
  const source = normalizeDraft(draft || {})
  if (!source.id || !action) return null
  const main = makeReceiptKey(action, queuedAt)
  const companionKeys = (Array.isArray(companions) ? companions : [])
    .map(companion => {
      if (!companion || !companion.action) return null
      return makeReceiptKey(companion.action, companion.queuedAt)
    })
    .filter(Boolean)
  return normalizeReceipt({
    id: 'receipt-' + source.id + '-' + main.addedAt + '-' + main.signature,
    owner: normalizeOwner(owner || source.owner),
    draftId: source.id,
    draftOwner: source.owner || null,
    editing: source.editing || null,
    draftSnapshot: draftContentSnapshot(source),
    actionKey: main,
    companionKeys,
    permlink,
    url,
    queuedAt: main.addedAt || now,
    status: RECEIPT_STATUS.QUEUED,
    error: '',
    queueStatus: '',
    queueFound: true,
    updatedAt: now
  })
}

/** Find the queue entry matching a stored key (signature + addedAt). */
export function findQueueEntry (queueEntries, key) {
  const list = Array.isArray(queueEntries) ? queueEntries : []
  if (!key) return { index: -1, entry: null }
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const entry = list[index]
    if (!entry || !entry.action) continue
    if (actionSignature(entry.action) !== key.signature) continue
    if (Number(entry.meta?.addedAt) !== Number(key.addedAt)) continue
    return { index, entry }
  }
  return { index: -1, entry: null }
}

function queueStatusToReceiptStatus (status) {
  switch (String(status || '')) {
    case 'pending': return RECEIPT_STATUS.QUEUED
    case 'broadcasting': return RECEIPT_STATUS.SENDING
    case 'sent': return RECEIPT_STATUS.SENT
    case 'failed': return RECEIPT_STATUS.FAILED
    default: return RECEIPT_STATUS.QUEUED
  }
}

/**
 * Reconcile a stored receipt against the current queue entries. Once a
 * receipt has reached `sent`, a later cleared queue never downgrades it.
 */
export function correlatePublishReceipt (receipt, queueEntries) {
  if (!receipt) return null
  const current = normalizeReceipt(receipt)
  if (!current) return null
  const list = Array.isArray(queueEntries) ? queueEntries : []
  const main = findQueueEntry(list, current.actionKey)
  let status
  let error = ''
  let queueStatus = ''
  let queueFound = false
  if (main.entry) {
    queueFound = true
    queueStatus = String(main.entry.meta?.status || '')
    status = queueStatusToReceiptStatus(queueStatus)
    error = status === RECEIPT_STATUS.FAILED ? String(main.entry.meta?.error || 'The signing action failed.') : ''
  } else if (current.status === RECEIPT_STATUS.SENT) {
    status = RECEIPT_STATUS.SENT
  } else if (current.status === RECEIPT_STATUS.CANCELLED) {
    status = RECEIPT_STATUS.CANCELLED
    error = current.error || 'The action was removed from the signing queue before it was sent.'
  } else {
    status = RECEIPT_STATUS.CANCELLED
    error = 'The action is no longer in the signing queue. Re-queue it to try again.'
  }

  const companions = current.companionKeys.map(key => {
    const match = findQueueEntry(list, key)
    if (!match.entry) {
      return {
        found: false,
        index: -1,
        status: current.status === RECEIPT_STATUS.SENT ? RECEIPT_STATUS.SENT : RECEIPT_STATUS.CANCELLED,
        error: ''
      }
    }
    const companionStatus = queueStatusToReceiptStatus(match.entry.meta?.status)
    return {
      found: true,
      index: match.index,
      status: companionStatus,
      error: companionStatus === RECEIPT_STATUS.FAILED ? String(match.entry.meta?.error || '') : ''
    }
  })

  return {
    ...current,
    status,
    error,
    queueStatus,
    queueFound,
    queueIndex: main.index,
    companions
  }
}

/** True when the queued draft can be pruned after a successful send. */
export function canPruneReceiptDraft (receipt, draft) {
  if (!receipt || !draft) return false
  if (receipt.status !== RECEIPT_STATUS.SENT) return false
  if (receipt.prunedAt) return false
  if (draft.id !== receipt.draftId) return false
  if (!receipt.draftSnapshot) return false
  return sameDraftContent(receipt.draftSnapshot, draft)
}

/** Draft input that restores the exact queued draft (same id and edit marker). */
export function restoreDraftFromReceipt (receipt) {
  if (!receipt || !receipt.draftSnapshot) return null
  return normalizeDraft({
    ...receipt.draftSnapshot,
    id: receipt.draftId,
    owner: receipt.draftOwner || receipt.owner || null,
    editing: receipt.editing || null
  })
}

export function receiptStatusLabel (status) {
  return RECEIPT_STATUS_LABELS[status] || RECEIPT_STATUS_LABELS.queued
}

/** Receipts can be restored/re-queued only after failure or cancellation. */
export function receiptCanRestore (receipt) {
  return Boolean(receipt) &&
    (receipt.status === RECEIPT_STATUS.FAILED || receipt.status === RECEIPT_STATUS.CANCELLED)
}

export function receiptCanRequeue (receipt) {
  return receiptCanRestore(receipt) && !receipt.queueFound
}

export function receiptCanRetryInQueue (receipt) {
  return Boolean(receipt) &&
    receipt.status === RECEIPT_STATUS.FAILED &&
    receipt.queueFound === true
}
