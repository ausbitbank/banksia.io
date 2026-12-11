// Canonical cart-line shape shared by the store, checkout helpers and pages.
//
// A cart line is only a product reference and a quantity. Prices, titles and
// sellers are deliberately absent: those are re-read from Hive at checkout.

import { BLOG_MAX_CART_ITEMS } from 'src/config/blog'
import { isValidHiveAccountName } from '../blog/blogHost'
import { ignoreError } from 'src/utils/bestEffort'

export const CART_STORAGE_KEY = 'banksia:shop-cart'
export const MAX_CART_QUANTITY = 99
export const PERMLINK_RE = /^[a-z0-9][a-z0-9._-]{0,255}$/i

export function cartItemKey (item) {
  if (!item) return ''
  return String(item.author || '').toLowerCase() + '/' + String(item.permlink || '')
}

export function clampCartQuantity (value) {
  const number = Math.floor(Number(value))
  if (!Number.isFinite(number)) return 1
  return Math.min(MAX_CART_QUANTITY, Math.max(1, number))
}

/** Validate one `{ author, permlink, quantity }` item, or return null. */
export function normalizeCartItem (value) {
  if (!value || typeof value !== 'object') return null
  const author = String(value.author || '').trim().toLowerCase()
  const permlink = String(value.permlink || '').trim()
  if (!isValidHiveAccountName(author) || !PERMLINK_RE.test(permlink)) return null
  return { author, permlink, quantity: clampCartQuantity(value.quantity) }
}

function defaultStorage () {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

/**
 * Read the cart from storage. Tolerates `[]`, `{ items: [] }`, malformed JSON,
 * duplicate keys and out-of-range quantities, capping at the shop maximum.
 */
export function readCartItems (storage) {
  const store = storage || defaultStorage()
  if (!store) return []
  try {
    const raw = JSON.parse(store.getItem(CART_STORAGE_KEY) || 'null')
    const list = Array.isArray(raw)
      ? raw
      : (raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items : [])
    const items = []
    const seen = new Set()
    for (const value of list) {
      const item = normalizeCartItem(value)
      if (!item) continue
      const key = cartItemKey(item)
      if (seen.has(key)) continue
      seen.add(key)
      items.push(item)
      if (items.length >= BLOG_MAX_CART_ITEMS) break
    }
    return items
  } catch {
    // Corrupt or unavailable storage must not stop the page rendering.
    return []
  }
}

export function persistCartItems (items, storage) {
  const store = storage || defaultStorage()
  if (!store) return
  try {
    if (!Array.isArray(items) || items.length === 0) {
      store.removeItem(CART_STORAGE_KEY)
      return
    }
    store.setItem(CART_STORAGE_KEY, JSON.stringify({ items }))
  } catch {
    // Ignore quota and private-mode failures; the in-memory cart still works.
    ignoreError()
  }
}
