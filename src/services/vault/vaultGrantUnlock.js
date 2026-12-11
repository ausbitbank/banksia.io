// Vault grant loading and decryption orchestration.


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

import { PERIOD_RE, findAnyGrantEntry, findGrantEntry, mapLimit, normalizeBlog, normalizeTier, resolveBulletin } from './vaultBulletinState'
import { vaultStatusMessage } from './vaultStatusText'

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
