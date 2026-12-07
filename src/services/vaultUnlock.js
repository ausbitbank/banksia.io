// Reader-side Vault orchestration (banksia.vault@1).
//
// The pure functions here turn a public bulletin and a post's `banksia_vault`
// metadata into plaintext, or into a typed, UI-safe failure. Fetching is
// injectable so the whole path can be tested without a Hive node, and no
// decrypted text is ever returned when any check fails.
//
// Nothing in this module persists plaintext or keys. The Pinia store keeps the
// result in memory for the life of the page.

import { normalizeHostname, resolveBlogHost } from './blogHost'
import { COMPRESSION_GZIP } from './compression'
import { fetchAccount as defaultFetchAccount, fetchPostContent } from './chainData'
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
import { hive } from './hive'
import { postingPublicKeys, verifyVaultPayloadForAccount } from './vaultSigning'
import { relayCertificateFromAccount, verifyDelegatedBulletin } from './vaultRelay'

export const DEFAULT_VAULT_CONTAINER = 'banksia-vault'
export const BULLETIN_CACHE_MS = 5 * 60 * 1000

const bulletinCache = new Map()

const HIVE_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const PERIOD_RE = /^\d{4}-(?:0[1-9]|1[0-2])$/

function isPlainObject (value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function normalizeBlog (value) {
  const blog = normalizeAccount(value)
  return HIVE_ACCOUNT_RE.test(blog) ? blog : ''
}

function normalizeTier (value) {
  const tier = String(value === undefined || value === null ? '' : value).trim()
  return tier || 'member'
}

function cacheKey (blog) {
  return normalizeBlog(blog) || String(blog || '')
}

async function mapLimit (items, limit, run) {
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
  const author = normalizeAccount(post.author)
  if (pointer && normalizeAccount(pointer.author) !== blog) return null
  const bulletin = parseBulletin(post.json_metadata)
  if (!bulletin) return null
  if (normalizeBlog(bulletin.blog) !== blog) return null
  if (author === blog) {
    if (normalizeAccount(bulletin.signer) !== blog) return null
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
  if (normalizeAccount(bulletin.signer) !== author) return null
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
  const candidateId = candidate => normalizeAccount(candidate.pointer && candidate.pointer.author) + '/' +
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
    }
  }

  let replies = []
  try {
    const list = await fetchReplies(name, container)
    if (Array.isArray(list)) replies = list
  } catch {
    // Keep the pointer candidate when the container replies are unavailable.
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

  const signer = normalizeAccount(bulletin.signer || blog)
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
export async function loadVaultParts ({
  blog,
  metadata,
  fetchPost = fetchPostContent
} = {}) {
  const name = normalizeBlog(blog)
  const permlinks = metadata && Array.isArray(metadata.parts) ? metadata.parts : null
  if (!name || !permlinks || !permlinks.length) return null
  if (permlinks.length > MAX_PARTS) return null

  const seen = new Set()
  for (const permlink of permlinks) {
    if (typeof permlink !== 'string' || !permlink || seen.has(permlink)) return null
    seen.add(permlink)
  }

  // Fetch with bounded concurrency. Large posts otherwise cost one round trip
  // per part before the reader can decrypt anything.
  const posts = await mapLimit(permlinks, 4, async permlink => {
    try {
      return await fetchPost(name, permlink)
    } catch {
      return null
    }
  })
  if (posts.some(post => !post)) return null

  const parts = []
  for (let index = 0; index < posts.length; index++) {
    const post = posts[index]
    if (post.author && String(post.author).toLowerCase() !== name) return null
    let root = post.json_metadata
    if (typeof root === 'string') {
      try {
        root = JSON.parse(root)
      } catch {
        return null
      }
    }
    if (!isPlainObject(root)) return null
    const part = isPlainObject(root.banksia_vault_payload) ? root.banksia_vault_payload : root
    if (!isPlainObject(part) || typeof part.iv !== 'string' || typeof part.ct !== 'string') return null
    if (part.comp !== undefined && part.comp !== null && part.comp !== COMPRESSION_GZIP) return null
    if (part.cbytes !== undefined &&
      (part.comp !== COMPRESSION_GZIP || !Number.isInteger(part.cbytes) || part.cbytes < 0)) return null
    if (part.part !== undefined && Number(part.part) !== index + 1) return null
    if (part.parts !== undefined && Number(part.parts) !== permlinks.length) return null
    parts.push(part)
  }
  return parts
}

function fail (code) {
  return { ok: false, code, message: vaultStatusMessage(code) }
}

function errorCode (error) {
  if (!(error instanceof VaultCryptoError)) return 'tampered'
  switch (error.code) {
    case 'VAULT_TAG':
    case 'VAULT_HASH':
      return 'tampered'
    case 'VAULT_BAD_KEY':
      return 'wrong-key'
    case 'VAULT_BAD_INPUT':
    case 'VAULT_UNAVAILABLE':
      return 'unsupported'
    default:
      return 'tampered'
  }
}

/**
 * Decrypt a post for a reader who already has a grant entry.
 *
 * Expiry, blog and period are checked before any crypto. A failure never
 * returns partial plaintext.
 *
 * @returns {Promise<{ ok: true, plaintext: string, period: string, expires: string, reader: object }|{ ok: false, code: string, message: string }>}
 */
export async function unlockWithGrant ({
  bulletin,
  entry,
  readerKey,
  metadata,
  parts = null,
  blog,
  permlink,
  now = Date.now()
} = {}) {
  if (!isPlainObject(bulletin)) return fail('bulletin')
  if (!isPlainObject(entry)) return fail('no-entry')
  if (!isPlainObject(metadata)) return fail('unsupported')

  const blogName = normalizeBlog(blog) || normalizeBlog(bulletin.blog)
  if (!blogName) return fail('bulletin')
  if (normalizeBlog(bulletin.blog) !== blogName) return fail('bulletin')
  if (typeof permlink !== 'string' || !permlink) return fail('bulletin')

  const period = String(bulletin.period || '')
  if (!PERIOD_RE.test(period)) return fail('bulletin')

  // Check entitlement before touching the wrapped key. Bulletin entries carry
  // only `rkt`/`expires`; the blog and period come from the signed bulletin.
  if (!isGrantValid({ ...entry, blog: blogName, period }, { blog: blogName, period, rkt: entry.rkt, now })) {
    return fail('expired')
  }

  const privateKey = readerKey && (readerKey.privateKey || readerKey)
  const publicKey = readerKey && (readerKey.publicKeyB64 || readerKey.publicKey)
  if (!privateKey) return fail('wrong-key')

  try {
    const entryTier = normalizeTier(entry.tier)
    const metadataTier = normalizeTier(metadata.tier)
    // A grant is only valid for the tier it was wrapped for. This is the
    // fail-closed check that prevents a member grant from opening a higher
    // tier even if a bulletin were malformed or maliciously reordered.
    if (entryTier !== metadataTier) return fail('wrong-tier')

    const tier = entryTier
    const hasTierKeyrings = isPlainObject(bulletin.tierKeyrings)
    let sealed = tier === 'member' ? bulletin.keyring : null
    if (!sealed && hasTierKeyrings) sealed = bulletin.tierKeyrings[tier] || null
    // Legacy single-tier vaults predate tierKeyrings. They wrapped a non-member
    // grant around the top-level keyring; keep those readable, but only when
    // the bulletin has no tier keyring map at all.
    if (!sealed && !hasTierKeyrings) sealed = bulletin.keyring
    if (!sealed) return fail('wrong-tier')

    const header = buildGrantHeader(entry, { blog: blogName, period, tier })
    const ringKey = await unwrapRingKey(entry, privateKey, header, publicKey || null)
    const keyring = await openKeyring(sealed, ringKey, {
      blog: blogName,
      period,
      ...(tier === 'member' || !hasTierKeyrings ? {} : { tier })
    })
    const contentKey = keyring[metadata.kid]
    if (typeof contentKey !== 'string' || !contentKey) return fail('wrong-key')

    const contentHeader = {
      blog: blogName,
      permlink,
      kid: metadata.kid,
      mode: metadata.mode
    }
    const hasParts = Array.isArray(parts) && parts.length > 0
    const plaintext = hasParts
      ? await decryptVaultParts(parts, contentKey, contentHeader)
      : await decryptPayload(metadata, contentKey, contentHeader)

    // An inline payload's `bytes` and `hash` are the fields `decryptPayload`
    // just verified, so only multi-part posts need the post-level checks over
    // the joined plaintext.
    if (hasParts) {
      // A multi-part post must supply exactly the parts named in metadata; a
      // missing or substituted part is a tamper signal, not a partial read.
      if (!Array.isArray(metadata.parts) || parts.length !== metadata.parts.length) {
        return fail('tampered')
      }

      // The post-level byte count and hash cover the whole plaintext, including
      // every companion part.
      if (Number.isInteger(metadata.bytes) && metadata.bytes >= 0) {
        const actualBytes = new TextEncoder().encode(plaintext).length
        if (actualBytes !== metadata.bytes) return fail('tampered')
      }
      if (typeof metadata.hash === 'string' && /^sha256:[0-9a-f]{64}$/.test(metadata.hash)) {
        const actual = await sha256Hex(plaintext)
        if (actual !== metadata.hash.slice('sha256:'.length)) return fail('tampered')
      } else if (typeof metadata.hash === 'string' && /^[A-Za-z0-9_-]{43}$/.test(metadata.hash)) {
        const actual = await sha256Base64Url(plaintext)
        if (actual !== metadata.hash) return fail('tampered')
      }
    }

    return {
      ok: true,
      plaintext,
      period,
      expires: entry.expires,
      reader: {
        rkt: entry.rkt,
        tier
      }
    }
  } catch (error) {
    return fail(errorCode(error))
  }
}

/**
 * Decrypt the accessible sections of a v2 post.
 *
 * `entriesByTier` maps a tier id to the reader's grant entry. A reader holding
 * a higher-tier purchase should receive lower-tier entries from the issuer, so
 * the caller passes every tier it found. Sections without an entry are returned
 * locked instead of failing the whole post.
 *
 * `loadSectionParts` is called only for accessible sections that use companion
 * comments, so a reader never downloads ciphertext they cannot open.
 */
export async function unlockSectionsWithGrants ({
  bulletin,
  entriesByTier,
  readerKey,
  metadata,
  blog,
  permlink,
  loadSectionParts = null,
  now = Date.now()
} = {}) {
  if (!isPlainObject(bulletin)) return fail('bulletin')
  if (!isPlainObject(metadata) || !Array.isArray(metadata.sections) || !metadata.sections.length) {
    return fail('unsupported')
  }
  const blogName = normalizeBlog(blog) || normalizeBlog(bulletin.blog)
  if (!blogName || normalizeBlog(bulletin.blog) !== blogName) return fail('bulletin')
  if (typeof permlink !== 'string' || !permlink) return fail('bulletin')
  const period = String(bulletin.period || '')
  if (!PERIOD_RE.test(period)) return fail('bulletin')

  const privateKey = readerKey && (readerKey.privateKey || readerKey)
  const publicKey = readerKey && (readerKey.publicKeyB64 || readerKey.publicKey)
  if (!privateKey) return fail('wrong-key')
  const entries = entriesByTier instanceof Map ? entriesByTier : new Map(Object.entries(entriesByTier || {}))
  if (!entries.size) return fail('no-entry')

  const hasTierKeyrings = isPlainObject(bulletin.tierKeyrings)
  const keyrings = new Map()
  const sections = []
  let unlocked = 0
  let expires = ''

  for (const section of metadata.sections) {
    const id = String(section && section.id || '').trim()
    const tier = normalizeTier(section && section.tier)
    const title = typeof section.title === 'string' ? section.title : ''
    const entry = entries.get(tier)
    if (!entry) {
      sections.push({ id, tier, title, locked: true, plaintext: '' })
      continue
    }
    if (!isGrantValid({ ...entry, blog: blogName, period }, { blog: blogName, period, rkt: entry.rkt, now })) {
      sections.push({ id, tier, title, locked: true, plaintext: '', reason: 'expired' })
      continue
    }

    try {
      let keyring = keyrings.get(tier)
      if (!keyring) {
        let sealed = tier === 'member' ? bulletin.keyring : null
        if (!sealed && hasTierKeyrings) sealed = bulletin.tierKeyrings[tier] || null
        if (!sealed && !hasTierKeyrings) sealed = bulletin.keyring
        if (!sealed) {
          sections.push({ id, tier, title, locked: true, plaintext: '', reason: 'wrong-tier' })
          continue
        }
        const header = buildGrantHeader(entry, { blog: blogName, period, tier })
        const ringKey = await unwrapRingKey(entry, privateKey, header, publicKey || null)
        keyring = await openKeyring(sealed, ringKey, {
          blog: blogName,
          period,
          ...(tier === 'member' || !hasTierKeyrings ? {} : { tier })
        })
        keyrings.set(tier, keyring)
      }
      const kid = String(section.kid || '').trim()
      const contentKey = keyring[kid]
      if (typeof contentKey !== 'string' || !contentKey) {
        sections.push({ id, tier, title, locked: true, plaintext: '', reason: 'wrong-key' })
        continue
      }
      const sectionHeader = {
        blog: blogName,
        permlink,
        kid,
        mode: metadata.mode,
        tier,
        section: id
      }
      let plaintext
      if (Array.isArray(section.parts) && section.parts.length) {
        if (typeof loadSectionParts !== 'function') return fail('unsupported')
        const parts = await loadSectionParts(section)
        if (!Array.isArray(parts) || parts.length !== section.parts.length) {
          sections.push({ id, tier, title, locked: true, plaintext: '', reason: 'tampered' })
          continue
        }
        plaintext = await decryptVaultParts(parts, contentKey, sectionHeader)
        if (Number.isInteger(section.bytes) &&
          new TextEncoder().encode(plaintext).length !== section.bytes) {
          sections.push({ id, tier, title, locked: true, plaintext: '', reason: 'tampered' })
          continue
        }
        if (typeof section.hash === 'string' && /^sha256:[0-9a-f]{64}$/.test(section.hash)) {
          if (await sha256Hex(plaintext) !== section.hash.slice('sha256:'.length)) {
            sections.push({ id, tier, title, locked: true, plaintext: '', reason: 'tampered' })
            continue
          }
        }
      } else {
        plaintext = await decryptPayload(section, contentKey, sectionHeader)
      }
      sections.push({ id, tier, title, locked: false, plaintext })
      unlocked += 1
      if (!expires || Date.parse(entry.expires) < Date.parse(expires)) expires = entry.expires
    } catch (error) {
      const code = errorCode(error)
      sections.push({ id, tier, title, locked: true, plaintext: '', reason: code })
    }
  }

  if (!unlocked) {
    const reason = sections.find(section => section.reason)?.reason
    return fail(reason === 'expired' ? 'expired' : (reason || 'no-entry'))
  }
  return {
    ok: true,
    sections,
    period,
    expires,
    reader: { rkt: [...entries.values()][0]?.rkt || '', tier: sections.find(s => !s.locked)?.tier || 'member' }
  }
}

/**
 * Fetch and verify a multi-part bulletin's parts and merge their entries.
 *
 * The signed manifest carries `parts: [{permlink, hash, entries}]`. Each part is
 * a comment under the container with `banksia_vault_bulletin_part`; its canonical
 * JSON hash MUST match the manifest. Returns null on any missing/tampered part.
 */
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
  const name = normalizeAccount(account)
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
export function vaultStatusMessage (code) {
  switch (code) {
    case 'no-key':
      return 'Subscribe to read the rest of this post.'
    case 'payment-pending':
    case 'no-entry':
      return 'No active membership found on this device yet. If you just paid, access can take a minute.'
    case 'device-pending':
      return 'Waiting for the creator to grant this device.'
    case 'expired':
      return 'Your membership ended. Renew to keep reading.'
    case 'bulletin':
      return 'Could not verify your membership. Try again.'
    case 'offline':
      return 'You appear to be offline. Reconnect and try again.'
    case 'signature':
      return 'This grant could not be verified.'
    case 'tampered':
      return 'This content could not be unlocked.'
    case 'wrong-key':
      return 'This reader key cannot unlock this post. Use the device you subscribed with, or restore access.'
    case 'unsupported':
      return 'This browser cannot unlock Vault.'
    case 'no-plan':
      return 'The membership plan could not be loaded. Try again later.'
    case 'unlocked':
      return 'Members-only content unlocked.'
    case 'locked':
    default:
      return 'This content is for members.'
  }
}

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
  const reader = normalizeAccount(readerAccount)
  if (!reader) return false
  const owner = normalizeAccount(keyAccount)
  if (owner && owner !== reader) return false
  return true
}
