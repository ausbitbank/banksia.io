// Obsolete Vault comment cleanup.
//
// Bulletins are append-only by design, so a busy blog accumulates one manifest
// per issuance plus old shard/part comments. Those comments stay in the
// container thread after a newer signed bulletin supersedes them. This module
// identifies the ones that are safe to delete:
//
// - same blog and period only (old-period bulletins stay for the archive);
// - authored by the signer we are about to delete with;
// - not the current manifest or a current part/shard;
// - no replies and no votes, because Hive refuses or weakens those deletes;
// - optionally older than a grace window, so a reader cache cannot race it.
//
// It is deliberately pure. The dashboard and relay own the signing and queue.

import { shardPermlink } from './vaultBulletin'

const PERIOD_RE = /^\d{4}-(?:0[1-9]|1[0-2])$/
const PERMLINK_RE = /^[a-z0-9][a-z0-9._-]{0,255}$/

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function isPlainObject (value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function parseMetadata (reply) {
  let root = reply && reply.json_metadata
  if (typeof root === 'string') {
    try {
      root = JSON.parse(root)
    } catch {
      return null
    }
  }
  return isPlainObject(root) ? root : null
}

function voteCount (reply) {
  if (Array.isArray(reply && reply.active_votes)) return reply.active_votes.length
  return Math.max(0, Number(reply && reply.net_votes) || 0)
}

function createdMs (reply) {
  const text = String(reply && (reply.created || reply.last_update) || '').trim()
  if (!text) return 0
  // Hive returns zone-less UTC timestamps. Without the explicit Z, Date.parse
  // applies the host timezone and shifts the cleanup grace window.
  const value = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(value) ? value : 0
}

/**
 * Plan safe deletions for one blog, period and signer.
 *
 * @returns {{ deletions: Array<{author: string, permlink: string, kind: string, reason: string}>, counts: Record<string, number>, current: object }}
 */
export function planVaultCleanup ({
  replies,
  current,
  currentPermlink = '',
  blog,
  period,
  signer,
  keepPermlinks = [],
  minAgeMs = 0,
  now = Date.now()
} = {}) {
  const owner = normalizeAccount(blog)
  const deleter = normalizeAccount(signer)
  const activePeriod = String(period || '').trim()
  const currentSeq = Number(current && current.seq)
  if (!owner || !deleter || !PERIOD_RE.test(activePeriod) ||
    !Number.isInteger(currentSeq) || currentSeq < 1) {
    return { deletions: [], counts: {}, current: null }
  }

  const currentManifest = String(currentPermlink || '').trim().toLowerCase()
  const currentParts = new Set(
    (Array.isArray(current && current.parts) ? current.parts : [])
      .map(value => String(value || '').trim().toLowerCase())
      .filter(Boolean)
  )
  const currentShards = new Set()
  if (current && current.v === 2 && Array.isArray(current.shards)) {
    for (const descriptor of current.shards) {
      if (!Array.isArray(descriptor)) continue
      const permlink = shardPermlink(activePeriod, descriptor[0], descriptor[1])
      if (permlink) currentShards.add(permlink)
    }
  }
  const keep = new Set(
    [...keepPermlinks, currentManifest]
      .map(value => String(value || '').trim().toLowerCase())
      .filter(Boolean)
  )

  const cutoff = Number.isFinite(Number(minAgeMs)) && Number(minAgeMs) > 0
    ? Number(now) - Number(minAgeMs)
    : 0
  const deletions = []
  const seen = new Set()
  const push = (reply, kind, reason) => {
    const permlink = String(reply.permlink || '').trim().toLowerCase()
    if (!permlink || seen.has(permlink)) return
    seen.add(permlink)
    deletions.push({ author: deleter, permlink, kind, reason })
  }

  for (const reply of Array.isArray(replies) ? replies : []) {
    if (!isPlainObject(reply)) continue
    if (normalizeAccount(reply.author) !== deleter) continue
    const permlink = String(reply.permlink || '').trim().toLowerCase()
    if (!PERMLINK_RE.test(permlink)) continue
    if (reply.deleted === true) continue
    if (keep.has(permlink)) continue
    if (currentParts.has(permlink) || currentShards.has(permlink)) continue
    if (Number(reply.children) > 0) continue
    if (voteCount(reply) > 0) continue
    if (cutoff > 0) {
      const created = createdMs(reply)
      if (!created || created > cutoff) continue
    }

    const meta = parseMetadata(reply)
    if (!meta) continue

    const bulletin = meta.banksia_vault_bulletin
    if (isPlainObject(bulletin) && normalizeAccount(bulletin.blog) === owner) {
      if (String(bulletin.period || '') !== activePeriod) continue
      const seq = Number(bulletin.seq)
      if (Number.isInteger(seq) && seq < currentSeq) {
        push(reply, 'bulletin', 'older bulletin sequence')
      }
      continue
    }

    const part = meta.banksia_vault_bulletin_part
    if (isPlainObject(part) && normalizeAccount(part.blog) === owner) {
      if (String(part.period || '') !== activePeriod) continue
      const seq = Number(part.seq)
      if (Number.isInteger(seq) && seq < currentSeq) {
        push(reply, 'part', 'older bulletin part')
      }
      continue
    }

    const shard = meta.banksia_vault_shard
    if (isPlainObject(shard) && normalizeAccount(shard.blog) === owner) {
      if (String(shard.period || '') !== activePeriod) continue
      push(reply, 'shard', 'unreferenced shard revision')
    }
  }

  const order = { bulletin: 0, shard: 1, part: 2 }
  deletions.sort((left, right) => {
    return (order[left.kind] - order[right.kind]) || left.permlink.localeCompare(right.permlink)
  })
  const counts = deletions.reduce((out, item) => {
    out[item.kind] = (out[item.kind] || 0) + 1
    return out
  }, {})

  return {
    deletions,
    counts,
    current: {
      permlink: currentManifest,
      seq: currentSeq,
      parts: currentParts.size,
      shards: currentShards.size
    }
  }
}
