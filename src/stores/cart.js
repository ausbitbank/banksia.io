// Local shopping cart for the Hive Open Market shop.
//
// The cart is only a list of product references and quantities. It stores no
// prices, titles or seller data: those are re-read from Hive at checkout so a
// stale or tampered localStorage entry cannot change an amount. Persistence is
// best-effort, so private mode keeps the in-memory cart working.

import { defineStore } from 'pinia'
import { BLOG_MAX_CART_ITEMS } from 'src/config/blog'
import {
  CART_STORAGE_KEY,
  MAX_CART_QUANTITY,
  cartItemKey,
  clampCartQuantity,
  normalizeCartItem,
  persistCartItems,
  readCartItems
} from 'src/services/shop/shopItems.js'

// Re-export the shared cart-line helpers so every existing import keeps
// working and the store stays the public entry point for the cart shape.
export {
  CART_STORAGE_KEY,
  MAX_CART_QUANTITY,
  cartItemKey,
  clampCartQuantity,
  persistCartItems,
  readCartItems
}

export const useCartStore = defineStore('shopCart', {
  state: () => ({
    items: readCartItems()
  }),
  getters: {
    count: state => state.items.reduce((total, item) => total + item.quantity, 0),
    lineCount: state => state.items.length,
    keys: state => state.items.map(item => cartItemKey(item)),
    isFull: state => state.items.length >= BLOG_MAX_CART_ITEMS
  },
  actions: {
    has (key) {
      const wanted = String(key || '')
      return this.items.some(item => cartItemKey(item) === wanted)
    },
    /**
     * Add one item or increase its quantity. Returns false when the item is
     * invalid or the 20-line cap is reached.
     */
    add (value) {
      const item = normalizeCartItem(value)
      if (!item) return false
      const key = cartItemKey(item)
      const existing = this.items.find(entry => cartItemKey(entry) === key)
      if (existing) {
        existing.quantity = clampCartQuantity(existing.quantity + item.quantity)
        persistCartItems(this.items)
        return true
      }
      if (this.items.length >= BLOG_MAX_CART_ITEMS) return false
      this.items.push(item)
      persistCartItems(this.items)
      return true
    },
    /**
     * Merge a list of cart references, for the blog-host `?items=` handoff.
     *
     * New lines are appended; an existing line keeps whichever quantity is
     * larger, so replaying the same handoff is idempotent. The 20-line cap is
     * respected and storage is written once.
     */
    merge (values) {
      const list = Array.isArray(values) ? values : []
      let changed = false
      for (const value of list) {
        const item = normalizeCartItem(value)
        if (!item) continue
        const key = cartItemKey(item)
        const existing = this.items.find(entry => cartItemKey(entry) === key)
        if (existing) {
          const quantity = Math.max(existing.quantity, item.quantity)
          if (quantity !== existing.quantity) {
            existing.quantity = quantity
            changed = true
          }
          continue
        }
        if (this.items.length >= BLOG_MAX_CART_ITEMS) continue
        this.items.push(item)
        changed = true
      }
      if (changed) persistCartItems(this.items)
      return changed
    },
    remove (key) {
      const wanted = String(key || '')
      const index = this.items.findIndex(item => cartItemKey(item) === wanted)
      if (index === -1) return false
      this.items.splice(index, 1)
      persistCartItems(this.items)
      return true
    },
    setQuantity (key, quantity) {
      const wanted = String(key || '')
      const item = this.items.find(entry => cartItemKey(entry) === wanted)
      if (!item) return false
      item.quantity = clampCartQuantity(quantity)
      persistCartItems(this.items)
      return true
    },
    clear () {
      this.items = []
      persistCartItems(this.items)
    },
    reload () {
      this.items = readCartItems()
    }
  }
})
