// Local-first merchant till ledger.
//
// Everything here is a pure operation over an in-memory ledger plus a small
// localStorage persistence layer. Nothing in this module signs, queues,
// broadcasts or talks to a wallet; the page only adds a refund transfer to the
// signing queue after an explicit user click.

import { csvCell } from '../../utils/csv'
import { normalizeAccount, isValidHiveAccount } from '../lightning'
import { t } from '../../i18n'

export const TILL_STORAGE_KEY = 'banksia.till.v1'
export const TILL_VERSION = 1
export const TILL_MAX_SALES = 500
export const TILL_MAX_CATALOG = 200
export const TILL_MAX_SALE_ITEMS = 100
export const TILL_MAX_TRANSFERS = 2000

export const TILL_ASSETS = ['HBD', 'HIVE', 'SATS', 'USD']
export const TILL_SALE_STATUSES = ['open', 'invoice', 'paid', 'unmatched', 'void', 'refunded']
export const TILL_METHODS = ['bridge', 'manual']

export const TILL_STATUS_LABELS = {
  get open () { return t('shortFormCard.open') },
  get invoice () { return t('till.status.invoiced') },
  get paid () { return t('lightningInvoiceCard.paid') },
  get unmatched () { return t('basisPage.unmatched') },
  get void () { return t('till.status.void') },
  get refunded () { return t('till.status.refunded') }
}

const SALE_REF_RE = /^TILL-\d{8}-\d{4,}$/
const ASSET_DECIMALS = { HBD: 3, HIVE: 3, SATS: 0, USD: 2 }
const CSV_HEADER_ALIASES = {
  txId: ['txid', 'tx_id', 'trx_id', 'transactionid', 'transaction', 'hash'],
  from: ['from', 'sender', 'fromaccount', 'payer'],
  to: ['to', 'recipient', 'toaccount', 'receiver'],
  amount: ['amount', 'value'],
  asset: ['asset', 'currency', 'symbol', 'ticker'],
  memo: ['memo', 'note', 'message'],
  timestamp: ['timestamp', 'time', 'date', 'created', 'createdat'],
  block: ['block', 'blocknum'],
  opInTrx: ['opintrx', 'opin']
}

/** How many decimal places a Till asset uses. Unknown assets fall back to 3. */
export function assetDecimals (asset) {
  return ASSET_DECIMALS[String(asset || '').toUpperCase()] ?? 3
}

/** Canonical supported asset, or '' when invalid. */
export function normalizeTillAsset (value) {
  const asset = String(value || '').trim().toUpperCase()
  return TILL_ASSETS.includes(asset) ? asset : ''
}

/** Map a POS currency (sats/hbd/hive/usd) to a Till asset. */
export function tillAssetFromPosCurrency (value) {
  const key = String(value || '').trim().toLowerCase()
  if (key === 'sats') return 'SATS'
  if (key === 'hbd') return 'HBD'
  if (key === 'hive') return 'HIVE'
  if (key === 'usd') return 'USD'
  return ''
}

/** Human label for a stored sale status. */
export function tillStatusLabel (status) {
  return TILL_STATUS_LABELS[status] || String(status || '')
}

/** Round an amount to the asset's decimals without returning -0. */
export function roundTillAmount (value, asset = 'HBD') {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const decimals = assetDecimals(asset)
  const factor = 10 ** decimals
  const sign = number < 0 ? -1 : 1
  const rounded = (sign * Math.round(Math.abs(number) * factor + Number.EPSILON)) / factor
  return rounded === 0 ? 0 : rounded
}

/** Display an amount as `"12.500 HBD"` (or just the number if no asset). */
export function tillAmountLabel (value, asset = '') {
  const cleanAsset = normalizeTillAsset(asset)
  const decimals = assetDecimals(cleanAsset || asset)
  const amount = Number(value)
  const safe = Number.isFinite(amount) ? amount : 0
  const text = safe.toFixed(decimals)
  return cleanAsset ? `${text} ${cleanAsset}` : text
}

/** Alias used by the page for consistent formatting. */
export function formatTillAmount (value, asset = '') {
  return tillAmountLabel(value, asset)
}

function amountUnits (value, asset) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.round(number * (10 ** assetDecimals(asset)))
}

function unitsToAmount (units, asset) {
  const value = units / (10 ** assetDecimals(asset))
  return roundTillAmount(value, asset)
}

/** UTC calendar day (`YYYY-MM-DD`) for a timestamp. */
export function tillDateKey (value) {
  const ms = typeof value === 'number' ? value : parseTimestamp(value)
  if (!ms) return ''
  return new Date(ms).toISOString().slice(0, 10)
}

function parseTimestamp (value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.floor(value)
  if (typeof value === 'string' && value.trim()) {
    const text = value.trim()
    const numeric = Number(text)
    if (Number.isFinite(numeric) && numeric > 0 && /^\d+$/.test(text)) {
      // Hive timestamps are ISO strings; a plain small number is treated as
      // already-millisecond only when it looks like one.
      return numeric > 1e11 ? Math.floor(numeric) : Math.floor(numeric * 1000)
    }
    const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return 0
}

function safeNow (value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.floor(value)
  if (typeof value === 'string') {
    const parsed = parseTimestamp(value)
    if (parsed) return parsed
  }
  return Date.now()
}

function stripControlChars (value) {
  let out = ''
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      out += value[index]
    }
  }
  return out
}

function cleanText (value, max = 120) {
  if (value === null || value === undefined) return ''
  return stripControlChars(String(value)).trim().slice(0, max)
}

function normalizeDateKey (value) {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : ''
  }
  if (typeof value === 'number') {
    return value > 0 ? new Date(value).toISOString().slice(0, 10) : ''
  }
  const text = String(value || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const parsed = Date.parse(text + 'T00:00:00Z')
    return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : ''
  }
  const parsed = parseTimestamp(text)
  return parsed ? new Date(parsed).toISOString().slice(0, 10) : ''
}

function normalizeStoredAccount (value) {
  const account = normalizeAccount(value)
  return isValidHiveAccount(account) ? account : ''
}

function normalizeMethod (value, fallback = 'bridge') {
  const method = String(value || '').trim().toLowerCase()
  if (TILL_METHODS.includes(method)) return method
  return TILL_METHODS.includes(fallback) ? fallback : 'bridge'
}

function normalizePositiveNumber (value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

function normalizeCatalogPrice (rawPrice) {
  if (!rawPrice || typeof rawPrice !== 'object' || Array.isArray(rawPrice)) return null
  const asset = normalizeTillAsset(rawPrice.asset)
  const amount = normalizePositiveNumber(rawPrice.amount)
  if (!asset || !amount) return null
  const rounded = roundTillAmount(amount, asset)
  if (!(rounded > 0)) return null
  return { asset, amount: rounded }
}

function normalizeStoredItem (raw, { now = Date.now() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const id = cleanText(raw.id, 80)
  const name = cleanText(raw.name, 120)
  const price = normalizeCatalogPrice(raw.price)
  if (!id || !name || !price) return null
  const createdAt = parseTimestamp(raw.createdAt) || now
  const updatedAt = parseTimestamp(raw.updatedAt) || createdAt
  const revision = Number.isInteger(Number(raw.revision)) && Number(raw.revision) >= 0
    ? Math.floor(Number(raw.revision))
    : 0
  const sku = cleanText(raw.sku, 64)
  const item = {
    id,
    name,
    ...(sku ? { sku } : {}),
    price,
    active: raw.active !== false,
    createdAt,
    updatedAt,
    revision
  }
  return item
}

function normalizeInvoiceRecord (raw) {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'string') {
    const paymentRequest = cleanText(raw, 2048)
    return paymentRequest ? { paymentRequest } : null
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) return null
  const rHash = cleanText(raw.rHash ?? raw.r_hash, 160)
  const paymentHash = cleanText(raw.paymentHash ?? raw.payment_hash, 160)
  const paymentRequest = cleanText(raw.paymentRequest ?? raw.payment_request, 2048)
  const invoice = {}
  if (rHash) invoice.rHash = rHash
  if (paymentHash) invoice.paymentHash = paymentHash
  if (paymentRequest) invoice.paymentRequest = paymentRequest
  if (!invoice.rHash && !invoice.paymentRequest) return null

  const amountSats = Number(raw.amountSats ?? raw.amount_sats ?? raw.sats_amount)
  if (Number.isFinite(amountSats) && amountSats >= 0) invoice.amountSats = Math.round(amountSats)
  const feeSats = Number(raw.feeSats ?? raw.fee_sats)
  if (Number.isFinite(feeSats) && feeSats >= 0) invoice.feeSats = Math.round(feeSats)
  const memo = cleanText(raw.memo, 280)
  if (memo) invoice.memo = memo
  const expiresAt = Number(raw.expiresAt ?? raw.expires_at)
  if (Number.isFinite(expiresAt) && expiresAt > 0) invoice.expiresAt = Math.floor(expiresAt)
  return invoice
}

function normalizePayment (raw, saleAsset) {
  const payment = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return payment
  if (TILL_METHODS.includes(raw.method)) payment.method = raw.method
  const txId = cleanText(raw.txId ?? raw.txid ?? raw.tx_id, 160)
  if (txId && !/^0+$/.test(txId)) payment.txId = txId
  const from = normalizeStoredAccount(raw.from)
  if (from) payment.from = from
  const amount = normalizePositiveNumber(raw.amount)
  if (amount) {
    const asset = normalizeTillAsset(raw.asset) || saleAsset
    if (asset) {
      const rounded = roundTillAmount(amount, asset)
      if (rounded > 0) {
        payment.amount = rounded
        payment.asset = asset
      }
    }
  }
  const matchedAt = parseTimestamp(raw.matchedAt)
  if (matchedAt) payment.matchedAt = matchedAt
  return payment
}

function normalizeStoredSale (raw, { account = '', now = Date.now() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const id = cleanText(raw.id, 100)
  const saleRef = String(raw.saleRef || '').trim().toUpperCase()
  if (!id || !SALE_REF_RE.test(saleRef)) return null
  const createdAt = parseTimestamp(raw.createdAt) || now
  const totalRaw = raw.total && typeof raw.total === 'object' && !Array.isArray(raw.total) ? raw.total : {}
  const asset = normalizeTillAsset(totalRaw.asset)
  const rawTotal = Number(totalRaw.amount)
  if (!asset || !Number.isFinite(rawTotal) || rawTotal === 0) return null
  const total = { asset, amount: roundTillAmount(rawTotal, asset) }
  if (!total.amount) return null

  if (!Array.isArray(raw.items) || raw.items.length === 0) return null
  const items = []
  for (const rawItem of raw.items) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue
    const name = cleanText(rawItem.name, 120)
    const quantity = Number(rawItem.quantity)
    const unitPrice = Number(rawItem.unitPrice)
    const subtotalRaw = Number(rawItem.subtotal)
    if (!name) continue
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) continue
    if (!Number.isFinite(unitPrice) || unitPrice < 0) continue
    if (!Number.isFinite(subtotalRaw)) continue
    const itemId = cleanText(rawItem.itemId, 80)
    const line = {
      ...(itemId ? { itemId } : {}),
      name,
      quantity,
      unitPrice: roundTillAmount(unitPrice, asset),
      subtotal: roundTillAmount(subtotalRaw, asset)
    }
    items.push(line)
  }
  if (!items.length) return null

  const status = TILL_SALE_STATUSES.includes(raw.status) ? raw.status : null
  if (!status) return null

  const sale = {
    id,
    saleRef,
    createdAt,
    items,
    total,
    memo: cleanText(raw.memo, 300),
    status,
    payment: normalizePayment(raw.payment, asset)
  }
  const saleAccount = normalizeStoredAccount(raw.account) || normalizeStoredAccount(account)
  if (saleAccount) sale.account = saleAccount
  const invoice = normalizeInvoiceRecord(raw.invoice)
  if (invoice) sale.invoice = invoice
  const refundOf = cleanText(raw.refundOf, 100)
  if (refundOf) sale.refundOf = refundOf
  const refundedAt = parseTimestamp(raw.refundedAt)
  if (refundedAt) sale.refundedAt = refundedAt
  const refundReason = cleanText(raw.refundReason, 300)
  if (refundReason) sale.refundReason = refundReason
  const voidedAt = parseTimestamp(raw.voidedAt)
  if (voidedAt) sale.voidedAt = voidedAt
  const voidReason = cleanText(raw.voidReason, 300)
  if (voidReason) sale.voidReason = voidReason
  const unmatchedReason = cleanText(raw.unmatchedReason, 300)
  if (unmatchedReason) sale.unmatchedReason = unmatchedReason
  const derivedUpdatedAt = Math.max(
    createdAt,
    parseTimestamp(raw.updatedAt) || 0,
    sale.payment?.matchedAt || 0,
    sale.refundedAt || 0,
    sale.voidedAt || 0
  )
  sale.updatedAt = derivedUpdatedAt
  const revision = Number(raw.revision)
  sale.revision = Number.isInteger(revision) && revision >= 0 ? Math.floor(revision) : 0
  return sale
}

export function emptyTillLedger (account = '', defaultAsset = 'HBD') {
  const name = normalizeAccount(account)
  return {
    version: TILL_VERSION,
    account: name,
    settings: {
      account: name,
      defaultAsset: normalizeTillAsset(defaultAsset) || 'HBD',
      nextNumber: 1
    },
    catalog: [],
    sales: [],
    updatedAt: 0,
    revision: 0
  }
}

/** Normalize untrusted/stored data into a bounded, valid ledger. */
export function normalizeTillLedger (raw, { account = '', now = Date.now() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptyTillLedger(account)
  }
  const rawSettings = raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings)
    ? raw.settings
    : {}
  const ledgerAccount = normalizeStoredAccount(account) || normalizeStoredAccount(raw.account) || normalizeStoredAccount(rawSettings.account)
  const defaultAsset = normalizeTillAsset(rawSettings.defaultAsset) || 'HBD'

  const catalog = []
  const seenItems = new Set()
  const rawCatalog = Array.isArray(raw.catalog) ? raw.catalog : []
  for (const rawItem of rawCatalog) {
    if (catalog.length >= TILL_MAX_CATALOG) break
    const item = normalizeStoredItem(rawItem, { now })
    if (!item || seenItems.has(item.id)) continue
    seenItems.add(item.id)
    catalog.push(item)
  }

  const normalizedSales = []
  const seenSales = new Set()
  const rawSales = Array.isArray(raw.sales) ? raw.sales : []
  const scanSales = rawSales.slice(0, TILL_MAX_SALES * 4)
  for (const rawSale of scanSales) {
    const sale = normalizeStoredSale(rawSale, { account: ledgerAccount, now })
    if (!sale || seenSales.has(sale.id)) continue
    seenSales.add(sale.id)
    normalizedSales.push(sale)
  }
  normalizedSales.sort((a, b) => b.createdAt - a.createdAt || String(b.id).localeCompare(String(a.id)))
  const sales = normalizedSales.slice(0, TILL_MAX_SALES)

  let nextNumber = Math.max(1, Math.floor(Number(rawSettings.nextNumber) || 1))
  for (const sale of sales) {
    const match = sale.saleRef.match(/-(\d+)$/)
    const number = match ? Number(match[1]) : 0
    if (Number.isFinite(number) && number >= nextNumber) nextNumber = number + 1
  }

  const rawRevision = Number(raw.revision)
  return {
    version: TILL_VERSION,
    account: ledgerAccount,
    settings: {
      account: ledgerAccount,
      defaultAsset,
      nextNumber
    },
    catalog,
    sales,
    updatedAt: parseTimestamp(raw.updatedAt) || 0,
    revision: Number.isInteger(rawRevision) && rawRevision >= 0 ? Math.floor(rawRevision) : 0
  }
}

// ---------------------------------------------------------------------------
// localStorage persistence
// ---------------------------------------------------------------------------

export function tillStorageKey (account) {
  const name = normalizeAccount(account)
  return `${TILL_STORAGE_KEY}:${name || 'guest'}`
}

function storageOptions (options) {
  if (options === null) return { storage: null }
  if (options && typeof options === 'object' && (
    typeof options.getItem === 'function' ||
    typeof options.get === 'function' ||
    typeof options.setItem === 'function' ||
    typeof options.set === 'function'
  )) {
    return { storage: options }
  }
  return options && typeof options === 'object' ? options : {}
}

function resolveStorage (storage) {
  if (storage !== undefined) return storage
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function readRaw (storage, key) {
  try {
    if (typeof storage.getItem === 'function') return storage.getItem(key)
    if (typeof storage.get === 'function') return storage.get(key)
  } catch {
    return null
  }
  return null
}

function writeRaw (storage, key, value) {
  try {
    if (typeof storage.setItem === 'function') {
      storage.setItem(key, value)
      return true
    }
    if (typeof storage.set === 'function') {
      storage.set(key, value)
      return true
    }
  } catch {
    return false
  }
  return false
}

/** Load one account's local ledger. Corrupt or missing data returns an empty ledger. */
export function loadTillLedger (account, options = {}) {
  const opts = storageOptions(options)
  const name = normalizeStoredAccount(account)
  if (!name) return emptyTillLedger(account)
  const storage = resolveStorage(opts.storage)
  if (!storage) return emptyTillLedger(name)
  const rawText = readRaw(storage, tillStorageKey(name))
  if (!rawText) return emptyTillLedger(name)
  let parsed
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return emptyTillLedger(name)
  }
  return normalizeTillLedger(parsed, { account: name, now: safeNow(opts.now) })
}

function entityUpdatedAt (entity) {
  return parseTimestamp(entity?.updatedAt) || 0
}

function compareEntityVersions (a, b) {
  const aRevision = Math.max(0, Math.floor(Number(a?.revision) || 0))
  const bRevision = Math.max(0, Math.floor(Number(b?.revision) || 0))
  if (aRevision !== bRevision) return aRevision - bRevision
  // Revision 0 marks legacy records written before per-entity revisions; use
  // updatedAt only for those. Real revisions must never be overwritten by a
  // same-revision edit from another tab even if its clock is later.
  if (aRevision === 0) return entityUpdatedAt(a) - entityUpdatedAt(b)
  return 0
}

function sameEntity (a, b) {
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

function mergeEntityLists (localList, remoteList, kind, conflicts) {
  const merged = new Map()
  for (const entity of Array.isArray(localList) ? localList : []) {
    if (entity && entity.id) merged.set(entity.id, entity)
  }
  for (const remote of Array.isArray(remoteList) ? remoteList : []) {
    if (!remote || !remote.id) continue
    if (!merged.has(remote.id)) {
      merged.set(remote.id, remote)
      continue
    }
    const local = merged.get(remote.id)
    if (sameEntity(local, remote)) continue
    const comparison = compareEntityVersions(local, remote)
    if (comparison > 0) continue
    if (comparison < 0) {
      merged.set(remote.id, remote)
      continue
    }
    // Same entity revision with different contents: both tabs edited from the
    // same base. Reject instead of letting one tab clobber the other.
    conflicts.push({ kind, id: remote.id })
    merged.set(remote.id, remote)
  }
  return [...merged.values()]
}

function resolveDuplicateSaleRefs (sales, nextNumber, now) {
  const ordered = sales.slice().sort((a, b) => b.createdAt - a.createdAt || String(b.id).localeCompare(String(a.id)))
  const used = new Set()
  let number = Math.max(1, Math.floor(Number(nextNumber) || 1))
  let changed = false
  const resolved = ordered.map(sale => {
    if (!used.has(sale.saleRef)) {
      used.add(sale.saleRef)
      return sale
    }
    const datePart = tillDateKey(sale.createdAt || now).replace(/-/g, '')
    let saleRef
    do {
      saleRef = `TILL-${datePart}-${String(number).padStart(4, '0')}`
      number += 1
    } while (used.has(saleRef))
    used.add(saleRef)
    changed = true
    return {
      ...sale,
      saleRef,
      updatedAt: Math.max(entityUpdatedAt(sale), now),
      revision: Math.max(0, Number(sale.revision) || 0) + 1
    }
  })
  return { sales: resolved, nextNumber: Math.max(number, Math.floor(Number(nextNumber) || 1)), changed }
}

/**
 * Merge two ledgers for the same account. Catalog items and sales (including
 * refund rows and invoice/payment updates) resolve per entity id by revision,
 * then updatedAt. Identical-version but different-content conflicts are
 * reported so persistence can reject them instead of clobbering a tab.
 */
export function mergeTillLedgersDetailed (localLedger, remoteLedger, { now = Date.now() } = {}) {
  const time = safeNow(now)
  const local = normalizeTillLedger(localLedger, { account: localLedger?.account || localLedger?.settings?.account, now: time })
  const remote = normalizeTillLedger(remoteLedger, { account: remoteLedger?.account || remoteLedger?.settings?.account || local.account, now: time })
  const account = local.account || remote.account
  const conflicts = []
  const catalog = mergeEntityLists(local.catalog, remote.catalog, 'catalog', conflicts)
  const sales = mergeEntityLists(local.sales, remote.sales, 'sale', conflicts)
  let defaultAsset = local.settings.defaultAsset
  if (local.settings.defaultAsset !== remote.settings.defaultAsset) {
    if (remote.revision === 0) {
      defaultAsset = local.settings.defaultAsset
    } else if (local.revision === 0) {
      defaultAsset = remote.settings.defaultAsset
    } else {
      // Settings are a single scalar without their own entity revision. Two
      // mutated ledgers with different assets are concurrent edits, not a
      // safely rebasable merge.
      conflicts.push({ kind: 'settings', id: 'defaultAsset' })
      defaultAsset = remote.settings.defaultAsset
    }
  }
  const nextNumber = Math.max(local.settings.nextNumber, remote.settings.nextNumber)
  const refs = resolveDuplicateSaleRefs(sales, nextNumber, time)
  const merged = normalizeTillLedger({
    version: TILL_VERSION,
    account,
    settings: {
      account,
      defaultAsset,
      nextNumber: refs.nextNumber
    },
    catalog,
    sales: refs.sales,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    revision: Math.max(local.revision, remote.revision)
  }, { account, now: time })
  return { ledger: merged, conflicts }
}

/** Merge two same-account ledgers, returning only the merged ledger. */
export function mergeTillLedgers (localLedger, remoteLedger, options = {}) {
  return mergeTillLedgersDetailed(localLedger, remoteLedger, options).ledger
}

/**
 * Save one account's ledger with a read-merge-write so concurrent Till/POS
 * tabs do not overwrite each other's catalog, sales, invoices, payments or
 * refunds. Returns details for callers that need to rebase their UI state.
 */
export function saveTillLedgerDetailed (ledger, options = {}) {
  const opts = storageOptions(options)
  const time = safeNow(opts.now)
  const normalized = normalizeTillLedger(ledger, {
    account: ledger?.account || ledger?.settings?.account,
    now: time
  })
  const name = normalizeStoredAccount(normalized.account)
  if (!name) return { ok: false, error: 'A valid Hive account is required to save the Till.', ledger: normalized, conflict: false }
  normalized.account = name
  normalized.settings.account = name
  const storage = resolveStorage(opts.storage)
  if (!storage) return { ok: false, error: 'Local storage is unavailable.', ledger: normalized, conflict: false }
  let merged = normalized
  const rawText = readRaw(storage, tillStorageKey(name))
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const stored = normalizeTillLedger(parsed, { account: name, now: time })
        const result = mergeTillLedgersDetailed(normalized, stored, { now: time })
        if (result.conflicts.length > 0) {
          return {
            ok: false,
            error: 'This Till ledger changed in another tab and conflicts with your change. Reload the Till and try again.',
            ledger: normalized,
            conflict: true,
            conflicts: result.conflicts
          }
        }
        merged = result.ledger
      }
    } catch {
      // Corrupt stored text is replaced by this normalized ledger.
    }
  }
  merged.account = name
  merged.settings.account = name
  let payload
  try {
    payload = JSON.stringify(merged)
  } catch {
    return { ok: false, error: 'Could not serialize the Till ledger.', ledger: normalized, conflict: false }
  }
  if (!writeRaw(storage, tillStorageKey(name), payload)) {
    return { ok: false, error: 'Could not save to local storage. Check browser storage and quota, and export a backup before continuing.', ledger: normalized, conflict: false }
  }
  return { ok: true, error: '', ledger: merged, conflict: false, conflicts: [] }
}

/** Save one account's ledger in a single localStorage write. Returns false on failure. */
export function saveTillLedger (ledger, options = {}) {
  return saveTillLedgerDetailed(ledger, options).ok
}

// ---------------------------------------------------------------------------
// Ledger helpers
// ---------------------------------------------------------------------------

function ledgerParts (ledger) {
  const source = ledger && typeof ledger === 'object' && !Array.isArray(ledger) ? ledger : {}
  const rawSettings = source.settings && typeof source.settings === 'object' && !Array.isArray(source.settings)
    ? source.settings
    : {}
  const account = normalizeStoredAccount(rawSettings.account) || normalizeStoredAccount(source.account)
  const settings = {
    account,
    defaultAsset: normalizeTillAsset(rawSettings.defaultAsset) || 'HBD',
    nextNumber: Math.max(1, Math.floor(Number(rawSettings.nextNumber) || 1))
  }
  const rawRevision = Number(source.revision)
  return {
    account,
    settings,
    catalog: Array.isArray(source.catalog) ? source.catalog : [],
    sales: Array.isArray(source.sales) ? source.sales : [],
    updatedAt: parseTimestamp(source.updatedAt) || 0,
    revision: Number.isInteger(rawRevision) && rawRevision >= 0 ? Math.floor(rawRevision) : 0
  }
}

function buildLedger (parts, changes = {}) {
  const settings = changes.settings || parts.settings
  const account = normalizeStoredAccount(settings.account) || normalizeStoredAccount(parts.account)
  return {
    version: TILL_VERSION,
    account,
    settings: {
      account,
      defaultAsset: normalizeTillAsset(settings.defaultAsset) || 'HBD',
      nextNumber: Math.max(1, Math.floor(Number(settings.nextNumber) || 1))
    },
    catalog: changes.catalog || parts.catalog,
    sales: changes.sales || parts.sales,
    updatedAt: changes.updatedAt !== undefined ? changes.updatedAt : parts.updatedAt,
    revision: changes.revision !== undefined
      ? changes.revision
      : Math.max(0, Math.floor(Number(parts.revision) || 0)) + 1
  }
}

function fail (ledger, error) {
  return { ok: false, error, ledger }
}

function nextId (existingIds, prefix, now) {
  const existing = new Set(existingIds)
  const base = `${prefix}-${Math.max(1, Math.floor(now)).toString(36)}`
  let counter = 1
  let id = `${base}-${counter}`
  while (existing.has(id)) {
    counter += 1
    id = `${base}-${counter}`
  }
  return id
}

function nextSaleRef (settings, sales, now) {
  const existing = new Set(sales.map(sale => sale.saleRef))
  const datePart = tillDateKey(now).replace(/-/g, '')
  let number = Math.max(1, Math.floor(Number(settings.nextNumber) || 1))
  let saleRef
  do {
    saleRef = `TILL-${datePart}-${String(number).padStart(4, '0')}`
    number += 1
  } while (existing.has(saleRef))
  return { saleRef, nextNumber: number }
}

function trimSales (sales, keepIds = new Set()) {
  if (sales.length <= TILL_MAX_SALES) return sales
  const removable = sales
    .map((sale, index) => ({ sale, index }))
    .filter(entry => !keepIds.has(entry.sale.id))
    .sort((a, b) => a.sale.createdAt - b.sale.createdAt || String(a.sale.id).localeCompare(String(b.sale.id)))
  const drop = new Set(removable.slice(0, sales.length - TILL_MAX_SALES).map(entry => entry.index))
  return sales.filter((_, index) => !drop.has(index))
}

export function findSale (ledger, saleId) {
  const id = cleanText(saleId, 100)
  if (!id) return null
  const sales = Array.isArray(ledger?.sales) ? ledger.sales : []
  return sales.find(sale => sale.id === id) || null
}

/** Update the ledger's default asset setting. */
export function updateTillSettings (ledger, { defaultAsset } = {}, { now } = {}) {
  const time = safeNow(now)
  const asset = normalizeTillAsset(defaultAsset)
  if (!asset) return fail(ledger, 'Choose HBD, HIVE, SATS or USD as the default asset.')
  const parts = ledgerParts(ledger)
  const next = buildLedger(parts, {
    settings: { ...parts.settings, defaultAsset: asset },
    updatedAt: time
  })
  return { ok: true, error: '', ledger: next, settings: next.settings }
}

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

function validateCatalogFields (input, { existing = null, id = '', now }) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const name = cleanText(source.name !== undefined ? source.name : existing?.name, 120)
  if (!name) return { error: 'Enter an item name.' }

  let price
  if (source.price !== undefined || !existing) {
    price = normalizeCatalogPrice(source.price)
    if (!price) return { error: 'Enter a positive price in HBD, HIVE, SATS or USD.' }
  } else {
    price = { ...existing.price }
  }

  const skuSource = source.sku !== undefined ? source.sku : existing?.sku
  const sku = cleanText(skuSource, 64)
  const active = source.active !== undefined ? Boolean(source.active) : (existing ? existing.active : true)
  const createdAt = existing?.createdAt || now
  const item = {
    id,
    name,
    ...(sku ? { sku } : {}),
    price,
    active,
    createdAt,
    updatedAt: now,
    revision: existing ? Math.max(0, Number(existing.revision) || 0) + 1 : 1
  }
  return { item }
}

export function createCatalogItem (ledger, input = {}, { now } = {}) {
  const time = safeNow(now)
  const parts = ledgerParts(ledger)
  if (parts.catalog.length >= TILL_MAX_CATALOG) {
    return fail(ledger, `Catalog is full (${TILL_MAX_CATALOG} items). Archive items before adding more.`)
  }
  const id = nextId(parts.catalog.map(item => item.id), 'item', time)
  const { item, error } = validateCatalogFields(input, { id, now: time })
  if (error) return fail(ledger, error)
  const catalog = [...parts.catalog, item]
  const next = buildLedger(parts, { catalog, updatedAt: time })
  return { ok: true, error: '', ledger: next, item }
}

export function updateCatalogItem (ledger, input = {}, { now } = {}) {
  const time = safeNow(now)
  const parts = ledgerParts(ledger)
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const id = cleanText(source.id, 80)
  if (!id) return fail(ledger, 'Choose a catalog item to update.')
  const index = parts.catalog.findIndex(item => item.id === id)
  if (index < 0) return fail(ledger, 'Catalog item not found.')
  const existing = parts.catalog[index]
  const { item, error } = validateCatalogFields(source, { existing, id, now: time })
  if (error) return fail(ledger, error)
  const catalog = parts.catalog.slice()
  catalog[index] = item
  const next = buildLedger(parts, { catalog, updatedAt: time })
  return { ok: true, error: '', ledger: next, item }
}

export function archiveCatalogItem (ledger, input = {}, { now } = {}) {
  const time = safeNow(now)
  const parts = ledgerParts(ledger)
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const id = cleanText(source.id, 80)
  if (!id) return fail(ledger, 'Choose a catalog item to archive.')
  const index = parts.catalog.findIndex(item => item.id === id)
  if (index < 0) return fail(ledger, 'Catalog item not found.')
  const existing = parts.catalog[index]
  if (!existing.active) return { ok: true, error: '', ledger, item: existing }
  const item = {
    ...existing,
    active: false,
    updatedAt: time,
    revision: Math.max(0, Number(existing.revision) || 0) + 1
  }
  const catalog = parts.catalog.slice()
  catalog[index] = item
  const next = buildLedger(parts, { catalog, updatedAt: time })
  return { ok: true, error: '', ledger: next, item }
}

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

function buildSaleItem (rawItem, parts, saleAsset) {
  if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
    return { error: 'Sale items must be objects.' }
  }
  const quantity = Number(rawItem.quantity)
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) {
    return { error: 'Each item needs a whole quantity greater than zero.' }
  }
  const itemId = cleanText(rawItem.itemId, 80)
  let catalogItem = null
  if (itemId) {
    catalogItem = parts.catalog.find(item => item.id === itemId) || null
    if (!catalogItem) return { error: 'Catalog item not found. Refresh the catalog and try again.' }
  }

  let name
  let unitPrice
  let asset = saleAsset
  if (catalogItem) {
    name = catalogItem.name
    unitPrice = catalogItem.price.amount
    asset = catalogItem.price.asset
  } else {
    name = cleanText(rawItem.name, 120)
    if (!name) return { error: 'Enter a name for each sale item.' }
    const rawPrice = rawItem.unitPrice
    if (rawPrice && typeof rawPrice === 'object' && !Array.isArray(rawPrice)) {
      unitPrice = Number(rawPrice.amount)
      const priceAsset = normalizeTillAsset(rawPrice.asset)
      if (priceAsset) asset = priceAsset
    } else {
      unitPrice = Number(rawPrice)
    }
  }
  if (asset !== saleAsset) {
    return { error: `Item "${name}" is priced in ${asset}, which does not match this sale's ${saleAsset} asset.` }
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return { error: `Enter a valid price for "${name}".` }
  }
  const roundedPrice = roundTillAmount(unitPrice, saleAsset)
  const subtotal = roundTillAmount(roundedPrice * quantity, saleAsset)
  const line = {
    ...(catalogItem ? { itemId: catalogItem.id } : {}),
    name,
    quantity,
    unitPrice: roundedPrice,
    subtotal
  }
  return { line }
}

export function createSale (ledger, input = {}, { now } = {}) {
  const time = safeNow(now)
  const parts = ledgerParts(ledger)
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const hasExplicitAccount = source.account !== undefined && source.account !== null && String(source.account).trim() !== ''
  const saleAccount = hasExplicitAccount
    ? normalizeStoredAccount(source.account)
    : normalizeStoredAccount(parts.settings.account)
  if (!saleAccount) return fail(ledger, 'A valid Hive account is required.')

  const rawAsset = source.asset
  const saleAsset = rawAsset !== undefined && rawAsset !== null && String(rawAsset).trim() !== ''
    ? normalizeTillAsset(rawAsset)
    : normalizeTillAsset(parts.settings.defaultAsset) || 'HBD'
  if (!saleAsset) return fail(ledger, 'Choose HBD, HIVE, SATS or USD for this sale.')

  if (!Array.isArray(source.items) || source.items.length === 0) {
    return fail(ledger, 'Add at least one item to the sale.')
  }
  if (source.items.length > TILL_MAX_SALE_ITEMS) {
    return fail(ledger, `A sale can contain at most ${TILL_MAX_SALE_ITEMS} items.`)
  }
  const items = []
  for (const rawItem of source.items) {
    const built = buildSaleItem(rawItem, parts, saleAsset)
    if (built.error) return fail(ledger, built.error)
    items.push(built.line)
  }
  const totalUnits = items.reduce((sum, line) => sum + amountUnits(line.subtotal, saleAsset), 0)
  const totalAmount = unitsToAmount(totalUnits, saleAsset)
  if (!(totalAmount > 0)) return fail(ledger, 'Sale total must be greater than zero.')

  const { saleRef, nextNumber } = nextSaleRef(parts.settings, parts.sales, time)
  const id = nextId(parts.sales.map(sale => sale.id), 'sale', time)
  const sale = {
    id,
    saleRef,
    createdAt: time,
    account: saleAccount,
    items,
    total: { asset: saleAsset, amount: totalAmount },
    memo: cleanText(source.memo, 300),
    status: 'open',
    payment: {},
    updatedAt: time,
    revision: 1
  }
  const sales = trimSales([sale, ...parts.sales], new Set([sale.id]))
  const next = buildLedger(parts, {
    sales,
    settings: { ...parts.settings, account: saleAccount, nextNumber },
    updatedAt: time
  })
  return { ok: true, error: '', ledger: next, sale }
}

function updateSaleInLedger (ledger, saleId, updater, { now } = {}) {
  const time = safeNow(now)
  const parts = ledgerParts(ledger)
  const id = cleanText(saleId, 100)
  const index = parts.sales.findIndex(sale => sale.id === id)
  if (index < 0) return fail(ledger, 'Sale not found.')
  const updated = updater(parts.sales[index])
  if (updated?.error) return fail(ledger, updated.error)
  const currentRevision = Math.max(0, Number(parts.sales[index].revision) || 0)
  const revisedSale = {
    ...updated.sale,
    updatedAt: time,
    revision: currentRevision + 1
  }
  const sales = parts.sales.slice()
  sales[index] = revisedSale
  const next = buildLedger(parts, { sales, updatedAt: time })
  return { ok: true, error: '', ledger: next, sale: revisedSale }
}

export function recordInvoice (ledger, input = {}, { now } = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const invoice = normalizeInvoiceRecord(source.invoice)
  if (!invoice) return fail(ledger, 'Invoice reference is missing.')
  return updateSaleInLedger(ledger, source.saleId, sale => {
    if (!['open', 'invoice'].includes(sale.status)) {
      return { error: 'Only an open or invoiced sale can store an invoice.' }
    }
    return { sale: { ...sale, invoice, status: 'invoice' } }
  }, { now })
}

export function markSaleUnmatched (ledger, input = {}, { now } = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const reason = cleanText(source.reason, 300)
  return updateSaleInLedger(ledger, source.saleId, sale => {
    if (sale.refundOf) return { error: 'A refund entry cannot be marked unmatched.' }
    if (!['open', 'invoice', 'unmatched'].includes(sale.status)) {
      return { error: 'Only an open, invoiced or unmatched sale can be marked unmatched.' }
    }
    const next = { ...sale, status: 'unmatched' }
    if (reason) next.unmatchedReason = reason
    else delete next.unmatchedReason
    return { sale: next }
  }, { now })
}

function settleSale (ledger, input, { requireTx, method, now }) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  return updateSaleInLedger(ledger, source.saleId, sale => {
    if (sale.refundOf) return { error: 'A refund entry cannot be marked paid.' }
    if (sale.status === 'paid') return { error: 'This sale is already marked paid.' }
    if (!['open', 'invoice', 'unmatched'].includes(sale.status)) {
      return { error: 'A void or refunded sale cannot be marked paid.' }
    }
    const txId = cleanText(source.txId ?? source.txid, 160)
    if (requireTx && (!txId || /^0+$/.test(txId))) {
      return { error: 'A transaction id is required to mark this sale paid.' }
    }
    const rawFrom = cleanText(source.from, 60)
    let from = ''
    if (rawFrom) {
      const normalized = normalizeAccount(rawFrom)
      if (!isValidHiveAccount(normalized)) {
        return { error: 'Enter a valid Hive account in the payer field, or leave it blank.' }
      }
      from = normalized
    }
    const paymentAsset = source.asset !== undefined && source.asset !== null && String(source.asset).trim() !== ''
      ? normalizeTillAsset(source.asset)
      : sale.total.asset
    if (paymentAsset !== sale.total.asset) {
      return { error: `Payment asset must match the sale asset (${sale.total.asset}).` }
    }
    const amount = Number(source.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: 'Enter the paid amount.' }
    }
    const rounded = roundTillAmount(amount, paymentAsset)
    if (amountUnits(rounded, paymentAsset) < amountUnits(sale.total.amount, paymentAsset)) {
      return { error: t('till.receipt.paidLessThanTotal', { total: tillAmountLabel(sale.total.amount, sale.total.asset) }) }
    }
    const payment = { method, amount: rounded, asset: paymentAsset, matchedAt: safeNow(now) }
    if (txId) payment.txId = txId
    if (from) payment.from = from
    const { unmatchedReason: _unmatchedReason, ...rest } = sale
    return { sale: { ...rest, status: 'paid', payment } }
  }, { now })
}

export function markSalePaidByReference (ledger, input = {}, { now } = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const method = normalizeMethod(source.method, 'bridge')
  return settleSale(ledger, source, { requireTx: true, method, now })
}

export function markPaid (ledger, input = {}, { now } = {}) {
  return markSalePaidByReference(ledger, input, { now })
}

export function recordManualPayment (ledger, input = {}, { now } = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  return settleSale(ledger, source, { requireTx: false, method: 'manual', now })
}

export function voidSale (ledger, input = {}, { now } = {}) {
  const time = safeNow(now)
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const reason = cleanText(source.reason, 300)
  return updateSaleInLedger(ledger, source.saleId, sale => {
    if (sale.status === 'void') return { sale }
    if (sale.refundOf || sale.status === 'refunded') {
      return { error: 'A refunded sale or refund entry cannot be voided.' }
    }
    if (sale.status === 'paid') return { error: 'A paid sale cannot be voided. Record a refund instead.' }
    const next = { ...sale, status: 'void', voidedAt: time }
    if (reason) next.voidReason = reason
    return { sale: next }
  }, { now: time })
}

export function refundSale (ledger, input = {}, { now } = {}) {
  const time = safeNow(now)
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const parts = ledgerParts(ledger)
  const saleId = cleanText(source.saleId, 100)
  const index = parts.sales.findIndex(sale => sale.id === saleId)
  if (index < 0) return fail(ledger, 'Sale not found.')
  const original = parts.sales[index]
  if (original.refundOf) return fail(ledger, 'A refund entry cannot be refunded.')
  if (original.status === 'refunded' || original.refundedAt) {
    return fail(ledger, 'This sale has already been refunded.')
  }
  if (original.status !== 'paid') return fail(ledger, 'Only a paid sale can be refunded.')
  const asset = normalizeTillAsset(original.total?.asset)
  const total = normalizePositiveNumber(original.total?.amount)
  if (!asset || !total) return fail(ledger, 'This sale has no refundable total.')
  const reason = cleanText(source.reason, 300)

  const refundedOriginal = {
    ...original,
    status: 'refunded',
    refundedAt: time,
    updatedAt: time,
    revision: Math.max(0, Number(original.revision) || 0) + 1,
    ...(reason ? { refundReason: reason } : {})
  }
  const { saleRef, nextNumber } = nextSaleRef(parts.settings, parts.sales, time)
  const refundId = nextId(parts.sales.map(sale => sale.id), 'sale', time)
  const refundItems = original.items.map(item => ({
    ...(item.itemId ? { itemId: item.itemId } : {}),
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    subtotal: -item.subtotal
  }))
  const refundAccount = normalizeStoredAccount(original.account) || parts.settings.account
  const refund = {
    id: refundId,
    saleRef,
    createdAt: time,
    ...(refundAccount ? { account: refundAccount } : {}),
    items: refundItems,
    total: { asset, amount: -total },
    memo: reason ? `Refund: ${reason}` : `Refund of ${original.saleRef}`,
    status: 'refunded',
    payment: {},
    refundOf: original.id,
    refundedAt: time,
    updatedAt: time,
    revision: 1,
    ...(reason ? { refundReason: reason } : {})
  }
  const updatedSales = parts.sales.slice()
  updatedSales[index] = refundedOriginal
  const sales = trimSales([refund, ...updatedSales], new Set([refund.id, refundedOriginal.id]))
  const next = buildLedger(parts, {
    sales,
    settings: { ...parts.settings, nextNumber },
    updatedAt: time
  })
  return { ok: true, error: '', ledger: next, sale: refundedOriginal, refund }
}

/**
 * Build the explicit merchant -> payer transfer operation for a refunded sale.
 * Returns `['transfer', { from, to, amount, memo }]` or null when the sale does
 * not contain enough verified information. Never queues or signs anything.
 */
export function refundTransferOperation (sale) {
  if (!sale || typeof sale !== 'object' || Array.isArray(sale)) return null
  if (sale.refundOf) return null
  if (sale.status !== 'refunded' || !parseTimestamp(sale.refundedAt)) return null
  const from = normalizeStoredAccount(sale.account)
  const to = normalizeStoredAccount(sale.payment?.from)
  if (!from || !to || from === to) return null
  const asset = normalizeTillAsset(sale.total?.asset)
  if (asset !== 'HBD' && asset !== 'HIVE') return null
  const amount = Math.abs(Number(sale.total?.amount))
  if (!Number.isFinite(amount) || amount <= 0) return null
  const label = `${roundTillAmount(amount, asset).toFixed(3)} ${asset}`
  const reason = cleanText(sale.refundReason, 120)
  const baseMemo = `Refund ${sale.saleRef}${reason ? ` - ${reason}` : ''}`
  const memo = baseMemo.replace(/\|/g, '/').slice(0, 220)
  return ['transfer', { from, to, amount: label, memo }]
}

// ---------------------------------------------------------------------------
// Incoming transfer normalization and matching
// ---------------------------------------------------------------------------

function normalizeIncomingAsset (value) {
  const asset = String(value || '').trim().toUpperCase()
  return asset === 'HBD' || asset === 'HIVE' ? asset : ''
}

function parseIncomingAmount (value, assetHint = '') {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const asset = normalizeIncomingAsset(value.asset) || normalizeIncomingAsset(assetHint)
    const amount = Number(value.amount)
    if (!asset || !Number.isFinite(amount) || amount <= 0) return null
    const rounded = roundTillAmount(amount, asset)
    return rounded > 0 ? { amount: rounded, asset } : null
  }
  if (typeof value === 'number') {
    const asset = normalizeIncomingAsset(assetHint)
    if (!asset || !Number.isFinite(value) || value <= 0) return null
    const rounded = roundTillAmount(value, asset)
    return rounded > 0 ? { amount: rounded, asset } : null
  }
  const text = String(value ?? '').trim()
  const match = text.match(/^(\d+(?:\.\d+)?)\s*(HBD|HIVE)?$/i)
  if (!match) return null
  const asset = normalizeIncomingAsset(match[2]) || normalizeIncomingAsset(assetHint)
  const amount = Number(match[1])
  if (!asset || !Number.isFinite(amount) || amount <= 0) return null
  const rounded = roundTillAmount(amount, asset)
  return rounded > 0 ? { amount: rounded, asset } : null
}

function rawTxId (value) {
  const txId = cleanText(value?.trx_id ?? value?.trxId ?? value?.txId ?? value?.txid ?? value?.tx_id, 160)
  return txId && !/^0+$/.test(txId) ? txId : ''
}

function parseRawTransferOp (row) {
  if (Array.isArray(row) && row[1] && typeof row[1] === 'object') {
    const tx = row[1]
    if (!Array.isArray(tx.op) || tx.op[0] !== 'transfer' || !tx.op[1] || typeof tx.op[1] !== 'object') {
      return null
    }
    return { tx, data: tx.op[1] }
  }
  if (row && typeof row === 'object' && Array.isArray(row.op)) {
    if (row.op[0] === 'transfer' && row.op[1] && typeof row.op[1] === 'object') {
      return { tx: row, data: row.op[1] }
    }
    return null
  }
  if (row && typeof row === 'object' && row.tx && typeof row.tx === 'object') {
    return parseRawTransferOp([0, row.tx])
  }
  return null
}

/** Normalize one raw Hive history row or plain transfer object. Returns null if unusable. */
export function normalizeIncomingTransfer (row, { account = '' } = {}) {
  if (!row || typeof row !== 'object') return null
  let txId
  let timestamp
  let block
  let opInTrx = null
  let body

  const raw = parseRawTransferOp(row)
  if (raw) {
    const tx = raw.tx
    if (!Array.isArray(tx.op) || tx.op[0] !== 'transfer') return null
    body = raw.data
    txId = rawTxId(tx)
    timestamp = cleanText(tx.timestamp, 64)
    block = normalizePositiveNumber(tx.block)
    if (tx.op_in_trx !== undefined) {
      const value = Number(tx.op_in_trx)
      if (Number.isFinite(value) && value >= 0) opInTrx = Math.floor(value)
    }
  } else {
    body = row
    txId = rawTxId(row)
    timestamp = cleanText(row.timestamp ?? row.time ?? row.date ?? row.createdAt, 64)
    block = normalizePositiveNumber(row.block ?? row.block_num ?? row.blockNum)
    if (row.op_in_trx !== undefined) {
      const value = Number(row.op_in_trx)
      if (Number.isFinite(value) && value >= 0) opInTrx = Math.floor(value)
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null

  const from = normalizeStoredAccount(body.from)
  const to = normalizeStoredAccount(body.to)
  if (!from || !to || from === to) return null
  const parsed = parseIncomingAmount(body.amount, body.asset ?? body.currency)
  if (!parsed) return null
  const memo = cleanText(body.memo ?? body.note, 2048)
  const target = normalizeStoredAccount(account)
  if (target && to !== target) return null

  const normalized = {
    txId,
    from,
    to,
    amount: parsed.amount,
    asset: parsed.asset,
    memo,
    timestamp
  }
  if (block) normalized.block = block
  if (opInTrx !== null) normalized.opInTrx = opInTrx
  return normalized
}

function transferKey (transfer) {
  if (transfer.txId) return transfer.txId
  return [
    transfer.block ?? '',
    transfer.opInTrx ?? '',
    transfer.timestamp || '',
    transfer.from,
    transfer.to,
    transfer.amount,
    transfer.asset,
    transfer.memo
  ].join('|')
}

/** Normalize and dedupe a list (or `{ transfers: [...] }`) of incoming transfers. */
export function normalizeIncomingTransfers (rows, { account = '' } = {}) {
  const list = Array.isArray(rows)
    ? rows
    : Array.isArray(rows?.transfers)
      ? rows.transfers
      : Array.isArray(rows?.rows)
        ? rows.rows
        : []
  const result = []
  const seen = new Set()
  const target = normalizeStoredAccount(account)
  for (const row of list) {
    if (result.length >= TILL_MAX_TRANSFERS) break
    const transfer = normalizeIncomingTransfer(row, { account: target })
    if (!transfer) continue
    const key = transferKey(transfer)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(transfer)
  }
  return result
}

function memoHasSaleRef (memo, saleRef) {
  const text = String(memo || '').toUpperCase()
  const target = String(saleRef || '').toUpperCase()
  if (!target) return false
  let start = 0
  while (true) {
    const index = text.indexOf(target, start)
    if (index < 0) return false
    const before = index === 0 ? '' : text[index - 1]
    const after = text[index + target.length] || ''
    if (!(/[A-Z0-9]/.test(before)) && !(/[A-Z0-9]/.test(after))) return true
    start = index + 1
  }
}

/**
 * Compare incoming transfers with one sale. Exact matches require the saleRef
 * in the memo plus identical asset and amount. This function never changes a
 * sale or ledger and never marks anything paid.
 */
export function matchIncomingTransfer ({ transfers = [], sale, account = '' } = {}) {
  const ref = String(sale?.saleRef || '').trim().toUpperCase()
  const base = { saleRef: ref, match: null, matches: [], nearMatches: [], ambiguous: false }
  if (!sale || typeof sale !== 'object' || !SALE_REF_RE.test(ref)) return base
  const saleAsset = normalizeTillAsset(sale.total?.asset)
  const saleAmount = normalizePositiveNumber(sale.total?.amount)
  if (!saleAsset || !saleAmount) return base

  const normalized = normalizeIncomingTransfers(transfers, { account })
  const matches = []
  const nearMatches = []
  for (const transfer of normalized) {
    if (!memoHasSaleRef(transfer.memo, ref)) continue
    const assetMatch = transfer.asset === saleAsset
    const saleUnits = amountUnits(saleAmount, saleAsset)
    const transferUnits = amountUnits(transfer.amount, transfer.asset)
    const amountMatch = transferUnits === saleUnits
    if (assetMatch && amountMatch) {
      matches.push(transfer)
      continue
    }
    const reasons = []
    if (!assetMatch) reasons.push('asset')
    if (!amountMatch) reasons.push('amount')
    nearMatches.push({ ...transfer, reasons })
  }
  return {
    saleRef: ref,
    match: matches.length === 1 ? matches[0] : null,
    matches,
    nearMatches,
    ambiguous: matches.length > 1
  }
}

function normalizeCsvHeader (value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function parseCsvRows (text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char === '\r') {
      if (text[index + 1] !== '\n') {
        row.push(cell)
        rows.push(row)
        row = []
        cell = ''
      }
    } else {
      cell += char
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map(columns => columns.map(value => value.trim()))
}

/** Parse pasted JSON or CSV transfer rows into normalized incoming transfers. */
export function parseTransferRowsText (text, { account = '' } = {}) {
  const value = typeof text === 'string' ? text.trim() : ''
  if (!value) return []
  if (value.startsWith('[') || value.startsWith('{')) {
    let parsed
    try {
      parsed = JSON.parse(value)
    } catch {
      return []
    }
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      !Array.isArray(parsed.transfers) &&
      !Array.isArray(parsed.rows)
    ) {
      return normalizeIncomingTransfers([parsed], { account })
    }
    return normalizeIncomingTransfers(parsed, { account })
  }
  const rows = parseCsvRows(value)
  if (rows.length < 2) return []
  const header = rows[0].map(normalizeCsvHeader)
  const columns = {}
  for (const [field, aliases] of Object.entries(CSV_HEADER_ALIASES)) {
    const found = header.findIndex(name => aliases.includes(name))
    if (found >= 0) columns[field] = found
  }
  if (columns.from === undefined || columns.to === undefined || columns.amount === undefined) return []
  const objects = []
  for (let rowIndex = 1; rowIndex < rows.length && objects.length < TILL_MAX_TRANSFERS; rowIndex += 1) {
    const row = rows[rowIndex]
    if (!row.length || row.every(cell => !cell)) continue
    const cell = field => (columns[field] === undefined ? '' : row[columns[field]] ?? '')
    objects.push({
      txId: cell('txId'),
      from: cell('from'),
      to: cell('to'),
      amount: cell('amount'),
      asset: cell('asset'),
      memo: cell('memo'),
      timestamp: cell('timestamp'),
      block: cell('block'),
      opInTrx: cell('opInTrx')
    })
  }
  return normalizeIncomingTransfers(objects, { account })
}

// ---------------------------------------------------------------------------
// Daily close
// ---------------------------------------------------------------------------

export function dailyClose ({ date, sales = [], account = '' } = {}) {
  const day = normalizeDateKey(date)
  const reportAccount = normalizeStoredAccount(account)
  if (!day) {
    return {
      ok: false,
      error: 'Choose a valid close date (YYYY-MM-DD).',
      date: '',
      account: reportAccount,
      count: 0,
      netCount: 0,
      unmatchedCount: 0,
      byAsset: {},
      byStatus: {}
    }
  }

  const assetUnits = new Map()
  const statusUnits = new Map()
  const statusCounts = new Map()
  let count = 0
  let netCount = 0
  let unmatchedCount = 0
  const list = Array.isArray(sales) ? sales : []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const created = parseTimestamp(raw.createdAt)
    if (!created || tillDateKey(created) !== day) continue
    const saleAccount = normalizeStoredAccount(raw.account)
    if (reportAccount && saleAccount && saleAccount !== reportAccount) continue
    const asset = normalizeTillAsset(raw.total?.asset)
    const amount = Number(raw.total?.amount)
    if (!asset || !Number.isFinite(amount)) continue
    const status = TILL_SALE_STATUSES.includes(raw.status) ? raw.status : 'open'
    const units = amountUnits(amount, asset)
    count += 1
    if (status !== 'void') {
      netCount += 1
      assetUnits.set(asset, (assetUnits.get(asset) || 0) + units)
    }
    if (status === 'unmatched') unmatchedCount += 1
    let statusMap = statusUnits.get(status)
    if (!statusMap) {
      statusMap = new Map()
      statusUnits.set(status, statusMap)
    }
    statusMap.set(asset, (statusMap.get(asset) || 0) + units)
    statusCounts.set(status, (statusCounts.get(status) || 0) + 1)
  }

  const mapToAssets = unitsMap => {
    const out = {}
    for (const asset of TILL_ASSETS) {
      if (!unitsMap.has(asset)) continue
      out[asset] = unitsToAmount(unitsMap.get(asset), asset)
    }
    return out
  }

  const byAsset = mapToAssets(assetUnits)
  const byStatus = {}
  for (const status of TILL_SALE_STATUSES) {
    const statusMap = statusUnits.get(status)
    if (!statusMap) continue
    byStatus[status] = {
      count: statusCounts.get(status) || 0,
      byAsset: mapToAssets(statusMap)
    }
  }

  return {
    ok: true,
    error: '',
    date: day,
    account: reportAccount,
    count,
    netCount,
    unmatchedCount,
    byAsset,
    byStatus
  }
}

export function dailyCloseToCsv (input = {}) {
  const report = input && typeof input === 'object' && input.byStatus && input.byAsset && !Array.isArray(input.sales)
    ? input
    : dailyClose(input)
  const header = ['date', 'account', 'status', 'asset', 'amount', 'count', 'unmatched_count']
  const rows = [header.map(cell => csvCell(cell)).join(',')]
  if (!report?.ok) return rows.join('\r\n') + '\r\n'
  const date = report.date || ''
  const account = report.account || ''
  const append = (status, asset, amount, count) => {
    rows.push([
      date,
      account,
      status,
      asset,
      tillAmountLabel(amount, asset),
      count,
      report.unmatchedCount
    ].map(cell => csvCell(cell)).join(','))
  }
  for (const status of Object.keys(report.byStatus || {})) {
    const bucket = report.byStatus[status]
    for (const asset of Object.keys(bucket.byAsset || {})) {
      append(status, asset, bucket.byAsset[asset], bucket.count)
    }
  }
  for (const asset of Object.keys(report.byAsset || {})) {
    append('total', asset, report.byAsset[asset], report.netCount)
  }
  return rows.join('\r\n') + '\r\n'
}

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------

function normalizeReceiptSale (sale) {
  if (!sale || typeof sale !== 'object' || Array.isArray(sale)) return null
  // Sales already stored in the ledger are normalized; this also accepts a
  // minimal sale object in tests/other callers.
  return normalizeStoredSale(sale, { account: sale.account, now: sale.createdAt || Date.now() })
}

export function receiptData (sale) {
  const normalized = normalizeReceiptSale(sale)
  if (!normalized) return null
  const asset = normalized.total.asset
  const items = normalized.items.map(item => ({
    ...item,
    unitPriceLabel: tillAmountLabel(item.unitPrice, asset),
    subtotalLabel: tillAmountLabel(item.subtotal, asset)
  }))
  const payment = { ...normalized.payment }
  if (payment.amount !== undefined) {
    payment.amountLabel = tillAmountLabel(payment.amount, payment.asset || asset)
  }
  if (payment.matchedAt) payment.matchedAtLabel = new Date(payment.matchedAt).toISOString()
  return {
    title: normalized.refundOf ? t('till.receipt.refundTitle') : t('till.receipt.title'),
    account: normalized.account || '',
    merchantLabel: normalized.account ? `@${normalized.account}` : '',
    saleRef: normalized.saleRef,
    createdAt: normalized.createdAt,
    dateLabel: new Date(normalized.createdAt).toISOString(),
    status: normalized.status,
    statusLabel: tillStatusLabel(normalized.status),
    isRefund: Boolean(normalized.refundOf),
    refundOf: normalized.refundOf || '',
    refundedAt: normalized.refundedAt || 0,
    refundedAtLabel: normalized.refundedAt ? new Date(normalized.refundedAt).toISOString() : '',
    refundReason: normalized.refundReason || '',
    items,
    total: { ...normalized.total, label: tillAmountLabel(normalized.total.amount, asset) },
    memo: normalized.memo,
    invoice: normalized.invoice || null,
    payment
  }
}

export function receiptText (sale) {
  const data = receiptData(sale)
  if (!data) return ''
  const lines = []
  lines.push(data.title)
  if (data.account) lines.push(t('till.receipt.merchant', { account: data.account }))
  lines.push(t('till.receipt.sale', { ref: data.saleRef }))
  lines.push(t('till.receipt.date', { date: data.dateLabel }))
  lines.push(t('till.receipt.status', { status: data.statusLabel }))
  if (data.refundOf) lines.push(t('till.receipt.refundOf', { ref: data.refundOf }))
  if (data.refundedAtLabel) lines.push(t('till.receipt.refunded', { date: data.refundedAtLabel }))
  lines.push('')
  for (const item of data.items) {
    lines.push(`${item.name} x ${item.quantity} @ ${item.unitPriceLabel} = ${item.subtotalLabel}`)
  }
  lines.push('')
  lines.push(t('till.receipt.total', { total: data.total.label }))
  if (data.memo) lines.push(t('till.receipt.note', { note: data.memo }))
  const payment = data.payment || {}
  if (payment.method || payment.txId || payment.from) {
    const parts = []
    if (payment.method === 'manual') parts.push(t('till.receipt.manualPayment'))
    else if (payment.method === 'bridge') parts.push(t('till.receipt.bridgePayment'))
    if (payment.amountLabel) parts.push(payment.amountLabel)
    if (payment.from) parts.push(t('till.receipt.from', { account: payment.from }))
    if (payment.txId) parts.push(t('till.receipt.ref', { txid: payment.txId }))
    lines.push(t('till.receipt.payment', { details: parts.join(' · ') }))
  }
  if (data.invoice?.rHash) lines.push(t('till.receipt.invoice', { hash: data.invoice.rHash }))
  if (data.refundReason) lines.push(t('till.receipt.refundReason', { reason: data.refundReason }))
  lines.push('')
  lines.push(t('till.receipt.footer'))
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// POS helper
// ---------------------------------------------------------------------------

/**
 * Record a POS sale in one call: create the sale, attach its invoice when
 * present, and mark it paid (using a bridge reference when available or a
 * manual payment record otherwise). Returns the original ledger on failure so
 * callers can treat it as a small transaction.
 */
export function recordPaidFromPos (ledger, input = {}, { now } = {}) {
  const time = safeNow(now)
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const requestedSaleId = cleanText(source.saleId, 100)
  if (requestedSaleId) {
    const existing = (Array.isArray(ledger?.sales) ? ledger.sales : []).find(sale => sale && sale.id === requestedSaleId)
    if (!existing) return fail(ledger, 'POS sale was not found in this Till ledger.')
    if (source.account) {
      const requestedAccount = normalizeStoredAccount(source.account)
      const ledgerAccount = normalizeStoredAccount(ledger?.account || ledger?.settings?.account)
      if (requestedAccount && ledgerAccount && requestedAccount !== ledgerAccount) {
        return fail(ledger, 'POS sale belongs to a different account.')
      }
    }
    if (source.currency !== undefined || source.receiveCurrency !== undefined) {
      const currencyAsset = tillAssetFromPosCurrency(source.currency ?? source.receiveCurrency)
      if (!currencyAsset) return fail(ledger, 'Unsupported point-of-sale currency.')
      if (currencyAsset !== existing.total.asset) return fail(ledger, 'Point-of-sale currency does not match the sale asset.')
    }
    if (source.asset !== undefined) {
      const requestedAsset = normalizeTillAsset(source.asset)
      if (!requestedAsset) return fail(ledger, 'Unsupported point-of-sale currency.')
      if (requestedAsset !== existing.total.asset) return fail(ledger, 'Point-of-sale asset does not match the sale asset.')
    }
    if (source.amount !== undefined) {
      const amount = Number(source.amount)
      if (!Number.isFinite(amount) || amount <= 0) return fail(ledger, 'Enter a POS amount greater than zero.')
      if (Math.abs(roundTillAmount(amount, existing.total.asset) - existing.total.amount) > 0.000001) {
        return fail(ledger, 'POS amount does not match the existing sale total.')
      }
    }
    let current = ledger
    let sale = existing
    if (source.invoice) {
      const invoiced = recordInvoice(current, { saleId: sale.id, invoice: source.invoice }, { now: time })
      if (!invoiced.ok) return fail(ledger, invoiced.error)
      current = invoiced.ledger
      sale = invoiced.sale
    }
    if (source.paid === false) return { ok: true, error: '', ledger: current, sale }
    if (sale.status === 'paid') return { ok: true, error: '', ledger: current, sale }
    const txId = cleanText(source.txId || sale.invoice?.rHash || sale.invoice?.paymentHash || '', 160)
    const paymentInput = {
      saleId: sale.id,
      txId,
      from: source.from || '',
      amount: source.amountPaid !== undefined ? source.amountPaid : sale.total.amount,
      asset: source.assetPaid !== undefined ? source.assetPaid : sale.total.asset
    }
    const paid = txId
      ? markSalePaidByReference(current, { ...paymentInput, method: source.method || 'bridge' }, { now: time })
      : recordManualPayment(current, paymentInput, { now: time })
    if (!paid.ok) return fail(ledger, paid.error)
    return { ok: true, error: '', ledger: paid.ledger, sale: paid.sale }
  }
  const currencyAsset = tillAssetFromPosCurrency(source.currency ?? source.receiveCurrency)
  const requestedAsset = source.asset !== undefined ? normalizeTillAsset(source.asset) : currencyAsset
  if (!requestedAsset) return fail(ledger, 'Unsupported point-of-sale currency.')
  const amount = Number(source.amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    return fail(ledger, 'Enter a POS amount greater than zero.')
  }
  const items = Array.isArray(source.items) && source.items.length > 0
    ? source.items
    : [{ name: 'POS sale', quantity: 1, unitPrice: amount }]
  const created = createSale(ledger, {
    account: source.account,
    items,
    asset: requestedAsset,
    memo: source.memo
  }, { now: time })
  if (!created.ok) return fail(ledger, created.error)
  let current = created.ledger
  let sale = created.sale
  if (source.invoice) {
    const invoiced = recordInvoice(current, { saleId: sale.id, invoice: source.invoice }, { now: time })
    if (!invoiced.ok) return fail(ledger, invoiced.error)
    current = invoiced.ledger
    sale = invoiced.sale
  }
  if (source.paid === false) return { ok: true, error: '', ledger: current, sale }

  const txId = cleanText(source.txId || sale.invoice?.rHash || sale.invoice?.paymentHash || '', 160)
  const paymentInput = {
    saleId: sale.id,
    txId,
    from: source.from || '',
    // Default to the exact sale total so POS sales with a converted amount
    // cannot silently underpay the stored sale.
    amount: source.amountPaid !== undefined ? source.amountPaid : sale.total.amount,
    asset: source.assetPaid !== undefined ? source.assetPaid : sale.total.asset
  }
  const paid = txId
    ? markSalePaidByReference(current, { ...paymentInput, method: source.method || 'bridge' }, { now: time })
    : recordManualPayment(current, paymentInput, { now: time })
  if (!paid.ok) return fail(ledger, paid.error)
  return { ok: true, error: '', ledger: paid.ledger, sale: paid.sale }
}
