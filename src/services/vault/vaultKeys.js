// Banksia Vault — creator vault at rest and reader recovery (banksia.vault@1).
//
// The creator vault holds the member keyring and current ring key, plus an
// optional named-tier key set (`tierKeys`). It is only ever
// written to storage as a passphrase-encrypted envelope (PBKDF2-SHA256 with
// 310,000 iterations, AES-256-GCM, account-bound AAD). No plaintext key material
// is persisted, and nothing is logged.
//
// Reader recovery exports the P-256 private JWK inside the same kind of
// passphrase envelope. A recovered reader key can unwrap future bulletins; the
// creator can always re-issue a grant instead.

import { isPlainObject } from 'src/utils/primitives'
import {
  VaultCryptoError,
  base64UrlDecode,
  randomKey
} from './vaultCrypto'
import {
  PASSPHRASE_ENVELOPE_ALG,
  PBKDF2_ITERATIONS,
  openPassphraseEnvelope,
  sealPassphraseEnvelope
} from './vaultEnvelope'
import { ignoreError } from 'src/utils/bestEffort'

export const VAULT_STORAGE_PREFIX = 'banksia_vault_creator_'
export const READER_RECOVERY_TYPE = 'banksia.vault.recovery@1'
export const CREATOR_EXPORT_TYPE = 'banksia.vault.creator@1'

const STORE_ALG = PASSPHRASE_ENVELOPE_ALG
const STORE_AAD_PREFIX = 'banksia.vault.store.v1'
const RECOVERY_AAD_PREFIX = 'banksia.vault.recovery.v1'
const AES_KEY_BYTES = 32
const HIVE_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const PERIOD_RE = /^\d{4}-\d{2}$/

function normalizeAccount (account) {
  const name = String(account || '').trim().toLowerCase()
  if (!HIVE_ACCOUNT_RE.test(name)) throw new VaultCryptoError('VAULT_BAD_INPUT', 'A valid Hive account is required.')
  return name
}

function requirePassphrase (passphrase) {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'A vault passphrase is required.')
  }
  return passphrase
}

function normalizeDate (value) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value)
  if (!Number.isFinite(date.getTime())) throw new VaultCryptoError('VAULT_BAD_INPUT', 'Invalid date.')
  return date
}

function periodFor (date) {
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

/** The calendar period after `kid`, e.g. `2026-11` -> `2026-12`. */
function addPeriod (kid) {
  const match = String(kid || '').match(/^(\d{4})-(0[1-9]|1[0-2])$/)
  if (!match) throw new VaultCryptoError('VAULT_BAD_INPUT', 'The current period must be YYYY-MM.')
  return periodFor(new Date(Date.UTC(Number(match[1]), Number(match[2]), 1)))
}

function isRawKey (value) {
  if (typeof value !== 'string' || !value) return false
  try {
    return base64UrlDecode(value).length === AES_KEY_BYTES
  } catch {
    return false
  }
}

const TIER_RE = /^[a-z][a-z0-9_-]{0,31}$/

function assertKeyring (keyring, label) {
  if (!isPlainObject(keyring)) throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} keyring must be an object.`)
  for (const [kid, key] of Object.entries(keyring)) {
    if (!PERIOD_RE.test(kid) || !isRawKey(key)) {
      throw new VaultCryptoError('VAULT_BAD_KEY', `The ${label} keyring contains an invalid entry.`)
    }
  }
}

function assertKeySet (set, label) {
  if (!isPlainObject(set)) throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} must be an object.`)
  if (typeof set.kid !== 'string' || !PERIOD_RE.test(set.kid)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} kid must be YYYY-MM.`)
  }
  if (typeof set.ringKid !== 'string' || !PERIOD_RE.test(set.ringKid)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} ringKid must be YYYY-MM.`)
  }
  if (!isRawKey(set.ringKey)) throw new VaultCryptoError('VAULT_BAD_KEY', `The ${label} ring key must be a 32-byte base64url string.`)
  if (set.ringId !== undefined && (typeof set.ringId !== 'string' || !set.ringId)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} ring id must be a non-empty string.`)
  }
  assertKeyring(set.keyring, label)
  if (set.periodRings !== undefined && set.periodRings !== null) {
    if (!isPlainObject(set.periodRings)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} periodRings must be an object.`)
    }
    for (const [period, ring] of Object.entries(set.periodRings)) {
      if (!PERIOD_RE.test(period)) {
        throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} periodRings contains an invalid period.`)
      }
      if (!isPlainObject(ring) || !isRawKey(ring.ringKey) ||
        typeof ring.ringId !== 'string' || !ring.ringId) {
        throw new VaultCryptoError('VAULT_BAD_KEY', `The ${label} periodRings[${period}] is invalid.`)
      }
    }
  }
}

function assertVaultShape (vault) {
  if (!isPlainObject(vault)) throw new VaultCryptoError('VAULT_BAD_INPUT', 'The vault must be an object.')
  if (vault.v !== 1) throw new VaultCryptoError('VAULT_BAD_INPUT', 'Unsupported vault version.')
  normalizeAccount(vault.account)
  assertKeySet(vault, 'vault')
  if (vault.tierKeys !== undefined && vault.tierKeys !== null) {
    if (!isPlainObject(vault.tierKeys)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The vault tierKeys must be an object.')
    }
    for (const [tier, set] of Object.entries(vault.tierKeys)) {
      if (tier === 'member' || !TIER_RE.test(tier)) {
        throw new VaultCryptoError('VAULT_BAD_INPUT', 'A vault tier id is invalid.')
      }
      assertKeySet(set, 'tier ' + tier)
    }
  }
  return vault
}

function parseEnvelope (value, label) {
  let envelope = value
  if (typeof envelope === 'string') {
    try {
      envelope = JSON.parse(envelope)
    } catch (error) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} envelope is not valid JSON.`, { cause: error })
    }
  }
  if (!isPlainObject(envelope)) throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} envelope must be an object.`)
  if (envelope.v !== 1) throw new VaultCryptoError('VAULT_BAD_INPUT', `Unsupported ${label} envelope version.`)
  if (envelope.alg !== STORE_ALG) throw new VaultCryptoError('VAULT_BAD_INPUT', `Unsupported ${label} algorithm.`)
  return envelope
}

function storeAad (account) {
  return `${STORE_AAD_PREFIX}|${account}`
}

function resolveStorage (storage) {
  const target = storage || (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null)
  if (!target || typeof target.getItem !== 'function' || typeof target.setItem !== 'function') {
    throw new Error('Vault storage is unavailable.')
  }
  return target
}

/**
 * Create a fresh creator vault for one account and period.
 *
 * Generates a random 256-bit content key and a random 256-bit ring key. The
 * returned object is plaintext key material; callers must encrypt it with
 * `encryptVault` before persisting.
 */
export async function createCreatorVault ({ account, passphrase, now = new Date() } = {}) {
  const accountName = normalizeAccount(account)
  requirePassphrase(passphrase)
  const date = normalizeDate(now)
  const kid = periodFor(date)
  const contentKey = randomKey()

  return {
    v: 1,
    account: accountName,
    createdAt: date.toISOString(),
    kid,
    keyring: { [kid]: contentKey },
    ringKey: randomKey(),
    ringKid: kid,
    ringId: randomKey(),
    tierKeys: {}
  }
}

/**
 * Encrypt a creator vault with a passphrase.
 *
 * Envelope: `{ v, account, alg, comp?, kdf, iv, ct }`. AAD binds the envelope
 * to the account (`banksia.vault.store.v1|account`), so copying a vault between
 * accounts fails closed. `salt` may be reused across saves to hit the derived-key
 * cache; a fresh IV is always generated.
 */
export async function encryptVault (vault, passphrase, { salt = null } = {}) {
  assertVaultShape(vault)
  requirePassphrase(passphrase)
  const account = normalizeAccount(vault.account)
  const sealed = await sealPassphraseEnvelope(vault, passphrase, storeAad(account), {
    iterations: PBKDF2_ITERATIONS,
    ...(salt ? { salt } : {})
  })
  return {
    v: 1,
    account,
    alg: sealed.alg,
    ...(sealed.comp ? { comp: sealed.comp } : {}),
    kdf: sealed.kdf,
    iv: sealed.iv,
    ct: sealed.ct
  }
}

/**
 * Decrypt a creator vault envelope with a passphrase.
 *
 * Throws `VAULT_BAD_PASSPHRASE` when the AES-GCM tag fails (wrong passphrase or
 * corruption) and `VAULT_BAD_INPUT` for a malformed envelope.
 */
export async function decryptVault (envelope, passphrase) {
  const parsed = parseEnvelope(envelope, 'vault')
  requirePassphrase(passphrase)
  const account = normalizeAccount(parsed.account)
  const vault = await openPassphraseEnvelope(parsed, passphrase, storeAad(account), { label: 'vault' })
  assertVaultShape(vault)
  if (vault.account !== account) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The vault account does not match its envelope.')
  }
  return vault
}

/**
 * Persist an encrypted creator vault under `banksia_vault_creator_<account>`.
 *
 * This is the only permitted localStorage use in the vault stack. The stored
 * string is the encrypted envelope; plaintext keys never touch storage.
 * Returns the envelope that was written.
 */
export async function saveCreatorVault (account, vault, passphrase, storage) {
  const accountName = normalizeAccount(account)
  if (!isPlainObject(vault) || normalizeAccount(vault.account) !== accountName) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The vault does not belong to this account.')
  }
  const target = resolveStorage(storage)
  // Reuse the stored KDF salt for this vault so the derived key cache can
  // serve repeated saves. A fresh salt is still generated on first creation and
  // on export; AES-GCM continues to use a fresh IV for every envelope.
  let salt = null
  const existing = target.getItem(VAULT_STORAGE_PREFIX + accountName)
  if (existing) {
    try {
      const parsed = JSON.parse(existing)
      if (parsed && parsed.alg === STORE_ALG && parsed.kdf && typeof parsed.kdf.salt === 'string') {
        salt = base64UrlDecode(parsed.kdf.salt)
      }
    } catch {
      // A corrupt stored envelope is replaced below.
      ignoreError()
    }
  }
  const envelope = await encryptVault(vault, passphrase, { salt })
  target.setItem(VAULT_STORAGE_PREFIX + accountName, JSON.stringify(envelope))
  return envelope
}

/** Load and decrypt a creator vault, or null when nothing is stored. */
export async function loadCreatorVault (account, passphrase, storage) {
  const accountName = normalizeAccount(account)
  const target = resolveStorage(storage)
  const raw = target.getItem(VAULT_STORAGE_PREFIX + accountName)
  if (!raw) return null
  let envelope
  try {
    envelope = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isPlainObject(envelope)) return null
  return decryptVault(envelope, passphrase)
}

/** True when an encrypted creator vault exists for the account. */
export function hasCreatorVault (account, storage) {
  try {
    const accountName = normalizeAccount(account)
    const target = resolveStorage(storage)
    return Boolean(target.getItem(VAULT_STORAGE_PREFIX + accountName))
  } catch {
    return false
  }
}

/** Remove the stored creator vault for the account. */
export function deleteCreatorVault (account, storage) {
  const accountName = normalizeAccount(account)
  const target = resolveStorage(storage)
  if (typeof target.removeItem === 'function') target.removeItem(VAULT_STORAGE_PREFIX + accountName)
  else target.setItem(VAULT_STORAGE_PREFIX + accountName, '')
}

/**
 * Build a downloadable creator backup: `{ type, vault }` where `vault` is the
 * encrypted envelope. The passphrase is never included.
 */
export async function exportCreatorVault (vault, passphrase) {
  const envelope = await encryptVault(vault, passphrase)
  return { type: CREATOR_EXPORT_TYPE, vault: envelope }
}

/** Import a creator backup (object or JSON text) and decrypt it. */
export async function importCreatorVault (textOrObject, passphrase) {
  let value = textOrObject
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch (error) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The creator backup is not valid JSON.', { cause: error })
    }
  }
  if (!isPlainObject(value)) throw new VaultCryptoError('VAULT_BAD_INPUT', 'The creator backup must be an object.')
  if (value.type !== undefined && value.type !== CREATOR_EXPORT_TYPE) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'Unsupported creator backup type.')
  }
  const envelope = isPlainObject(value.vault) ? value.vault : value
  return decryptVault(envelope, passphrase)
}

/**
 * True when a publish would need a fresher period than the vault holds.
 *
 * Rotation is lazy: it happens the first time the author unlocks the vault to
 * publish in a new month, not on a calendar reminder. A vault that already has
 * this month's content key can publish even when `kid` points at an older
 * period, so it is left alone instead of overwriting that key.
 */
/** The ring key/id used for one publication period, if the key set holds it. */
export function periodRingFor (set, period) {
  if (!set || typeof set !== 'object' || !PERIOD_RE.test(String(period || ''))) return null
  const stored = set.periodRings && isPlainObject(set.periodRings)
    ? set.periodRings[period]
    : null
  if (isPlainObject(stored) && isRawKey(stored.ringKey) && typeof stored.ringId === 'string' && stored.ringId) {
    return { ringKey: stored.ringKey, ringId: stored.ringId }
  }
  if (set.ringKid === period && isRawKey(set.ringKey)) {
    const ringId = typeof set.ringId === 'string' && set.ringId ? set.ringId : ''
    return { ringKey: set.ringKey, ...(ringId ? { ringId } : {}) }
  }
  return null
}

/**
 * Material a bulletin or bundle may expose for one period.
 *
 * Future pre-issued content keys are excluded: a reader who receives this
 * period's bulletin must not learn next month's key in advance.
 */
export function keySetMaterialForPeriod (set, period) {
  if (!set || !isPlainObject(set.keyring)) return null
  const target = String(period || set.ringKid || set.kid || '')
  if (!PERIOD_RE.test(target)) return null
  if (typeof set.keyring[target] !== 'string') return null
  const ring = periodRingFor(set, target)
  if (!ring) return null
  const keyring = {}
  for (const [kid, key] of Object.entries(set.keyring)) {
    if (PERIOD_RE.test(kid) && kid <= target) keyring[kid] = key
  }
  return {
    kid: target,
    keyring,
    ringKid: target,
    ringKey: ring.ringKey,
    ...(ring.ringId ? { ringId: ring.ringId } : {})
  }
}

/** Member and tier material for one period, with future keys filtered out. */
export function vaultMaterialForPeriod (vault, period) {
  const base = keySetMaterialForPeriod(vault, period)
  if (!base) return null
  const tierKeys = {}
  if (vault.tierKeys && isPlainObject(vault.tierKeys)) {
    for (const [tier, set] of Object.entries(vault.tierKeys)) {
      const material = keySetMaterialForPeriod(set, period)
      if (material) tierKeys[tier] = material
    }
  }
  return { ...base, ...(Object.keys(tierKeys).length ? { tierKeys } : {}) }
}

/** The next period the vault has pre-issued, or '' when it has none yet. */
export function vaultPreissuedPeriod (vault, now = new Date()) {
  if (!vault || typeof vault !== 'object') return ''
  const current = periodFor(normalizeDate(now))
  const active = typeof vault.kid === 'string' && PERIOD_RE.test(vault.kid) && vault.kid >= current
    ? vault.kid
    : current
  const next = addPeriod(active)
  if (typeof vault.keyring?.[next] !== 'string') return ''
  if (!periodRingFor(vault, next)) return ''
  return next
}

function prepareKeySet (set, date) {
  const current = periodFor(date)
  const before = JSON.stringify(set)
  const keyring = { ...(set.keyring || {}) }
  const periodRings = {}
  if (isPlainObject(set.periodRings)) {
    for (const [period, ring] of Object.entries(set.periodRings)) {
      periodRings[period] = { ringKey: ring.ringKey, ringId: ring.ringId }
    }
  }
  if (PERIOD_RE.test(String(set.ringKid || '')) && isRawKey(set.ringKey) && !periodRings[set.ringKid]) {
    periodRings[set.ringKid] = {
      ringKey: set.ringKey,
      ringId: typeof set.ringId === 'string' && set.ringId ? set.ringId : randomKey()
    }
  }
  let activeKid = PERIOD_RE.test(String(set.kid || '')) ? set.kid : current
  if (activeKid < current) activeKid = current
  if (typeof keyring[activeKid] !== 'string') keyring[activeKid] = randomKey()
  if (!periodRings[activeKid]) periodRings[activeKid] = { ringKey: randomKey(), ringId: randomKey() }
  const nextKid = addPeriod(activeKid)
  // Pre-issue the next period's content key and ring key so month rollover
  // never needs a fresh export or a publish-blocking passphrase prompt.
  if (typeof keyring[nextKid] !== 'string') keyring[nextKid] = randomKey()
  if (!periodRings[nextKid]) periodRings[nextKid] = { ringKey: randomKey(), ringId: randomKey() }
  const activeRing = periodRings[activeKid]
  const next = {
    ...set,
    kid: activeKid,
    keyring,
    periodRings,
    ringKid: activeKid,
    ringKey: activeRing.ringKey,
    ringId: activeRing.ringId
  }
  return { set: next, changed: JSON.stringify(next) !== before }
}

/**
 * Prepare the vault for the current month and pre-issue the next period.
 *
 * Returns the updated vault and whether anything changed (so callers only
 * re-encrypt storage when needed). Existing keys and rings are never
 * overwritten; a vault behind on periods catches up to the current month.
 */
export function prepareVaultPeriods (vault, { now = new Date() } = {}) {
  assertVaultShape(vault)
  const date = normalizeDate(now)
  const top = prepareKeySet(vault, date)
  let changed = top.changed
  const next = top.set
  if (vault.tierKeys && isPlainObject(vault.tierKeys)) {
    const tierKeys = {}
    for (const [tier, set] of Object.entries(vault.tierKeys)) {
      const prepared = prepareKeySet(set, date)
      if (prepared.changed) changed = true
      tierKeys[tier] = prepared.set
    }
    next.tierKeys = tierKeys
  }
  return { vault: next, changed }
}

export function vaultNeedsPeriodRotation (vault, now = new Date()) {
  if (!vault || typeof vault !== 'object') return false
  const current = periodFor(normalizeDate(now))
  if (typeof vault.kid !== 'string' || !PERIOD_RE.test(vault.kid)) return false
  if (vault.kid >= current) return false
  return !(vault.keyring && typeof vault.keyring[current] === 'string')
}

/**
 * Rotate to a new period: a fresh content key, a fresh ring key and a new kid,
 * while keeping every older keyring entry for the archive.
 *
 * A rotation must never overwrite an existing period key. Overwriting the
 * current period would make every post published with that key undecryptable.
 * The default target is the next period after the vault's current period,
 * catching up to the current month when the vault is behind.
 */
export function rotatePeriod (vault, { kid, now, force = false } = {}) {
  assertVaultShape(vault)
  let nextKid = kid
  if (nextKid === undefined || nextKid === null) {
    const current = periodFor(normalizeDate(now === undefined ? new Date() : now))
    const afterVault = addPeriod(vault.kid || current)
    nextKid = afterVault > current ? afterVault : current
    if (!force) {
      const taken = period => Boolean(
        (vault.keyring && typeof vault.keyring[period] === 'string') ||
        Object.values(vault.tierKeys || {}).some(set => set && set.keyring && typeof set.keyring[period] === 'string')
      )
      while (taken(nextKid)) nextKid = addPeriod(nextKid)
    }
  }
  if (typeof nextKid !== 'string' || !PERIOD_RE.test(nextKid)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The new kid must be YYYY-MM.')
  }
  const rotateSet = (set, label) => {
    if (!force && set.keyring && typeof set.keyring[nextKid] === 'string') {
      throw new VaultCryptoError(
        'VAULT_BAD_INPUT',
        'The ' + nextKid + ' key already exists' + (label ? ' for ' + label : '') +
          '. Rotate to a later period instead of overwriting it.'
      )
    }
    const contentKey = randomKey()
    const nextRing = { ringKey: randomKey(), ringId: randomKey() }
    const periodRings = {}
    if (isPlainObject(set.periodRings)) {
      for (const [period, ring] of Object.entries(set.periodRings)) {
        periodRings[period] = { ringKey: ring.ringKey, ringId: ring.ringId }
      }
    }
    if (PERIOD_RE.test(String(set.ringKid || '')) && isRawKey(set.ringKey) && !periodRings[set.ringKid]) {
      periodRings[set.ringKid] = {
        ringKey: set.ringKey,
        ringId: typeof set.ringId === 'string' && set.ringId ? set.ringId : randomKey()
      }
    }
    periodRings[nextKid] = nextRing
    return {
      ...set,
      kid: nextKid,
      keyring: { ...set.keyring, [nextKid]: contentKey },
      periodRings,
      ringKey: nextRing.ringKey,
      ringKid: nextKid,
      ringId: nextRing.ringId
    }
  }

  const nextVault = rotateSet(vault, '')
  if (!isPlainObject(vault.tierKeys)) return nextVault
  nextVault.tierKeys = Object.fromEntries(
    Object.entries(vault.tierKeys).map(([tier, set]) => [tier, rotateSet(set, 'tier ' + tier)])
  )
  return nextVault
}

/**
 * Ensure the vault has a key set for every named membership tier.
 *
 * Creates only missing tiers and never rotates an existing one: posts already
 * encrypted under a tier key must stay readable. `member` stays in the
 * top-level fields and is ignored here.
 */
export function ensureTierKeys (vault, tiers, { now = new Date() } = {}) {
  assertVaultShape(vault)
  const date = normalizeDate(now)
  const kid = periodFor(date)
  const names = []
  for (const value of Array.isArray(tiers) ? tiers : []) {
    const tier = String(value || '').trim().toLowerCase()
    if (!tier || tier === 'member') continue
    if (!TIER_RE.test(tier)) throw new VaultCryptoError('VAULT_BAD_INPUT', 'A tier id is invalid.')
    if (!names.includes(tier)) names.push(tier)
  }
  const tierKeys = { ...(vault.tierKeys || {}) }
  for (const tier of names) {
    if (tierKeys[tier]) continue
    tierKeys[tier] = {
      kid,
      keyring: { [kid]: randomKey() },
      ringKey: randomKey(),
      ringKid: kid,
      ringId: randomKey()
    }
  }
  return { ...vault, tierKeys }
}

/**
 * Export a reader recovery envelope.
 *
 * Contains `{ account, blog, privateJwk, publicKeyB64 }`, encrypted with the
 * passphrase. The reader should treat the file as the private key itself.
 */
export async function exportReaderRecovery ({ account, blog, privateJwk, publicKeyB64, passphrase } = {}) {
  const readerAccount = normalizeAccount(account)
  const blogAccount = normalizeAccount(blog)
  if (!isPlainObject(privateJwk)) {
    throw new VaultCryptoError('VAULT_BAD_KEY', 'A reader private JWK is required for recovery.')
  }
  if (typeof publicKeyB64 !== 'string' || !publicKeyB64.startsWith('p256:') || publicKeyB64.length < 80) {
    throw new VaultCryptoError('VAULT_BAD_KEY', 'A p256: reader public key is required for recovery.')
  }
  requirePassphrase(passphrase)

  const payload = {
    account: readerAccount,
    blog: blogAccount,
    privateJwk,
    publicKeyB64
  }
  const sealed = await sealPassphraseEnvelope(payload, passphrase, RECOVERY_AAD_PREFIX, {
    iterations: PBKDF2_ITERATIONS
  })

  return {
    v: 1,
    type: READER_RECOVERY_TYPE,
    alg: sealed.alg,
    ...(sealed.comp ? { comp: sealed.comp } : {}),
    kdf: sealed.kdf,
    iv: sealed.iv,
    ct: sealed.ct
  }
}

/** Import a reader recovery envelope (object or JSON text) and decrypt it. */
export async function importReaderRecovery (textOrObject, passphrase) {
  let value = textOrObject
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch (error) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The reader recovery file is not valid JSON.', { cause: error })
    }
  }
  if (!isPlainObject(value)) throw new VaultCryptoError('VAULT_BAD_INPUT', 'The reader recovery file must be an object.')
  if (value.v !== 1 || value.type !== READER_RECOVERY_TYPE) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'Unsupported reader recovery file.')
  }
  const parsed = parseEnvelope(value, 'reader recovery')
  requirePassphrase(passphrase)

  const payload = await openPassphraseEnvelope(parsed, passphrase, RECOVERY_AAD_PREFIX, { label: 'reader recovery' })
  const account = normalizeAccount(payload.account)
  const blog = normalizeAccount(payload.blog)
  if (!isPlainObject(payload.privateJwk) || typeof payload.publicKeyB64 !== 'string') {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The reader recovery payload is incomplete.')
  }
  return { account, blog, privateJwk: payload.privateJwk, publicKeyB64: payload.publicKeyB64 }
}
