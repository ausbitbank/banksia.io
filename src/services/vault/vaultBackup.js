// Encrypted creator-vault backup stored in the author's Hive posting metadata.
//
// The backup is the same passphrase-encrypted envelope used for local storage,
// bound to the account by its existing AAD. Hive posting metadata is public,
// so the passphrase never leaves the browser and the envelope is size-checked
// before a merge. Metadata merges preserve every unrelated field.

import { isPlainObject, normalizeAccountName } from 'src/utils/primitives'
import {
  MAX_ACCOUNT_METADATA_BYTES,
  buildPostingMetadataOperation,
  parseAccountMetadata
} from '../account/accountMetadata'
import { isValidHiveAccountName } from '../blog/blogHost'
import { decryptVault, encryptVault, saveCreatorVault, vaultPreissuedPeriod } from './vaultKeys'
import { VaultCryptoError } from './vaultCrypto'

export const VAULT_BACKUP_NAMESPACE = 'banksia.io'
export const VAULT_BACKUP_VERSION = 1
export const VAULT_BACKUP_TYPE = 'banksia.vault.backup@1'
export const VAULT_BACKUP_MAX_PERIOD_RINGS = 120

function clone (value) {
  return JSON.parse(JSON.stringify(value))
}

function stableText (value) {
  if (Array.isArray(value)) return '[' + value.map(stableText).join(',') + ']'
  if (isPlainObject(value)) {
    return '{' + Object.keys(value).sort()
      .map(key => JSON.stringify(key) + ':' + stableText(value[key]))
      .join(',') + '}'
  }
  return JSON.stringify(value)
}

function iso (value) {
  const time = value instanceof Date ? value.getTime() : Date.parse(String(value || ''))
  return Number.isFinite(time) ? new Date(time).toISOString() : ''
}

function validPeriod (value) {
  return typeof value === 'string' && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value)
}

function rawVaultMetadata (metadata) {
  if (typeof metadata === 'string') return parseAccountMetadata(metadata).value
  if (isPlainObject(metadata)) return clone(metadata)
  return null
}

function backupNamespace (metadata, blog) {
  const root = rawVaultMetadata(metadata)
  if (!root) return null
  const namespace = isPlainObject(root[VAULT_BACKUP_NAMESPACE]) ? root[VAULT_BACKUP_NAMESPACE] : null
  const vault = namespace && isPlainObject(namespace.vault) ? namespace.vault : null
  const backup = vault && isPlainObject(vault.backup) ? vault.backup : null
  if (!backup || backup.v !== VAULT_BACKUP_VERSION) return null
  const blogs = isPlainObject(backup.blogs) ? backup.blogs : {}
  const record = blogs[blog]
  return isPlainObject(record) ? record : null
}

function cleanEnvelope (value) {
  if (!isPlainObject(value) || value.v !== 1 || typeof value.alg !== 'string' ||
    !isPlainObject(value.kdf) || typeof value.iv !== 'string' || typeof value.ct !== 'string') {
    return null
  }
  return {
    v: 1,
    account: normalizeAccountName(value.account),
    alg: value.alg,
    ...(value.comp ? { comp: value.comp } : {}),
    kdf: {
      name: value.kdf.name,
      hash: value.kdf.hash,
      iterations: Number(value.kdf.iterations) || 0,
      salt: value.kdf.salt
    },
    iv: value.iv,
    ct: value.ct
  }
}

/** Public metadata summary; the encrypted envelope is deliberately not returned. */
export function parseVaultBackupSummary (metadata, blog) {
  const name = normalizeAccountName(blog)
  if (!isValidHiveAccountName(name)) return null
  const record = backupNamespace(metadata, name)
  if (!record) return null
  return {
    v: VAULT_BACKUP_VERSION,
    type: VAULT_BACKUP_TYPE,
    blog: name,
    period: validPeriod(record.period) ? record.period : '',
    ringKid: validPeriod(record.ringKid) ? record.ringKid : '',
    ringId: typeof record.ringId === 'string' ? record.ringId : '',
    preissuedPeriod: validPeriod(record.preissuedPeriod) ? record.preissuedPeriod : '',
    updatedAt: iso(record.updatedAt),
    hasEnvelope: Boolean(cleanEnvelope(record.envelope))
  }
}

/** Build the metadata record for one encrypted creator-vault envelope. */
export async function buildVaultBackupRecord ({ blog, vault, passphrase, now = new Date() } = {}) {
  const name = normalizeAccountName(blog)
  if (!isValidHiveAccountName(name)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'A valid blog account is required to back up the Vault.')
  }
  const envelope = await encryptVault(vault, passphrase)
  const period = String(vault.kid || '')
  const ringKid = String(vault.ringKid || period)
  const preissuedPeriod = vaultPreissuedPeriod(vault, now)
  return {
    v: VAULT_BACKUP_VERSION,
    type: VAULT_BACKUP_TYPE,
    blog: name,
    period: validPeriod(period) ? period : '',
    ringKid: validPeriod(ringKid) ? ringKid : '',
    ringId: typeof vault.ringId === 'string' ? vault.ringId : '',
    ...(preissuedPeriod ? { preissuedPeriod } : {}),
    updatedAt: (now instanceof Date ? now : new Date(now)).toISOString(),
    envelope
  }
}

function finishVaultBackup (root, account, { changed }) {
  const text = JSON.stringify(root)
  const bytes = new TextEncoder().encode(text).length
  if (bytes > MAX_ACCOUNT_METADATA_BYTES) {
    return {
      ok: false,
      changed: false,
      error: 'The account metadata is too large to add this encrypted Vault backup.',
      metadata: null,
      text: '',
      operation: null,
      bytes
    }
  }
  return {
    ok: true,
    changed,
    error: '',
    metadata: root,
    text,
    operation: changed ? buildPostingMetadataOperation(account, text) : null,
    bytes
  }
}

/**
 * Merge a fresh encrypted backup into account metadata, preserving every
 * other field and every other blog's backup.
 */
export async function mergeVaultBackup ({
  account,
  metadata,
  blog,
  vault,
  passphrase,
  now = new Date()
} = {}) {
  const owner = normalizeAccountName(account)
  const name = normalizeAccountName(blog)
  if (!isValidHiveAccountName(owner) || !isValidHiveAccountName(name)) {
    return { ok: false, changed: false, error: 'A valid account and blog are required.', metadata: null, text: '', operation: null, bytes: 0 }
  }
  const parsed = parseAccountMetadata(metadata)
  if (!parsed.ok) {
    return { ok: false, changed: false, error: parsed.error, metadata: null, text: '', operation: null, bytes: 0 }
  }
  const root = clone(parsed.value)
  const namespace = isPlainObject(root[VAULT_BACKUP_NAMESPACE]) ? root[VAULT_BACKUP_NAMESPACE] : {}
  const vaultMeta = isPlainObject(namespace.vault) ? namespace.vault : {}
  const backup = isPlainObject(vaultMeta.backup) ? vaultMeta.backup : {}
  const previous = isPlainObject(backup.blogs) ? backup.blogs : {}
  const existing = previous[name]
  const existingEnvelope = isPlainObject(existing) ? cleanEnvelope(existing.envelope) : null
  if (existingEnvelope && existingEnvelope.account === name) {
    try {
      const existingVault = await decryptVault(existingEnvelope, passphrase)
      if (stableText(existingVault) === stableText(vault)) {
        return finishVaultBackup(root, owner, { changed: false })
      }
    } catch {
      // A different passphrase or damaged existing backup is replaced below.
    }
  }
  let record
  try {
    record = await buildVaultBackupRecord({ blog: name, vault, passphrase, now })
  } catch (error) {
    return {
      ok: false,
      changed: false,
      error: error && error.message ? error.message : 'The Vault backup could not be encrypted.',
      metadata: null,
      text: '',
      operation: null,
      bytes: 0
    }
  }
  vaultMeta.backup = {
    v: VAULT_BACKUP_VERSION,
    blogs: { ...previous, [name]: record }
  }
  namespace.vault = vaultMeta
  root[VAULT_BACKUP_NAMESPACE] = namespace
  return finishVaultBackup(root, owner, { changed: true })
}

/** Remove one blog's backup while keeping unrelated metadata intact. */
export function removeVaultBackup ({ account, metadata, blog } = {}) {
  const owner = normalizeAccountName(account)
  const name = normalizeAccountName(blog)
  if (!isValidHiveAccountName(owner) || !isValidHiveAccountName(name)) {
    return { ok: false, changed: false, error: 'A valid account and blog are required.', metadata: null, text: '', operation: null, bytes: 0 }
  }
  const parsed = parseAccountMetadata(metadata)
  if (!parsed.ok) {
    return { ok: false, changed: false, error: parsed.error, metadata: null, text: '', operation: null, bytes: 0 }
  }
  const root = clone(parsed.value)
  const namespace = isPlainObject(root[VAULT_BACKUP_NAMESPACE]) ? root[VAULT_BACKUP_NAMESPACE] : null
  const vaultMeta = namespace && isPlainObject(namespace.vault) ? namespace.vault : null
  const backup = vaultMeta && isPlainObject(vaultMeta.backup) ? vaultMeta.backup : null
  const blogs = backup && isPlainObject(backup.blogs) ? backup.blogs : null
  if (!blogs || !isPlainObject(blogs[name])) {
    return finishVaultBackup(root, owner, { changed: false })
  }
  const nextBlogs = { ...blogs }
  delete nextBlogs[name]
  if (Object.keys(nextBlogs).length) {
    vaultMeta.backup = { ...backup, blogs: nextBlogs }
  } else {
    delete vaultMeta.backup
  }
  if (Object.keys(vaultMeta).length) {
    namespace.vault = vaultMeta
    root[VAULT_BACKUP_NAMESPACE] = namespace
  } else if (namespace && Object.keys(namespace).length === 1) {
    delete root[VAULT_BACKUP_NAMESPACE]
  } else if (namespace) {
    delete namespace.vault
    root[VAULT_BACKUP_NAMESPACE] = namespace
  }
  return finishVaultBackup(root, owner, { changed: true })
}

function backupEnvelopeFromMetadata (metadata, blog) {
  const record = backupNamespace(metadata, blog)
  if (!record) return null
  const envelope = cleanEnvelope(record.envelope)
  if (!envelope || envelope.account !== normalizeAccountName(blog)) return null
  return { record, envelope }
}

/**
 * Decrypt an account backup with the passphrase. Optionally save it to the
 * current browser's local vault storage.
 */
export async function restoreVaultBackup ({
  metadata,
  blog,
  passphrase,
  storage = null,
  save = false
} = {}) {
  const name = normalizeAccountName(blog)
  if (!isValidHiveAccountName(name)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'A valid blog account is required to restore the Vault backup.')
  }
  const found = backupEnvelopeFromMetadata(metadata, name)
  if (!found) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'No encrypted Vault backup was found for this account.')
  }
  const vault = await decryptVault(found.envelope, passphrase)
  if (normalizeAccountName(vault.account) !== name) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The Vault backup belongs to a different account.')
  }
  let saved = false
  if (save) {
    await saveCreatorVault(name, vault, passphrase, storage || undefined)
    saved = true
  }
  return { vault, saved, record: parseVaultBackupSummary(metadata, name) }
}

/** True when the metadata holds a backup newer than the local vault's period. */
export function vaultBackupIsNewer (metadata, blog, vault, now = new Date()) {
  const summary = parseVaultBackupSummary(metadata, blog)
  if (!summary || !vault) return false
  const local = String(vault.kid || '')
  const remote = summary.period || ''
  if (remote > local) return true
  const localNext = vaultPreissuedPeriod(vault, now)
  return Boolean(summary.preissuedPeriod && summary.preissuedPeriod > (localNext || local))
}

function collectRings (set) {
  const rings = new Map()
  if (isPlainObject(set.periodRings)) {
    for (const [period, ring] of Object.entries(set.periodRings)) {
      if (validPeriod(period) && isPlainObject(ring) && typeof ring.ringKey === 'string' && ring.ringKey &&
        typeof ring.ringId === 'string' && ring.ringId) {
        rings.set(period, { ringKey: ring.ringKey, ringId: ring.ringId })
      }
    }
  }
  if (validPeriod(String(set.ringKid || '')) && typeof set.ringKey === 'string' && set.ringKey) {
    const ringId = typeof set.ringId === 'string' ? set.ringId : ''
    if (!rings.has(set.ringKid)) {
      rings.set(set.ringKid, ringId ? { ringKey: set.ringKey, ringId } : { ringKey: set.ringKey })
    }
  }
  return rings
}

function mergeKeySet (first, second, label) {
  const keyring = {}
  const rings = collectRings(first)
  for (const [period, key] of Object.entries(first.keyring || {})) {
    if (validPeriod(period) && typeof key === 'string' && key) keyring[period] = key
  }
  for (const [period, key] of Object.entries(second.keyring || {})) {
    if (!validPeriod(period) || typeof key !== 'string' || !key) continue
    if (keyring[period] && keyring[period] !== key) {
      return { ok: false, conflict: 'content-key', tier: label, period }
    }
    if (!keyring[period]) keyring[period] = key
  }
  for (const [period, ring] of collectRings(second)) {
    const existing = rings.get(period)
    if (existing && (existing.ringKey !== ring.ringKey || (existing.ringId || '') !== (ring.ringId || ''))) {
      return { ok: false, conflict: 'ring-key', tier: label, period }
    }
    if (!existing) rings.set(period, ring)
  }
  const periods = Object.keys(keyring).sort()
  if (!periods.length) return { ok: false, conflict: 'empty', tier: label, period: '' }
  const latestKid = periods[periods.length - 1]
  const sortedRings = {}
  for (const period of periods) {
    const ring = rings.get(period)
    if (ring) sortedRings[period] = ring
  }
  if (Object.keys(sortedRings).length > VAULT_BACKUP_MAX_PERIOD_RINGS) {
    return { ok: false, conflict: 'too-many-periods', tier: label, period: '' }
  }
  // Keep the active publication period as the newest period that has a ring;
  // both sides' older rings stay in periodRings.
  const ringPeriods = Object.keys(sortedRings).sort()
  const activeKid = validPeriod(String(first.kid || '')) || validPeriod(String(second.kid || ''))
    ? (String(first.kid) >= String(second.kid) ? String(first.kid) : String(second.kid))
    : latestKid
  const ringKid = ringPeriods.includes(activeKid)
    ? activeKid
    : (ringPeriods.includes(latestKid) ? latestKid : (ringPeriods[ringPeriods.length - 1] || activeKid))
  const activeRing = sortedRings[ringKid]
  if (!activeRing) {
    return { ok: false, conflict: 'missing-ring', tier: label, period: ringKid }
  }
  return {
    ok: true,
    set: {
      kid: activeKid,
      keyring,
      periodRings: sortedRings,
      ringKid,
      ringKey: activeRing.ringKey,
      ...(activeRing.ringId ? { ringId: activeRing.ringId } : {})
    }
  }
}

/**
 * Union two creator vaults without dropping any key or ring.
 *
 * Same-period key or ring divergences are refused rather than overwritten:
 * choosing either side could make already-published ciphertext unreadable or
 * invalidate an issued bulletin.
 */
export function mergeCreatorVaults (local, remote = {}) {
  const first = local
  const second = remote
  if (!isPlainObject(first) || !isPlainObject(second) ||
    !isPlainObject(first.keyring) || !isPlainObject(second.keyring)) {
    return { ok: false, changed: false, conflict: false, error: 'Both vaults must be valid creator vault objects.', vault: null }
  }
  const account = normalizeAccountName(first.account)
  if (account !== normalizeAccountName(second.account)) {
    return { ok: false, changed: false, conflict: false, error: 'The vaults belong to different accounts.', vault: null }
  }
  const top = mergeKeySet(first, second, 'member')
  if (!top.ok) {
    return {
      ok: false,
      changed: false,
      conflict: true,
      reason: top.conflict,
      tier: top.tier,
      period: top.period,
      error: top.conflict === 'content-key'
        ? 'The local and backup vault have different content keys for ' + top.period + '. Restore the backup explicitly instead of merging.'
        : 'The local and backup vault have different ring keys for ' + top.period + '. Restore the backup explicitly instead of merging.',
      vault: null
    }
  }
  const firstTiers = isPlainObject(first.tierKeys) ? first.tierKeys : {}
  const secondTiers = isPlainObject(second.tierKeys) ? second.tierKeys : {}
  const tierNames = [...new Set([...Object.keys(firstTiers), ...Object.keys(secondTiers)])].sort()
  const tierKeys = {}
  for (const tier of tierNames) {
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(tier)) continue
    const left = firstTiers[tier]
    const right = secondTiers[tier]
    if (left && right) {
      const merged = mergeKeySet(left, right, tier)
      if (!merged.ok) {
        return {
          ok: false,
          changed: false,
          conflict: true,
          reason: merged.conflict,
          tier: merged.tier,
          period: merged.period,
          error: 'The local and backup vault have divergent tier keys for ' + tier + ' at ' + merged.period + '.',
          vault: null
        }
      }
      tierKeys[tier] = merged.set
    } else if (left || right) {
      const one = left || right
      const normalized = mergeKeySet(one, one, tier)
      if (normalized.ok) tierKeys[tier] = normalized.set
    }
  }
  const firstTime = Date.parse(String(first.createdAt || ''))
  const secondTime = Date.parse(String(second.createdAt || ''))
  const createdAt = Number.isFinite(firstTime) && Number.isFinite(secondTime)
    ? new Date(Math.min(firstTime, secondTime)).toISOString()
    : (first.createdAt || second.createdAt || new Date().toISOString())
  const vault = {
    ...first,
    v: 1,
    account,
    createdAt,
    ...top.set,
    tierKeys
  }
  const changed = JSON.stringify(vault) !== JSON.stringify(first)
  return { ok: true, changed, conflict: false, error: '', vault }
}
