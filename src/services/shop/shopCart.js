// Cart and checkout helpers for the Hive Open Market shop.
//
// The URL only ever selects products and quantities. Amounts, sellers and
// memos are re-derived from the product posts fetched at checkout, so a crafted
// `/checkout?items=...` link cannot change what is paid.

import {
  BLOG_MAX_CART_ITEMS,
  SHOP_MAX_RECURRENCE_DURATION_HOURS,
  SHOP_MAX_RECURRENCE_HOURS,
  SHOP_MAX_SUBSCRIPTION_EXECUTIONS,
  SHOP_MIN_RECURRENCE_HOURS,
  SHOP_MIN_SUBSCRIPTION_EXECUTIONS
} from 'src/config/blog'
import { isValidHiveAccountName } from '../blog/blogHost'
import {
  formatProductAmount,
  isPurchasable,
  isSupportedProduct,
  productTotalLabel,
  purchaseMemo
} from '../hive/hiveMarket'
import { buildEntitlementMemo } from '../entitlements.js'
import { isMembershipProduct } from './shopMembership'
import {
  CART_STORAGE_KEY,
  MAX_CART_QUANTITY,
  cartItemKey,
  clampCartQuantity,
  normalizeCartItem
} from './shopItems'

export { CART_STORAGE_KEY, MAX_CART_QUANTITY, cartItemKey }
// Kept as an alias so older imports keep working. The chain caps a recurrent
// transfer's lifetime at 730 days, so this is an upper bound, never a default.
export const MAX_SUBSCRIPTION_EXECUTIONS = SHOP_MAX_SUBSCRIPTION_EXECUTIONS

/**
 * Largest execution count a recurrence can legally use, or 0 when the
 * recurrence itself is invalid.
 *
 * Hive limits a recurrent transfer to 730 days of lifetime and 12 executions.
 * The count is derived from the recurrence so a daily plan is not queued with
 * a year's worth of payments (which the chain would reject).
 */
export function maxSubscriptionExecutions (recurrenceHours) {
  const hours = Number(recurrenceHours)
  if (!Number.isInteger(hours) || hours < SHOP_MIN_RECURRENCE_HOURS || hours > SHOP_MAX_RECURRENCE_HOURS) {
    return 0
  }
  const max = Math.min(
    SHOP_MAX_SUBSCRIPTION_EXECUTIONS,
    Math.floor(SHOP_MAX_RECURRENCE_DURATION_HOURS / hours)
  )
  return max >= SHOP_MIN_SUBSCRIPTION_EXECUTIONS ? max : 0
}

/** Every valid execution count for a recurrence, e.g. `[2, 3, ..., max]`. */
export function subscriptionExecutionOptions (recurrenceHours) {
  const max = maxSubscriptionExecutions(recurrenceHours)
  if (!max) return []
  const options = []
  for (let count = SHOP_MIN_SUBSCRIPTION_EXECUTIONS; count <= max; count += 1) {
    options.push(count)
  }
  return options
}

/**
 * Clamp a requested execution count to the valid range for a recurrence.
 *
 * Returns 0 when no valid schedule exists. One execution is never returned:
 * a "recurring" transfer with one execution is a one-time payment in disguise.
 */
export function clampExecutions (value, recurrenceHours) {
  const max = maxSubscriptionExecutions(recurrenceHours)
  if (!max) return 0
  const number = Math.floor(Number(value))
  if (!Number.isFinite(number)) return max
  return Math.min(max, Math.max(SHOP_MIN_SUBSCRIPTION_EXECUTIONS, number))
}

function decode (value) {
  try {
    return decodeURIComponent(String(value || '').replace(/\+/g, ' '))
  } catch {
    return String(value || '')
  }
}

function itemFromReference (reference) {
  const raw = String(reference || '').trim()
  if (!raw) return null
  const separator = raw.lastIndexOf(':')
  const hasQuantity = separator > -1
  const path = hasQuantity ? raw.slice(0, separator) : raw
  const quantity = hasQuantity ? raw.slice(separator + 1) : 1
  const slash = path.indexOf('/')
  if (slash < 1) return null
  return normalizeCartItem({
    author: path.slice(0, slash),
    permlink: path.slice(slash + 1),
    quantity
  })
}

function collectReferences (query, output) {
  if (query === null || query === undefined) return output
  if (Array.isArray(query)) {
    for (const entry of query) collectReferences(entry, output)
    return output
  }
  if (typeof query === 'object') {
    if (query.author !== undefined || query.permlink !== undefined) {
      output.push(query)
      return output
    }
    if (query.items !== undefined) return collectReferences(query.items, output)
    return output
  }
  for (const part of String(query).split(',')) output.push(part)
  return output
}

/**
 * Parse a checkout `items` query into safe cart items.
 *
 * Accepts `alice%2Fhosting:1,bob%2Fart:2`, the decoded form, repeated query
 * values (`items=a:1&items=b:2`), and `{ items: [...] }`. Everything else is
 * ignored: only account, permlink and a clamped quantity survive.
 */
export function parseCheckoutItems (query) {
  const references = collectReferences(query, [])
  const items = []
  const seen = new Set()
  for (const reference of references) {
    const item = typeof reference === 'string'
      ? itemFromReference(decode(reference))
      : normalizeCartItem(reference)
    if (!item) continue
    const key = cartItemKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    items.push(item)
    if (items.length >= BLOG_MAX_CART_ITEMS) break
  }
  return items
}

/** Serialize cart items as `alice%2Fhosting:1,bob%2Fart:2`. */
export function serializeCheckoutItems (items) {
  if (!Array.isArray(items)) return ''
  const parts = []
  const seen = new Set()
  for (const value of items) {
    const item = normalizeCartItem(value)
    if (!item) continue
    const key = cartItemKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    parts.push(encodeURIComponent(key) + ':' + item.quantity)
    if (parts.length >= BLOG_MAX_CART_ITEMS) break
  }
  return parts.join(',')
}

export function checkoutUrl (items) {
  const serialized = serializeCheckoutItems(items)
  return serialized ? '/checkout?items=' + serialized : '/checkout'
}

/**
 * Build the single chain operation for one product line.
 *
 * Subscriptions always use `recurrent_transfer` with quantity 1 and the
 * recurrence advertised by the product post. One-time products use a normal
 * `transfer`. Amounts are the 3-decimal product total, never a URL value.
 */
export function buildPaymentOperation (product, quantity = 1, username = '', { executions } = {}) {
  if (!product || !product.author || !product.permlink) return null
  const subscription = Boolean(product.subscription)
  const recurrenceHours = Number(product.recurrenceHours)
  const executionCount = subscription
    ? clampExecutions(executions, recurrenceHours)
    : 0
  // A malformed recurrence, or one outside Hive's window, has no safe schedule.
  // Never downgrade it to a one-time transfer: that would charge for a product
  // HOM would not list.
  if (subscription && !executionCount) return null

  const amount = subscription ? 1 : clampCartQuantity(quantity)
  const totalLabel = productTotalLabel(product, amount)
  if (!totalLabel || !(Number.parseFloat(totalLabel) > 0)) return null
  const to = String(product.author).toLowerCase()
  const from = String(username || '')
  // A transfer to yourself is invalid on chain. Never queue one from any shop
  // surface, even if a product was published by the signed-in account.
  if (from && from.trim().toLowerCase() === to) return null
  // An entitlement product needs the namespaced memo so the shared ledger can
  // verify the purchase. Account-scoped plans use the payer as the subject.
  const entitlementMemo = product.entitlement && product.entitlement.kind && from
    ? buildEntitlementMemo({
        product: product.author + '/' + product.permlink,
        kind: product.entitlement.kind,
        subject: from,
        account: from
      })
    : ''
  const memo = entitlementMemo || purchaseMemo(product.author, product.permlink, amount)

  if (subscription) {
    return ['recurrent_transfer', {
      to,
      from,
      amount: totalLabel,
      memo,
      recurrence: recurrenceHours,
      executions: executionCount,
      extensions: []
    }]
  }

  return ['transfer', { to, from, amount: totalLabel, memo }]
}

function indexProducts (products) {
  const map = new Map()
  const add = product => {
    if (!product || !product.author || !product.permlink) return
    map.set(cartItemKey(product), product)
  }
  if (products instanceof Map) {
    for (const product of products.values()) add(product)
  } else if (Array.isArray(products)) {
    for (const product of products) add(product)
  } else if (products && typeof products === 'object') {
    for (const product of Object.values(products)) add(product)
  }
  return map
}

/**
 * Build operations for every valid line, skipping missing or unpurchasable
 * products. Callers should use `validateCheckout` to explain the skips.
 */
export function buildCheckoutOperations (products, items, username, { executions, executionsByKey } = {}) {
  const catalog = indexProducts(products)
  const lines = []
  for (const value of Array.isArray(items) ? items : []) {
    const item = normalizeCartItem(value)
    if (!item) continue
    const key = cartItemKey(item)
    const product = catalog.get(key)
    if (!product || !isPurchasable(product)) continue
    // A Vault membership needs a reader key in the memo. Cart checkout cannot
    // supply one, so it must use the apex Subscribe flow instead.
    if (isMembershipProduct(product)) continue
    const requested = executionsByKey && executionsByKey[key] !== undefined
      ? executionsByKey[key]
      : executions
    const operation = buildPaymentOperation(product, item.quantity, username, { executions: requested })
    if (!operation) continue
    lines.push({
      product,
      item: { ...item, quantity: product.subscription ? 1 : item.quantity },
      operation,
      memo: operation[1].memo,
      totalLabel: operation[1].amount
    })
  }
  return lines
}

/**
 * Validate a checkout against freshly fetched products.
 *
 * Returns every problem in `errors` and a `lines` entry for each payable item
 * with the exact memo and per-payment total the queue would use.
 */
export function validateCheckout (products, items, username, { executionsByKey } = {}) {
  const list = Array.isArray(items) ? items : []
  const errors = []
  const invalid = []
  const lines = []
  const catalog = indexProducts(products)
  const buyer = String(username || '').trim().toLowerCase()

  const reject = (key, reason) => {
    errors.push(reason)
    invalid.push({ key, reason })
  }

  if (!String(username || '').trim()) {
    errors.push('Sign in with your Hive account to continue to checkout.')
  } else if (!isValidHiveAccountName(String(username).trim())) {
    errors.push('The signed-in Hive account name is not valid.')
  }
  if (list.length === 0) {
    errors.push('Your cart is empty.')
    return { ok: false, errors, invalid, lines }
  }

  for (const value of list) {
    const item = normalizeCartItem(value)
    if (!item) {
      reject('', 'A cart item has an invalid Hive account or permlink.')
      continue
    }
    const key = cartItemKey(item)
    const product = catalog.get(key)
    if (!product) {
      reject(key, '@' + key + ' could not be loaded from Hive.')
      continue
    }
    if (buyer && buyer === String(product.author || '').toLowerCase()) {
      reject(key, 'You cannot buy your own product (@' + key + ').')
      continue
    }
    if (isMembershipProduct(product)) {
      reject(key, '@' + key + ' is a Banksia Vault membership. Use the Subscribe page so your reader key can be attached.')
      continue
    }
    if (!isSupportedProduct(product)) {
      reject(key, '@' + key + ' uses a currency Banksia does not support yet.')
      continue
    }
    if (product.status !== 1) {
      reject(key, '@' + key + ' is ' + String(product.statusLabel || 'unavailable').toLowerCase() + '.')
      continue
    }
    const subscription = Boolean(product.subscription)
    const recurrenceHours = subscription ? Number(product.recurrenceHours) || 0 : 0
    if (subscription && !maxSubscriptionExecutions(recurrenceHours)) {
      reject(key, '@' + key + ' does not have a valid recurring payment schedule.')
      continue
    }
    const rawQuantity = Number(value.quantity)
    if (!subscription && (!Number.isInteger(rawQuantity) || rawQuantity < 1 || rawQuantity > MAX_CART_QUANTITY)) {
      reject(key, 'Quantity for @' + key + ' must be between 1 and ' + MAX_CART_QUANTITY + '.')
      continue
    }
    const quantity = subscription ? 1 : clampCartQuantity(rawQuantity)
    const requested = executionsByKey && executionsByKey[key] !== undefined
      ? executionsByKey[key]
      : undefined
    const operation = buildPaymentOperation(product, quantity, username, { executions: requested })
    if (!operation) {
      reject(key, '@' + key + ' could not be paid safely.')
      continue
    }
    lines.push({
      key,
      product,
      item: { author: item.author, permlink: item.permlink, quantity },
      quantity,
      operation,
      executions: subscription ? operation[1].executions : 1,
      totalLabel: operation[1].amount,
      memo: operation[1].memo,
      subscription,
      recurrenceHours
    })
  }

  return { ok: errors.length === 0, errors, invalid, lines }
}

/** Format a per-currency total without ever adding HBD and HIVE together. */
export function totalsByTicker (lines) {
  const totals = new Map()
  for (const line of Array.isArray(lines) ? lines : []) {
    const product = line && (line.product || line)
    if (!product || !product.ticker) continue
    const quantity = line && line.quantity ? line.quantity : 1
    const amount = Number(product.price) * Math.max(1, Number(quantity) || 1)
    if (!Number.isFinite(amount)) continue
    totals.set(product.ticker, (totals.get(product.ticker) || 0) + amount)
  }
  return [...totals].map(([ticker, amount]) => ({
    ticker,
    label: formatProductAmount(amount, ticker)
  }))
}
