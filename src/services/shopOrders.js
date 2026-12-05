// Read-only order and subscription helpers for the Hive Open Market.
//
// A purchase is a `transfer` (one-time) or `fill_recurrent_transfer` (a single
// renewal of a subscription) whose memo is JSON:
//
//   {"product":"author/permlink","quantity":N}
//
// A positive-amount `recurrent_transfer` is the *plan* that creates a
// subscription, not a payment; a `failed_recurrent_transfer` is a renewal that
// failed. The memo may also carry an optional `custom` key; it is ignored.
// Everything here is pure and works on rows returned by
// `condenser_api.get_account_history` and `condenser_api.find_recurrent_transfers`.
// Amounts are chain strings and are never recomputed from URL or client state.

import { isValidHiveAccountName } from './blogHost.js'
import { formatRecurrence } from './shopFormat.js'

export { formatRecurrence }

const PERMLINK_RE = /^[a-z0-9][a-z0-9._-]{0,255}$/i
const AMOUNT_RE = /^(\d+(?:\.\d+)?)\s+(HIVE|HBD)$/i
const TRANSFER_OPS = new Set([
  'transfer',
  'recurrent_transfer',
  'fill_recurrent_transfer',
  'failed_recurrent_transfer'
])
const ZERO_AMOUNT = '0.000'
const ZERO_TXID_RE = /^0+$/
// A memo is external input: it may describe a quantity that never passed
// through Banksia's 99-per-line cart. Cap it defensively instead of trusting it.
export const MAX_MEMO_QUANTITY = 1000000

/**
 * Detect the Banksia Vault extension in a HOM memo without importing the Vault
 * crypto layer (which would create a cycle through `vaultPayments`).
 */
function isVaultMemo (memo) {
  if (typeof memo !== 'string' || !memo.trim()) return false
  try {
    const parsed = JSON.parse(memo)
    const banksia = parsed && parsed.banksia
    return Boolean(
      banksia &&
      banksia.v === 1 &&
      typeof banksia.reader_key === 'string' &&
      typeof banksia.sub === 'string'
    )
  } catch {
    return false
  }
}

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

/** Parse one `author/permlink` product reference, or return null. */
export function parseProductRef (value) {
  if (typeof value !== 'string') return null
  const text = value.trim()
  const slash = text.indexOf('/')
  if (slash < 1 || slash === text.length - 1) return null
  if (text.indexOf('/', slash + 1) !== -1) return null
  const author = normalizeAccount(text.slice(0, slash))
  const permlink = text.slice(slash + 1)
  if (!isValidHiveAccountName(author) || !PERMLINK_RE.test(permlink)) return null
  return { author, permlink }
}

/**
 * Stable product key. Account names and permlinks are matched
 * case-insensitively so one product cannot appear under two keys.
 */
export function productKey (value) {
  if (!value) return ''
  const ref = typeof value === 'string'
    ? parseProductRef(value)
    : parseProductRef(String(value.author || '') + '/' + String(value.permlink || ''))
  return ref ? ref.author + '/' + ref.permlink.toLowerCase() : ''
}

/** Safe display fallback for a product reference: `author/permlink` or ''. */
export function productRefLabel (value) {
  const ref = typeof value === 'string'
    ? parseProductRef(value)
    : parseProductRef(String(value && value.author || '') + '/' + String(value && value.permlink || ''))
  return ref ? ref.author + '/' + ref.permlink : ''
}

/** Parse a chain amount such as `"50.000 HBD"` without changing its value. */
export function parseAmount (value) {
  if (typeof value !== 'string') return null
  const match = value.trim().match(AMOUNT_RE)
  if (!match) return null
  const currency = match[2].toUpperCase()
  const amount = match[1]
  return { value: amount, currency, label: amount + ' ' + currency }
}

/**
 * Parse a Hive Open Market purchase memo.
 *
 * Rejects invalid JSON, non-object roots, unsafe account/permlink pairs and
 * quantities that are not positive whole numbers. Quantities above the local
 * cart cap are accepted (another client may have sold more in one memo) up to
 * a defensive ceiling. Unknown keys (including `custom`) are ignored.
 *
 * @returns {{ product: { author: string, permlink: string }, quantity: number } | null}
 */
export function parsePurchaseMemo (memo) {
  if (typeof memo !== 'string' || !memo.trim()) return null
  let parsed
  try {
    parsed = JSON.parse(memo)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const product = parseProductRef(parsed.product)
  if (!product) return null
  const quantity = parsed.quantity
  if (typeof quantity !== 'number' || !Number.isFinite(quantity) ||
    quantity < 1 || quantity > MAX_MEMO_QUANTITY) return null
  return { product, quantity: Math.floor(quantity) }
}

/** Coerce a chain field to a non-negative integer, or null when unusable. */
function nonNegativeInteger (value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.max(0, Math.trunc(number))
}

function timestampMs (value) {
  const text = String(value || '').trim()
  if (!text) return 0
  const time = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(time) ? time : 0
}

function newestFirst (a, b) {
  return timestampMs(b.timestamp) - timestampMs(a.timestamp) || String(b.id).localeCompare(String(a.id))
}

/** Format a chain timestamp for display; '' when absent or invalid. */
export function formatOrderDate (value, { locale = 'en' } = {}) {
  const time = timestampMs(value)
  if (!time) return ''
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
      timeZoneName: 'short'
    }).format(new Date(time))
  } catch {
    return new Date(time).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  }
}

function rowIndex (row) {
  const index = Number(Array.isArray(row) ? row[0] : NaN)
  return Number.isInteger(index) ? index : null
}

/**
 * Turn one `get_account_history` row into an order, or return null.
 *
 * `transfer` and `fill_recurrent_transfer` are payments (purchases when
 * outgoing, sales when incoming). A positive-amount `recurrent_transfer` is a
 * plan creation, and `failed_recurrent_transfer` is a failed renewal. Virtual
 * operations carry an all-zero `trx_id`, so they get a stable id derived from
 * the block and `op_in_trx` instead, and never a receipt txid.
 */
export function orderFromHistoryRow (row, account) {
  if (!Array.isArray(row) || row.length < 2) return null
  const accountName = normalizeAccount(account)
  const index = rowIndex(row)
  if (!accountName || index === null) return null

  const record = row[1]
  if (!record || typeof record !== 'object' || !Array.isArray(record.op)) return null
  const [opName, opBody] = record.op
  if (!TRANSFER_OPS.has(opName)) return null
  const body = opBody && typeof opBody === 'object' ? opBody : null
  if (!body) return null

  const from = normalizeAccount(body.from)
  const to = normalizeAccount(body.to)
  if (!from || !to) return null

  let direction
  let counterparty
  if (from === accountName) {
    direction = 'out'
    counterparty = to
  } else if (to === accountName) {
    direction = 'in'
    counterparty = from
  } else {
    return null
  }
  if (!isValidHiveAccountName(counterparty)) return null

  const amount = parseAmount(body.amount)
  if (!amount || Number(amount.value) <= 0) return null

  const parsedMemo = parsePurchaseMemo(body.memo)
  if (!parsedMemo) return null
  // The recipient is the seller: a memo naming a different author must not
  // create an order row in this account's history.
  if (parsedMemo.product.author !== to) return null

  const recurring = opName !== 'transfer'
  const recurrence = Number(body.recurrence)
  const recurrenceHours = recurring && Number.isFinite(recurrence) && recurrence > 0
    ? recurrence
    : 0

  const trxId = record.trx_id ? String(record.trx_id) : ''
  const zeroTrx = trxId !== '' && ZERO_TXID_RE.test(trxId)
  const virtual = opName === 'fill_recurrent_transfer' ||
    opName === 'failed_recurrent_transfer' ||
    Number(record.virtual_op) === 1 ||
    zeroTrx
  const txid = trxId && !zeroTrx ? trxId : ''

  const block = Number(record.block)
  const hasBlock = Number.isFinite(block) && block > 0
  const opInTrx = nonNegativeInteger(record.op_in_trx) || 0
  const virtualId = hasBlock ? String(block) + ':' + opInTrx : ''
  const id = virtual
    ? (virtualId || String(record.block || '') + ':' + index)
    : (txid ? txid + ':' + index : String(record.block || '') + ':' + index)

  let kind
  if (opName === 'recurrent_transfer') kind = 'plan'
  else if (opName === 'failed_recurrent_transfer') kind = 'failed'
  else kind = direction === 'out' ? 'purchase' : 'sale'

  return {
    id,
    kind,
    direction,
    counterparty,
    author: parsedMemo.product.author,
    permlink: parsedMemo.product.permlink,
    quantity: parsedMemo.quantity,
    amount: amount.label,
    currency: amount.currency,
    timestamp: String(record.timestamp || ''),
    memo: String(body.memo || ''),
    txid,
    recurring,
    recurrenceHours,
    remainingExecutions: nonNegativeInteger(body.remaining_executions),
    block: hasBlock ? block : null,
    opInTrx,
    virtual,
    virtualId,
    vault: isVaultMemo(body.memo)
  }
}

/**
 * Split products from an account's history into purchases, sales and failed
 * renewals. Rows are deduplicated by their stable id and returned newest first.
 * Plan-creation rows are intentionally excluded: a plan is not a payment.
 *
 * @returns {{ purchases: object[], sales: object[], failures: object[] }}
 */
export function collectOrders (rows, account) {
  const purchases = []
  const sales = []
  const failures = []
  const seen = new Set()
  for (const row of Array.isArray(rows) ? rows : []) {
    const order = orderFromHistoryRow(row, account)
    if (!order) continue
    if (seen.has(order.id)) continue
    seen.add(order.id)
    if (order.kind === 'purchase') purchases.push(order)
    else if (order.kind === 'sale') sales.push(order)
    else if (order.kind === 'failed') failures.push(order)
    // `plan` rows are deliberately ignored here; the subscriptions helpers
    // surface active plans from `find_recurrent_transfers` instead.
  }
  return {
    purchases: purchases.sort(newestFirst),
    sales: sales.sort(newestFirst),
    failures: failures.sort(newestFirst)
  }
}

/**
 * Return the most recent purchase of `product` by `account`, or null.
 *
 * This is the chain-backed alternative to remembering purchases in
 * localStorage: it works across the apex and a blog host because the history is
 * public, and it cannot claim a purchase before the transfer was broadcast.
 */
export function findProductPurchase (rows, account, product) {
  const target = productKey(product)
  if (!target) return null
  const { purchases } = collectOrders(rows, account)
  return purchases.find(order => productKey(order) === target) || null
}

/** Resolve the HIVE/HBD ticker a product is priced in, or ''. */
function productTicker (product) {
  const ticker = String(product && product.ticker || '').trim().toUpperCase()
  if (ticker) return ticker
  const currency = String(product && product.currency || '').trim().toUpperCase()
  const parts = currency.split(':')
  return (parts.length > 1 ? parts[parts.length - 1] : currency).trim()
}

/**
 * Whether an order paid at least the product's price for its quantity.
 *
 * Used to verify a "You bought this" badge. Returns false when the order or
 * product amount cannot be parsed, when the currencies differ, or when the
 * payment is short. Overpayment is accepted because a buyer may tip.
 */
export function orderAmountCoversProduct (order, product) {
  if (!order || !product) return false
  const amount = parseAmount(order.amount)
  if (!amount) return false
  const price = Number(product.price)
  if (!Number.isFinite(price) || price <= 0) return false
  const ticker = productTicker(product)
  if (!ticker || amount.currency !== ticker) return false
  const quantity = Number(order.quantity)
  if (!Number.isFinite(quantity) || quantity < 1) return false
  const expected = price * quantity
  if (!Number.isFinite(expected)) return false
  return Number(amount.value) + 1e-9 >= expected
}

/**
 * Most recent purchase that actually covers the product's current price and
 * currency. Prefer this for badges and review eligibility: a later underpaid
 * transfer must not hide an earlier valid purchase.
 */
export function findCoveredProductPurchase (rows, account, product) {
  const target = productKey(product)
  if (!target) return null
  const { purchases } = collectOrders(rows, account)
  return purchases.find(order =>
    productKey(order) === target && orderAmountCoversProduct(order, product)
  ) || null
}

/**
 * Normalise one row from `condenser_api.find_recurrent_transfers`.
 *
 * Returns null for cancelled (zero-amount) rows, malformed amounts, missing
 * accounts/recurrence and rows whose memo is not a product purchase memo.
 */
export function subscriptionFromRecurrent (row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null
  const from = normalizeAccount(row.from)
  const to = normalizeAccount(row.to)
  if (!isValidHiveAccountName(from) || !isValidHiveAccountName(to)) return null

  const amount = parseAmount(row.amount)
  if (!amount || Number(amount.value) <= 0) return null

  const memo = typeof row.memo === 'string' ? row.memo : ''
  const parsedMemo = parsePurchaseMemo(memo)
  if (!parsedMemo) return null
  if (parsedMemo.product.author !== to) return null

  const recurrence = Number(row.recurrence)
  if (!Number.isFinite(recurrence) || recurrence <= 0) return null

  const remaining = Number(row.remaining_executions)
  const pairId = Math.trunc(Number(row.pair_id)) || 0

  return {
    id: row.id !== undefined && row.id !== null ? String(row.id) : from + ':' + to + ':' + memo,
    to,
    from,
    amount: amount.label,
    currency: amount.currency,
    memo,
    recurrenceHours: recurrence,
    remainingExecutions: Number.isFinite(remaining) ? Math.max(0, Math.trunc(remaining)) : null,
    nextExecution: typeof row.trigger_date === 'string' ? row.trigger_date : '',
    pairId,
    product: parsedMemo.product,
    vault: isVaultMemo(memo)
  }
}

/**
 * Build the exact `recurrent_transfer` that cancels a subscription.
 *
 * Cancellation repeats the original transfer with a zero amount and the same
 * memo/recurrence. HF28 expects `executions: 2`; `pair_id` is carried through
 * `extensions` so the chain can find the pair it replaces.
 *
 * @returns {[string, object] | null}
 */
export function buildCancelOperation (subscription, username) {
  if (!subscription || typeof subscription !== 'object') return null
  const from = normalizeAccount(subscription.from)
  const to = normalizeAccount(subscription.to)
  const name = normalizeAccount(username)
  if (!name || name !== from) return null
  if (!isValidHiveAccountName(from) || !isValidHiveAccountName(to)) return null

  const amount = parseAmount(subscription.amount)
  if (!amount || Number(amount.value) <= 0) return null

  const memo = typeof subscription.memo === 'string' ? subscription.memo : ''
  if (!memo.trim()) return null

  const recurrence = Math.trunc(Number(subscription.recurrenceHours))
  if (!Number.isFinite(recurrence) || recurrence <= 0) return null

  const pairId = Math.trunc(Number(subscription.pairId)) || 0
  const extensions = pairId > 0
    ? [{ type: 1, value: { pair_id: pairId } }]
    : []

  return ['recurrent_transfer', {
    to,
    from,
    amount: ZERO_AMOUNT + ' ' + amount.currency,
    memo,
    recurrence,
    executions: 2,
    extensions
  }]
}
