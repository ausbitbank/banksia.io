// Automatic relay maintenance for Banksia Vault.
//
// The creator should not need to remember certificate renewal, bundle exports
// or period rotation. This module turns those chores into one idempotent
// "sync" that the dashboard and composer call after actions the author already
// takes: unlocking the vault, rotating a period, and publishing.
//
// Everything here is pure apart from the injected storage and fetch, so the
// network flow can be tested without a Hive node or a relay portal.

import { normalizeAccountName } from 'src/utils/primitives'
import { t } from '../../i18n'

import { createEncryptedRelayBundle, createRelayBundle, randomPassphrase } from './vaultRelay'
import { keySetMaterialForPeriod, periodRingFor, vaultPreissuedPeriod } from './vaultKeys'
import { ignoreError } from 'src/utils/bestEffort'

export const RELAY_STATE_PREFIX = 'banksia_vault_relay:'
export const RELAY_CERT_RENEW_DAYS = 30
export const RELAY_UPLOAD_TIMEOUT_MS = 15000
export const RELAY_PAYMENT_DUE_MS = 3 * 24 * 60 * 60 * 1000

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const PERIOD_RE = /^\d{4}-(?:0[1-9]|1[0-2])$/
const PRODUCT_RE = /^[a-z][a-z0-9.-]{2,15}\/[a-z0-9][a-z0-9._-]{0,255}$/
const HBD_RE = /^(\d+\.\d{3}) HBD$/

function storageOf (storage) {
  if (storage) return storage
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function positive (value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

function milliseconds (value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const text = String(value || '').trim()
  if (!text) return 0
  // Hive history timestamps omit the zone; parse them as UTC like the rest of
  // the Vault history helpers so a summary does not shift by the local offset.
  const time = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(time) ? time : 0
}

function defaultState () {
  return {
    v: 1,
    relayAccount: '',
    portalUrl: '',
    uploadedPeriod: '',
    uploadedAt: '',
    certExpiresAt: '',
    certRenewalQueuedAt: '',
    provider: '',
    providerHours: 0,
    selfHosted: false,
    pendingUpload: false,
    uploadedPreissuePeriod: '',
    bundleEncryption: '',
    lastClaim: '',
    lastError: ''
  }
}

function cleanState (value) {
  const base = defaultState()
  if (!value || typeof value !== 'object') return base
  const relayAccount = normalizeAccountName(value.relayAccount)
  const portalUrl = normalizePortalUrl(value.portalUrl)
  const uploadedPeriod = PERIOD_RE.test(String(value.uploadedPeriod || ''))
    ? String(value.uploadedPeriod)
    : ''
  const uploadedPreissuePeriod = PERIOD_RE.test(String(value.uploadedPreissuePeriod || ''))
    ? String(value.uploadedPreissuePeriod)
    : ''
  const bundleEncryption = ['public-key', 'passphrase'].includes(value.bundleEncryption)
    ? value.bundleEncryption
    : ''
  const provider = PRODUCT_RE.test(String(value.provider || '').toLowerCase())
    ? String(value.provider).toLowerCase()
    : ''
  return {
    v: 1,
    relayAccount: ACCOUNT_RE.test(relayAccount) ? relayAccount : '',
    portalUrl,
    uploadedPeriod,
    uploadedAt: milliseconds(value.uploadedAt) ? new Date(milliseconds(value.uploadedAt)).toISOString() : '',
    certExpiresAt: milliseconds(value.certExpiresAt) ? new Date(milliseconds(value.certExpiresAt)).toISOString() : '',
    certRenewalQueuedAt: milliseconds(value.certRenewalQueuedAt)
      ? new Date(milliseconds(value.certRenewalQueuedAt)).toISOString()
      : '',
    provider,
    providerHours: Math.min(8760, Math.round(positive(value.providerHours))),
    selfHosted: value.selfHosted === true,
    pendingUpload: value.pendingUpload === true,
    uploadedPreissuePeriod,
    bundleEncryption,
    lastClaim: ['paid', 'unpaid', 'unknown'].includes(value.lastClaim) ? value.lastClaim : '',
    lastError: typeof value.lastError === 'string' ? value.lastError.slice(0, 240) : ''
  }
}

/** A valid HTTPS portal origin, or '' when the value is not usable. */
export function normalizePortalUrl (value) {
  const text = String(value || '').trim()
  if (!text) return ''
  try {
    const url = new URL(text)
    if (url.protocol !== 'https:' || url.username || url.password) return ''
    return url.toString().replace(/\/+$/, '')
  } catch {
    return ''
  }
}

export function relayStateKey (account) {
  return RELAY_STATE_PREFIX + normalizeAccountName(account)
}

/** Per-device relay connection state. Never contains keys or passphrases. */
export function readRelayState (account, storage = null) {
  const target = storageOf(storage)
  const name = normalizeAccountName(account)
  if (!target || !ACCOUNT_RE.test(name)) return defaultState()
  try {
    const raw = target.getItem(relayStateKey(name))
    if (!raw) return defaultState()
    return cleanState(JSON.parse(raw))
  } catch {
    return defaultState()
  }
}

/** Merge a patch into the stored state and return the result. */
export function writeRelayState (account, patch = {}, storage = null) {
  const target = storageOf(storage)
  const name = normalizeAccountName(account)
  const next = cleanState({ ...readRelayState(name, target), ...(patch || {}) })
  if (!target || !ACCOUNT_RE.test(name)) return next
  try {
    target.setItem(relayStateKey(name), JSON.stringify(next))
  } catch {
    // Private mode or a full quota: the in-memory value is still returned.
    ignoreError()
  }
  return next
}

export function clearRelayState (account, storage = null) {
  const target = storageOf(storage)
  const name = normalizeAccountName(account)
  if (!target || !ACCOUNT_RE.test(name)) return
  try {
    target.removeItem(relayStateKey(name))
  } catch {
    // Nothing to clear.
    ignoreError()
  }
}

/**
 * True when the relay holds a bundle older than the unlocked vault. A stale
 * bundle still covers the archive; it only misses content keys created by a
 * later period rotation.
 */
export function relayNeedsBundle ({ state, vault, now = new Date() } = {}) {
  if (!vault || typeof vault !== 'object') return false
  const ringKid = String(vault.ringKid || vault.kid || '')
  if (!PERIOD_RE.test(ringKid)) return false
  const stored = state && typeof state === 'object' ? state : {}
  if (stored.pendingUpload === true || String(stored.uploadedPeriod || '') !== ringKid) return true
  const preissued = vaultPreissuedPeriod(vault, now)
  if (preissued && stored.bundleEncryption !== 'passphrase' &&
    String(stored.uploadedPreissuePeriod || '') !== preissued) {
    return true
  }
  return false
}

/** True when a still-valid certificate is inside the renewal window. */
export function relayCertificateRenewalDue (certStatus, { now = Date.now(), days = RELAY_CERT_RENEW_DAYS } = {}) {
  if (!certStatus || certStatus.state !== 'valid' || !certStatus.expiresAt) return false
  const expires = milliseconds(certStatus.expiresAt)
  if (!expires) return false
  const window = Math.max(1, Number(days) || RELAY_CERT_RENEW_DAYS) * 86400000
  return expires - now <= window
}

/**
 * One status for the author-facing card.
 *
 * States: off, fix, payment, refresh, on. Only `on` needs no explanation.
 */
export function relayServiceStatus ({ configured = false, certStatus = null, state = null, vault = null, selfHosted = false, payment = null, now = new Date() } = {}) {
  const stored = state && typeof state === 'object' ? state : {}
  if (!configured) {
    return {
      state: 'off',
      tone: 'neutral',
      label: t('vaultSettings.off'),
      detail: t('vaultRelaySync.offDetail')
    }
  }
  const certificate = certStatus || {}
  if (certificate.state !== 'valid') {
    const expired = certificate.state === 'expired'
    return {
      state: 'fix',
      tone: 'negative',
      label: t('keyBackupVerifierCard.needsAttention'),
      detail: expired
        ? t('vaultRelaySync.certExpiredDetail')
        : t('vaultRelaySync.certInactiveDetail')
    }
  }
  if (selfHosted) {
    return {
      state: 'self',
      tone: 'positive',
      label: t('vaultRelaySync.selfHosted'),
      detail: t('vaultRelaySync.selfHostedDetail')
    }
  }
  if (stored.lastClaim === 'unpaid') {
    if (!(payment && payment.found && !payment.amountShort && !payment.overdue)) {
      const detail = payment && payment.found
        ? (payment.amountShort
            ? t('vaultRelaySync.paymentShort', { amount: payment.amountLabel, expected: payment.expectedLabel })
            : t('vaultRelaySync.paymentOverdue', { amount: payment.amountLabel }))
        : t('vaultRelaySync.paymentNotFound')
      return {
        state: 'payment',
        tone: 'warning',
        label: t('vaultRelaySync.paymentNeeded'),
        detail
      }
    }
  }
  if (relayNeedsBundle({ state: stored, vault, now })) {
    const pending = stored.pendingUpload === true
    return {
      state: 'refresh',
      tone: 'warning',
      label: t('vaultRelaySync.refreshNeeded'),
      detail: pending
        ? t('vaultRelaySync.uploadUnfinished')
        : t('vaultRelaySync.keysWaiting')
    }
  }
  const uploaded = milliseconds(stored.uploadedAt)
  return {
    state: 'on',
    tone: 'positive',
    label: t('blogSettings.on'),
    detail: uploaded
      ? t('vaultRelaySync.lastRefreshed', { date: new Date(uploaded).toISOString().slice(0, 10) })
      : t('vaultRelaySync.grantsAutomatic')
  }
}

async function requestJson (fetchImpl, url, init, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller && timeoutMs
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null
  try {
    const response = await fetchImpl(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {})
    })
    const body = await response.json().catch(() => ({}))
    return { response, body: body && typeof body === 'object' ? body : {} }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Ask the portal for a one-time upload token. The portal verifies the creator's
 * on-chain relay payment on every call, so no long-lived credential is stored.
 */
export async function claimRelayUpload ({ portalUrl, blog, fetchImpl = null, timeoutMs = RELAY_UPLOAD_TIMEOUT_MS } = {}) {
  const portal = normalizePortalUrl(portalUrl)
  const name = normalizeAccountName(blog)
  const request = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null)
  if (!portal || !ACCOUNT_RE.test(name)) {
    return { ok: false, reason: 'portal', message: t('vaultRelaySync.chooseUploadUrl') }
  }
  if (!request) return { ok: false, reason: 'network', message: t('vaultRelaySync.browserCannotContact') }
  try {
    const { response, body } = await requestJson(request, portal + '/api/claim', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ blog: name })
    }, timeoutMs)
    if (response.status === 404) {
      return {
        ok: false,
        reason: 'payment',
        status: 404,
        message: body.error || t('vaultRelaySync.noPaymentFound', { account: name })
      }
    }
    if (!response.ok || !body.ok || typeof body.token !== 'string' || !body.token) {
      return {
        ok: false,
        reason: 'portal',
        status: response.status,
        message: body.error || t('vaultRelaySync.portalRejected')
      }
    }
    return { ok: true, token: body.token }
  } catch (error) {
    return {
      ok: false,
      reason: 'network',
      message: error && error.name === 'AbortError'
        ? t('vaultRelaySync.portalTimeout')
        : t('vaultRelaySync.portalUnreachable')
    }
  }
}

/** Send an encrypted bundle with a claim token. */
export async function uploadRelayBundle ({
  portalUrl,
  token,
  bundle,
  passphrase,
  fetchImpl = null,
  timeoutMs = RELAY_UPLOAD_TIMEOUT_MS
} = {}) {
  const portal = normalizePortalUrl(portalUrl)
  const request = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null)
  const publicKeyBundle = Boolean(bundle && typeof bundle === 'object' && bundle.v === 2)
  if (!portal || typeof token !== 'string' || !token || !bundle ||
    (!publicKeyBundle && (typeof passphrase !== 'string' || !passphrase))) {
    return { ok: false, reason: 'portal', message: t('vaultRelaySync.uploadMissing') }
  }
  if (!request) return { ok: false, reason: 'network', message: t('vaultRelaySync.browserCannotContact') }
  try {
    const { response, body } = await requestJson(request, portal + '/api/upload', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(publicKeyBundle ? { token, bundle } : { token, bundle, passphrase })
    }, timeoutMs)
    if (response.status === 409) {
      return {
        ok: false,
        reason: 'token',
        status: 409,
        message: body.error || t('vaultRelaySync.uploadUsed')
      }
    }
    if (!response.ok || !body.ok) {
      return {
        ok: false,
        reason: 'upload',
        status: response.status,
        message: body.error || t('vaultRelaySync.uploadRejected')
      }
    }
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      reason: 'network',
      message: error && error.name === 'AbortError'
        ? t('vaultRelaySync.uploadTimeout')
        : t('vaultRelaySync.portalUnreachable')
    }
  }
}

/**
 * Build, claim and upload the current period bundle in one call.
 *
 * The returned object is safe to persist: it never includes the bundle, its
 * passphrase or any key material.
 */
export async function syncRelayBundle ({
  blog,
  relayAccount,
  vault,
  portalUrl,
  ringId = '',
  relayPublicKey = null,
  fetchImpl = null,
  now = new Date()
} = {}) {
  const owner = normalizeAccountName(blog)
  const relay = normalizeAccountName(relayAccount)
  const portal = normalizePortalUrl(portalUrl)
  if (!ACCOUNT_RE.test(owner) || !ACCOUNT_RE.test(relay)) {
    return { ok: false, reason: 'input', message: t('vaultRelaySync.inputAccounts') }
  }
  if (!portal) return { ok: false, reason: 'portal', message: t('vaultRelaySync.chooseUploadUrl') }
  if (!vault || typeof vault !== 'object' || !vault.keyring || typeof vault.ringKey !== 'string') {
    return { ok: false, reason: 'vault', message: t('vaultRelaySync.unlockFirst') }
  }
  const period = String(vault.ringKid || vault.kid || '')
  if (!PERIOD_RE.test(period)) {
    return { ok: false, reason: 'vault', message: t('vaultRelaySync.noPeriod') }
  }
  const preissuedPeriod = vaultPreissuedPeriod(vault, now)
  const activeRing = periodRingFor(vault, period)
  const activeMaterial = keySetMaterialForPeriod(vault, period)
  if (!activeRing || !activeMaterial) {
    return { ok: false, reason: 'vault', message: t('vaultRelaySync.noPeriod') }
  }
  const activeRingId = ringId || activeRing.ringId || ''

  const publicKeyUpload = Boolean(relayPublicKey)
  let passphrase = ''
  let bundle
  try {
    if (publicKeyUpload) {
      bundle = await createEncryptedRelayBundle({
        blog: owner,
        relayAccount: relay,
        keyring: vault.keyring,
        ringKid: vault.ringKid || period,
        ringKey: activeRing.ringKey,
        period,
        ringId: activeRingId,
        periodRings: vault.periodRings,
        tierKeys: vault.tierKeys,
        relayPublicKey,
        now
      })
    } else {
      passphrase = randomPassphrase()
      const tierKeys = {}
      if (vault.tierKeys && typeof vault.tierKeys === 'object') {
        for (const [tier, set] of Object.entries(vault.tierKeys)) {
          const material = keySetMaterialForPeriod(set, period)
          if (material) tierKeys[tier] = material
        }
      }
      bundle = await createRelayBundle({
        blog: owner,
        relayAccount: relay,
        keyring: activeMaterial.keyring,
        ringKid: period,
        ringKey: activeRing.ringKey,
        period,
        ringId: activeRingId,
        tierKeys: Object.keys(tierKeys).length ? tierKeys : undefined,
        passphrase,
        now
      })
    }
  } catch (error) {
    return {
      ok: false,
      reason: 'vault',
      message: error && error.message ? error.message : t('vaultRelaySync.encryptFailed')
    }
  }

  const claim = await claimRelayUpload({ portalUrl: portal, blog: owner, fetchImpl })
  if (!claim.ok) return claim
  const upload = await uploadRelayBundle({
    portalUrl: portal,
    token: claim.token,
    bundle,
    passphrase,
    fetchImpl
  })
  if (!upload.ok) return upload
  return {
    ok: true,
    period,
    relayAccount: relay,
    portalUrl: portal,
    encryption: publicKeyUpload ? 'public-key' : 'passphrase',
    preissuedPeriod: publicKeyUpload ? preissuedPeriod : '',
    uploadedAt: (now instanceof Date ? now : new Date(now)).toISOString()
  }
}

function paymentRecord (row) {
  if (Array.isArray(row) && row.length >= 2 && row[1] && typeof row[1] === 'object') {
    const record = row[1]
    return {
      op: Array.isArray(record.op) ? record.op : null,
      timestamp: record.timestamp,
      trxid: record.trx_id || record.trxId || ''
    }
  }
  if (row && typeof row === 'object' && Array.isArray(row.op)) {
    return { op: row.op, timestamp: row.timestamp, trxid: row.trx_id || row.trxId || '' }
  }
  return null
}

/**
 * Newest payment from the creator to a managed relay provider.
 *
 * The relay provider is a HOM subscription, so the payment memo carries the
 * provider's `author/permlink` product reference. Returns a display summary,
 * never a credential.
 */
export function relayPaymentSummary (rows, {
  blog,
  provider,
  product,
  recurrenceHours = 0,
  expectedAmount = '',
  now = Date.now()
} = {}) {
  const owner = normalizeAccountName(blog)
  const payee = normalizeAccountName(provider)
  const ref = String(product || '').trim().toLowerCase()
  const expected = typeof expectedAmount === 'string' ? expectedAmount.match(HBD_RE) : null
  if (!ACCOUNT_RE.test(owner) || !ACCOUNT_RE.test(payee)) return null
  const list = Array.isArray(rows) ? rows : []
  let best = null
  for (const row of list) {
    const record = paymentRecord(row)
    if (!record || !record.op) continue
    const [name, body] = record.op
    if (!['transfer', 'recurrent_transfer', 'fill_recurrent_transfer'].includes(name)) continue
    if (!body || typeof body !== 'object') continue
    if (normalizeAccountName(body.from) !== owner || normalizeAccountName(body.to) !== payee) continue
    const amount = typeof body.amount === 'string' ? body.amount.match(HBD_RE) : null
    if (!amount || Number(amount[1]) <= 0) continue
    if (ref) {
      let memo
      try { memo = JSON.parse(String(body.memo || '')) } catch { continue }
      if (!memo || typeof memo !== 'object') continue
      if (String(memo.product || '').toLowerCase() !== ref) continue
    }
    const at = milliseconds(record.timestamp)
    if (!at) continue
    if (best && best.at >= at) continue
    const recurrence = name === 'recurrent_transfer'
      ? Math.min(8760, Math.round(positive(body.recurrence)))
      : Math.min(8760, Math.round(positive(recurrenceHours)))
    best = {
      at,
      timestamp: new Date(at).toISOString(),
      trxid: String(record.trxid || ''),
      type: name,
      amountLabel: amount[0],
      amountValue: Number(amount[1]),
      recurrenceHours: recurrence
    }
  }
  if (!best) return null
  const paidUntil = best.recurrenceHours ? best.at + best.recurrenceHours * 3600000 : 0
  const amountShort = Boolean(expected && best.amountValue < Number(expected[1]))
  return {
    found: true,
    at: best.at,
    timestamp: best.timestamp,
    trxid: best.trxid,
    type: best.type,
    amountLabel: best.amountLabel,
    amountValue: best.amountValue,
    expectedLabel: expected ? expected[0] : '',
    amountShort,
    recurrenceHours: best.recurrenceHours,
    paidUntil,
    overdue: Boolean(paidUntil && now > paidUntil),
    dueSoon: Boolean(paidUntil && now <= paidUntil && paidUntil - now <= RELAY_PAYMENT_DUE_MS)
  }
}
