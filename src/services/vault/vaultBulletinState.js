// Vault bulletin resolution, cache and grant lookup.


import { isPlainObject, normalizeAccountName } from 'src/utils/primitives'
import { ignoreError } from 'src/utils/bestEffort'
import { normalizeHostname, resolveBlogHost } from '../blog/blogHost'
import { COMPRESSION_GZIP } from '../compression'
import { fetchAccount as defaultFetchAccount, fetchPostContent } from '../chainData'
import {
  VaultCryptoError,
  decryptPayload,
  openKeyring,
  readerKeyThumbprint,
  sha256Base64Url,
  sha256Hex,
  unwrapRingKey
} from './vaultCrypto'
import {
  buildBulletinSigningPayload,
  buildGrantHeader,
  canonicalJson,
  isGrantValid,
  parseBulletin
} from './vaultGrant'
import { MAX_PARTS, decryptVaultParts } from './vaultPayload'
import {
  BULLETIN_SHARD_ALG_LEGACY,
  BULLETIN_SHARD_ALG_WIDE,
  expandShardEntry,
  parseShard,
  shardHash,
  shardIndexForRkt,
  shardPermlink
} from './vaultBulletin'
import { hive } from '../hive/hive'
import { postingPublicKeys, verifyVaultPayloadForAccount } from './vaultSigning'
import { relayCertificateFromAccount, verifyDelegatedBulletin } from './vaultRelay'


export const DEFAULT_VAULT_CONTAINER = 'banksia-vault'
export const BULLETIN_CACHE_MS = 5 * 60 * 1000

const bulletinCache = new Map()

const HIVE_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
export const PERIOD_RE = /^\d{4}-(?:0[1-9]|1[0-2])$/

export function normalizeBlog (value) {
  const blog = normalizeAccountName(value)
  return HIVE_ACCOUNT_RE.test(blog) ? blog : ''
}

export function normalizeTier (value) {
  const tier = String(value === undefined || value === null ? '' : value).trim()
  return tier || 'member'
}

function cacheKey (blog) {
  return normalizeBlog(blog) || String(blog || '')
}

export async function mapLimit (items, limit, run) {
  const list = Array.isArray(items) ? items : []
  const results = new Array(list.length)
  let cursor = 0
  async function worker () {
    while (cursor < list.length) {
      const index = cursor
      cursor += 1
      results[index] = await run(list[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), list.length) }, worker))
  return results
}

/** Drop the 5-minute bulletin cache for one blog, or for every blog. */
export function clearVaultBulletinCache (blog = null) {
  if (blog === null || blog === undefined) bulletinCache.clear()
  else bulletinCache.delete(cacheKey(blog))
}

async function defaultReplies (blog, container) {
  const replies = await hive.api.callAsync('condenser_api.get_content_replies', [blog, container])
  return Array.isArray(replies) ? replies : []
}

function parsePostBulletin (post, blog, pointer, { allowRelay = false } = {}) {
  if (!post || typeof post !== 'object') return null
  if (!post.author || !post.permlink) return null
  const author = normalizeAccountName(post.author)
  if (pointer && normalizeAccountName(pointer.author) !== blog) return null
  const bulletin = parseBulletin(post.json_metadata)
  if (!bulletin) return null
  if (normalizeBlog(bulletin.blog) !== blog) return null
  if (author === blog) {
    if (normalizeAccountName(bulletin.signer) !== blog) return null
    return {
      bulletin,
      pointer: pointer || { author: post.author, permlink: post.permlink },
      delegated: false
    }
  }
  // A relay-authored comment is accepted only when it is self-consistent and
  // carries a delegation block. The certificate is verified later, before the
  // bulletin is used. Without explicit relay support the old v1 rule applies:
  // only the blog account may author a bulletin.
  if (!allowRelay) return null
  if (!HIVE_ACCOUNT_RE.test(author)) return null
  if (normalizeAccountName(bulletin.signer) !== author) return null
  if (!isPlainObject(bulletin.delegation)) return null
  return {
    bulletin,
    pointer: { author: post.author, permlink: post.permlink },
    delegated: true
  }
}

function newestBulletin (candidates) {
  let best = null
  for (const candidate of candidates) {
    if (!candidate) continue
    if (!best) {
      best = candidate
      continue
    }
    const current = candidate.bulletin
    const previous = best.bulletin
    if (current.period !== previous.period) {
      if (current.period > previous.period) best = candidate
      continue
    }
    if (Number(current.seq) > Number(previous.seq)) best = candidate
  }
  return best
}

function readCache (blog, force) {
  if (force) return undefined
  const entry = bulletinCache.get(cacheKey(blog))
  if (!entry || entry.expires <= Date.now()) return undefined
  return entry.value
}

function writeCache (blog, value) {
  bulletinCache.set(cacheKey(blog), {
    expires: Date.now() + BULLETIN_CACHE_MS,
    value
  })
}

/**
 * Resolve the newest valid bulletin for a blog.
 *
 * The blog's `vault.bulletin` pointer is a hint, not an authority: a queued
 * pointer update can be lost when a later account metadata write carries a
 * stale snapshot. Container replies (`vault-YYYY-MM-N`) are always considered
 * so a newer bulletin still reaches readers when the pointer lags behind.
 * Results are cached for five minutes per blog unless `force` is set.
 *
 * @returns {Promise<{ bulletin: object, pointer: { author: string, permlink: string } }|null>}
 */
export async function resolveBulletin ({
  blog,
  settings = {},
  fetchPost = fetchPostContent,
  fetchReplies = defaultReplies,
  fetchAccount = defaultFetchAccount,
  verify = verifyVaultPayloadForAccount,
  allowRelay = false,
  force = false
} = {}) {
  const name = normalizeBlog(blog)
  if (!name) return null

  const cached = readCache(name, force)
  if (cached !== undefined) return cached

  const container = String(settings && settings.container || DEFAULT_VAULT_CONTAINER).trim().toLowerCase() || DEFAULT_VAULT_CONTAINER
  const pointer = settings && isPlainObject(settings.bulletin) ? settings.bulletin : null

  const candidates = []
  const candidateId = candidate => normalizeAccountName(candidate.pointer && candidate.pointer.author) + '/' +
    String(candidate.pointer && candidate.pointer.permlink || '')
  const isNewer = (candidate, existing) => {
    if (candidate.bulletin.period !== existing.bulletin.period) {
      return candidate.bulletin.period > existing.bulletin.period
    }
    const sequence = Number(candidate.bulletin.seq) - Number(existing.bulletin.seq)
    if (sequence !== 0) return sequence > 0
    // An in-place edit normally bumps seq; if it did not, prefer the later
    // signed issue time over whichever copy happened to be read first.
    return Date.parse(candidate.bulletin.issued || '') > Date.parse(existing.bulletin.issued || '')
  }
  const addCandidate = candidate => {
    if (!candidate) return
    const id = candidateId(candidate)
    // A bulletin comment can be edited in place. The pointer post may come from
    // the post cache while the container reply is fresh (or vice versa); keep
    // the newer version instead of letting whichever was read first win.
    const index = candidates.findIndex(item => candidateId(item) === id)
    if (index !== -1) {
      if (isNewer(candidate, candidates[index])) candidates[index] = candidate
      return
    }
    candidates.push(candidate)
  }

  if (pointer && pointer.author && pointer.permlink) {
    try {
      // `force` must reach the post read too: the pointer can be an edited
      // comment, and a cached copy would otherwise shadow the fresh reply.
      const post = await fetchPost(pointer.author, pointer.permlink, force ? { force: true } : undefined)
      addCandidate(parsePostBulletin(post, name, { author: pointer.author, permlink: pointer.permlink }, { allowRelay }))
    } catch {
      // The container replies below are the fallback.
      ignoreError()
    }
  }

  let replies = []
  try {
    const list = await fetchReplies(name, container)
    if (Array.isArray(list)) replies = list
  } catch {
    // Keep the pointer candidate when the container replies are unavailable.
    ignoreError()
  }
  for (const reply of replies) {
    addCandidate(parsePostBulletin(reply, name, null, { allowRelay }))
  }

  let resolved = null
  if (allowRelay) {
    // Choose the newest candidate whose signature/certificate actually
    // verifies. An invalid higher-sequence relay comment cannot shadow a
    // valid creator or delegated bulletin.
    const ordered = candidates.slice().sort((a, b) => {
      if (a.bulletin.period !== b.bulletin.period) return a.bulletin.period > b.bulletin.period ? -1 : 1
      return Number(b.bulletin.seq) - Number(a.bulletin.seq)
    })
    for (const candidate of ordered) {
      const checked = await verifyBulletin({
        bulletin: candidate.bulletin,
        fetchAccount,
        verify,
        allowDelegation: true
      })
      if (checked.ok) {
        resolved = candidate
        break
      }
    }
  } else {
    resolved = newestBulletin(candidates)
  }

  writeCache(name, resolved)
  return resolved
}

/**
 * Verify a bulletin signature against the signer's Hive posting authority.
 *
 * Beta is self-signed only: a delegated bulletin returns
 * `delegation-unsupported` rather than being trusted.
 *
 * `verify` is injectable for tests and defaults to the real posting-key
 * verifier. It receives the exact canonical payload.
 */
export async function verifyBulletin ({
  bulletin,
  fetchAccount = defaultFetchAccount,
  verify = verifyVaultPayloadForAccount,
  allowDelegation = false,
  now = Date.now()
} = {}) {
  if (!isPlainObject(bulletin)) return { ok: false, reason: 'bulletin' }
  const blog = normalizeBlog(bulletin.blog)
  if (!blog) return { ok: false, reason: 'bulletin' }
  if (!PERIOD_RE.test(String(bulletin.period || ''))) return { ok: false, reason: 'bulletin' }
  if (!isPlainObject(bulletin.keyring)) return { ok: false, reason: 'bulletin' }
  const hasParts = Array.isArray(bulletin.parts) && bulletin.parts.length > 0
  const hasShards = bulletin.v === 2 && Array.isArray(bulletin.shards) && bulletin.shards.length > 0
  if ((!Array.isArray(bulletin.entries) || bulletin.entries.length === 0) && !hasParts && !hasShards) {
    return { ok: false, reason: 'bulletin' }
  }
  if (typeof bulletin.sig !== 'string' || !bulletin.sig.trim()) {
    return { ok: false, reason: 'missing-sig' }
  }
  const delegated = bulletin.delegation !== null && bulletin.delegation !== undefined
  if (delegated && !allowDelegation) {
    return { ok: false, reason: 'delegation-unsupported' }
  }

  const signer = normalizeAccountName(bulletin.signer || blog)
  if (!HIVE_ACCOUNT_RE.test(signer)) return { ok: false, reason: 'bulletin' }

  let account
  let creatorAccount
  if (delegated) {
    if (!isPlainObject(bulletin.delegation)) return { ok: false, reason: 'delegation' }
    try {
      [creatorAccount, account] = await Promise.all([fetchAccount(blog), fetchAccount(signer)])
    } catch {
      creatorAccount = null
      account = null
    }
    if (!creatorAccount || !account) return { ok: false, reason: 'account' }
    const certificate = relayCertificateFromAccount(creatorAccount)
    if (!certificate) return { ok: false, reason: 'delegation' }
    const result = await verifyDelegatedBulletin({
      bulletin,
      certificate,
      certHash: bulletin.delegation.certHash,
      creatorAccount,
      relayAccount: account,
      now,
      verify
    })
    return result.ok ? { ok: true, reason: '' } : { ok: false, reason: result.reason || 'signature' }
  }

  // Self-sovereign v1: the bulletin must be authored and signed by the blog
  // account itself. A non-null delegation is a separate, certificate-gated path.
  if (signer !== blog) return { ok: false, reason: 'signer' }
  try {
    account = await fetchAccount(signer)
  } catch {
    account = null
  }
  if (!account) return { ok: false, reason: 'account' }

  let payload
  try {
    payload = await buildBulletinSigningPayload(bulletin)
  } catch {
    return { ok: false, reason: 'bulletin' }
  }

  const publicKeys = postingPublicKeys(account)
  let ok
  try {
    ok = Boolean(await verify({
      payload,
      signature: bulletin.sig,
      account,
      publicKeys
    }))
  } catch {
    ok = false
  }
  return ok ? { ok: true, reason: '' } : { ok: false, reason: 'signature' }
}

/**
 * The entry wrapped to this reader key for a tier, or null.
 *
 * A reader key may hold a member grant and a higher-tier grant in the same
 * bulletin, so the tier is part of the lookup. Entries default to `member`.
 */
export async function findGrantEntry ({ bulletin, readerPublicKey, tier = 'member' } = {}) {
  if (!bulletin || !Array.isArray(bulletin.entries)) return null
  let rkt
  try {
    rkt = await readerKeyThumbprint(readerPublicKey)
  } catch {
    return null
  }
  const wantedTier = normalizeTier(tier)
  return bulletin.entries.find(entry =>
    entry &&
    typeof entry.rkt === 'string' &&
    entry.rkt.toLowerCase() === rkt &&
    normalizeTier(entry.tier) === wantedTier
  ) || null
}

/**
 * The first entry wrapped to this reader key, regardless of tier.
 *
 * Rotation checks whether the creator has issued the new device key before
 * promoting it. A reader can be on a named tier, so a member-only lookup would
 * give a false negative.
 */
export async function findAnyGrantEntry ({ bulletin, readerPublicKey } = {}) {
  if (!bulletin || !Array.isArray(bulletin.entries)) return null
  let rkt
  try {
    rkt = await readerKeyThumbprint(readerPublicKey)
  } catch {
    return null
  }
  return bulletin.entries.find(entry =>
    entry && typeof entry.rkt === 'string' && entry.rkt.toLowerCase() === rkt
  ) || null
}
