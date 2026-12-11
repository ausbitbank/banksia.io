// Vault status, watermark and auto-unlock helpers.


import { isPlainObject, normalizeAccountName } from 'src/utils/primitives'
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

import { loadVaultParts } from './vaultGrantUnlock'
import { vaultStatusMessage } from './vaultStatusText'
import { PERIOD_RE, findAnyGrantEntry, mapLimit, normalizeBlog, resolveBulletin, verifyBulletin } from './vaultBulletinState'

export async function loadBulletinParts ({
  bulletin,
  fetchPost = fetchPostContent
} = {}) {
  if (!isPlainObject(bulletin)) return null
  if (!Array.isArray(bulletin.parts) || bulletin.parts.length === 0) return bulletin
  const blog = normalizeBlog(bulletin.blog)
  if (!blog) return null
  // A delegated relay authors the manifest and its parts; a self-signed
  // creator bulletin authors both under the blog account. Fetch from the
  // signer so relay parts are not rejected as the wrong author.
  const partAuthor = normalizeBlog(bulletin.signer) || blog
  const entries = []
  for (let index = 0; index < bulletin.parts.length; index++) {
    const descriptor = bulletin.parts[index]
    if (!isPlainObject(descriptor) || typeof descriptor.permlink !== 'string') return null
    let post
    try {
      post = await fetchPost(partAuthor, descriptor.permlink)
    } catch {
      return null
    }
    if (!post || String(post.author || '').toLowerCase() !== partAuthor) return null
    let root = post.json_metadata
    if (typeof root === 'string') {
      try { root = JSON.parse(root) } catch { return null }
    }
    if (!isPlainObject(root)) return null
    const part = isPlainObject(root.banksia_vault_bulletin_part) ? root.banksia_vault_bulletin_part : root
    if (!isPlainObject(part)) return null
    if (part.v !== 1 || normalizeBlog(part.blog) !== blog) return null
    if (part.period !== bulletin.period || Number(part.seq) !== Number(bulletin.seq)) return null
    if (Number(part.part) !== index + 1 || Number(part.parts) !== bulletin.parts.length) return null
    if (!Array.isArray(part.entries)) return null
    const actual = 'sha256:' + await sha256Hex(canonicalJson(part))
    if (actual !== descriptor.hash) return null
    entries.push(...part.entries)
  }
  return { ...bulletin, entries }
}

/**
 * Load the grant entries for a v1 part bulletin or a v2 sharded bulletin.
 *
 * With a reader thumbprint and `all: false`, a v2 bulletin fetches only the
 * shard that can contain that reader. The creator dashboard passes `all: true`
 * to merge every shard for display and comparison.
 *
 * Every shard is content-hashed by the signed manifest before any entry is
 * used. Returns null on a missing, wrong-author or tampered shard.
 */
export async function loadBulletinEntries ({
  bulletin,
  readerRkt = '',
  readerRkts = [],
  all = false,
  fetchPost = fetchPostContent
} = {}) {
  if (!isPlainObject(bulletin)) return null
  if (bulletin.v !== 2) {
    const merged = await loadBulletinParts({ bulletin, fetchPost })
    if (!merged) return null
    return { ...merged, entries: Array.isArray(merged.entries) ? merged.entries : [], shards: [] }
  }

  const blog = normalizeBlog(bulletin.blog)
  const shardAuthor = normalizeBlog(bulletin.signer || blog)
  const period = String(bulletin.period || '')
  const count = Number(bulletin.shardCount)
  if (!blog || !shardAuthor || !PERIOD_RE.test(period) || !Number.isInteger(count) || count < 1) return null
  if (!Array.isArray(bulletin.shards)) return null

  const rkts = Array.isArray(readerRkts) && readerRkts.length
    ? readerRkts
    : (readerRkt ? [readerRkt] : [])
  const shardAlg = Number(bulletin.shardAlg) === BULLETIN_SHARD_ALG_WIDE
    ? BULLETIN_SHARD_ALG_WIDE
    : BULLETIN_SHARD_ALG_LEGACY
  const indexes = new Set(
    rkts.map(rkt => shardIndexForRkt(rkt, count, shardAlg)).filter(index => index >= 0)
  )
  const wanted = all
    ? bulletin.shards
    : bulletin.shards.filter(descriptor => indexes.has(descriptor[0]))
  const fetched = await mapLimit(wanted, 6, async descriptor => {
    const index = Number(descriptor[0])
    const rev = Number(descriptor[1])
    const hash = descriptor[2]
    const permlink = shardPermlink(period, index, rev)
    if (!permlink) return null
    let post
    try {
      post = await fetchPost(shardAuthor, permlink)
    } catch {
      return null
    }
    if (!post) return null
    if (String(post.author || '').toLowerCase() !== shardAuthor) return null
    const shard = parseShard(post.json_metadata)
    if (!shard) return null
    if (shard.blog !== blog || shard.period !== period || shard.shard !== index || shard.rev !== rev) return null
    if (await shardHash(shard) !== hash) return null
    const expanded = shard.entries.map(expandShardEntry)
    if (expanded.some(entry => !entry)) return null
    return { index, rev, hash, permlink, entries: shard.entries, expanded }
  })
  if (fetched.some(item => !item)) return null
  const shards = fetched
  const entries = fetched.flatMap(shard => shard.expanded)
  return { ...bulletin, entries, shards }
}

/** Visible watermark for unlocked content: `Licensed to @reader · YYYY-MM`. */export function watermarkLabel (account, period) {
  const name = normalizeAccountName(account)
  const label = name ? 'Licensed to @' + name : 'Licensed to member'
  return period ? label + ' · ' + String(period) : label
}

/**
 * Append the watermark to the rendered Markdown source without parsing or
 * rewriting the author's HTML.
 */
export function watermarkText (plaintext, label) {
  const text = typeof plaintext === 'string' ? plaintext : ''
  const watermark = typeof label === 'string' ? label.trim() : ''
  if (!watermark) return text
  const safe = watermark
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  return text + '\n\n<p class="banksia-watermark">' + safe + '</p>'
}

/**
 * The exact, safe UI copy for a failure. No plaintext, error details, stack
 * traces or account data beyond what the reader already knows.
 */


/**
 * True when the current host is read-only for Vault and must deep-link to the
 * apex.
 *
 * Blog hosts (`<account>.banksia.io`, `<account>.localhost`) and custom domains
 * never hold a reader key or sign a device registration. Decryption belongs to
 * the apex, where the reader's key and Hive session already live.
 */
export function requiresApex (blogHost = null) {
  const raw = blogHost !== null && blogHost !== undefined
    ? blogHost
    : (typeof window !== 'undefined' && window.location ? window.location.hostname : '')
  const host = normalizeHostname(raw)
  if (!host) return false
  const resolved = resolveBlogHost(host)
  if (resolved.mode === 'blog' || resolved.mode === 'unsupported') return true
  // Unknown hosts are custom domains; only the known apex aliases are read-write.
  return resolved.reason === 'unknown-host'
}

/**
 * Whether a stored reader key may auto-unlock a post for this visitor.
 *
 * Keys are scoped per origin and Hive account, but a shared browser must still
 * not keep a member's content open after they log out. Auto-unlock therefore
 * requires a signed-in reader account, and if the key records its owner the
 * accounts must match. A logged-out reader can still use the explicit
 * "Restore access" action, which is a deliberate local request.
 */
export function mayAutoUnlock ({ readerAccount = '', keyAccount = '' } = {}) {
  const reader = normalizeAccountName(readerAccount)
  if (!reader) return false
  const owner = normalizeAccountName(keyAccount)
  if (owner && owner !== reader) return false
  return true
}

/**
 * Resolve and verify the current bulletin, then check whether it contains any
 * grant wrapped to this reader key.
 *
 * Used by the device-rotation UI before it promotes a pending key. A missing
 * grant is a normal "not issued yet" state, not an error.
 */
export async function hasGrantForReaderKey ({
  blog,
  readerPublicKey,
  settings = {},
  force = true,
  allowRelay = true,
  fetchAccount = defaultFetchAccount,
  verify = verifyVaultPayloadForAccount,
  resolve = resolveBulletin,
  checkSignature = verifyBulletin,
  loadEntries = loadBulletinEntries,
  findEntry = findAnyGrantEntry
} = {}) {
  const name = normalizeBlog(blog)
  if (!name || !readerPublicKey) return { ok: false, reason: 'input' }
  const resolved = await resolve({ blog: name, settings, force, allowRelay, fetchAccount })
  if (!resolved || !resolved.bulletin) return { ok: false, reason: 'bulletin' }
  const verified = await checkSignature({
    bulletin: resolved.bulletin,
    allowDelegation: allowRelay,
    fetchAccount,
    verify
  })
  if (!verified.ok) return { ok: false, reason: verified.reason || 'signature' }
  let rkt
  try {
    rkt = await readerKeyThumbprint(readerPublicKey)
  } catch {
    return { ok: false, reason: 'key' }
  }
  const merged = await loadEntries({
    bulletin: resolved.bulletin,
    readerRkt: rkt
  })
  if (!merged) return { ok: false, reason: 'bulletin' }
  const entry = await findEntry({ bulletin: merged, readerPublicKey })
  if (!entry) return { ok: false, reason: 'no-grant', bulletin: merged }
  if (!isGrantValid(entry)) return { ok: false, reason: 'expired', entry, bulletin: merged }
  return { ok: true, reason: '', entry, bulletin: merged }
}

/**
 * Fetch the companion-comment payloads for a large post.
 *
 * Companions are normal comments under the post carrying
 * `json_metadata.banksia_vault_payload`. Returns null if any part is missing or
 * malformed; the caller stays locked rather than rendering a partial payload.
 */
