// Runtime plan registry.
//
// The static plan catalogue lives in src/config/entitlementPlans.js. This
// module rewrites product authors to the configured seller and applies the
// operator's enable/disable lists.

import { ENTITLEMENT_PLANS } from '../../src/config/entitlementPlans.js'
import {
  normalizeEntitlementKind,
  normalizeProductRef
} from '../../src/services/entitlements.js'

function rewriteProduct (ref, seller) {
  const parsed = normalizeProductRef(ref)
  return parsed ? seller + '/' + parsed.permlink : ''
}

/**
 * @param {object} [options]
 * @param {string} [options.seller] payee account for every product
 * @param {string[]|null} [options.enabled] explicit allow-list; null keeps the
 *   catalogue defaults
 * @param {string[]} [options.disabled] explicit deny-list
 */
export function createPlanRegistry ({ seller = 'banksia-io', enabled = null, disabled = [] } = {}) {
  const owner = String(seller || '').trim().replace(/^@/, '').toLowerCase() || 'banksia-io'
  const enabledSet = Array.isArray(enabled) && enabled.length
    ? new Set(enabled.map(normalizeEntitlementKind).filter(Boolean))
    : null
  const disabledSet = new Set((Array.isArray(disabled) ? disabled : []).map(normalizeEntitlementKind).filter(Boolean))

  const plans = new Map()
  for (const source of ENTITLEMENT_PLANS) {
    const kind = normalizeEntitlementKind(source.kind)
    if (!kind) continue
    const on = enabledSet ? enabledSet.has(kind) : source.enabled !== false
    if (!on || disabledSet.has(kind)) continue
    const products = (Array.isArray(source.products) ? source.products : [])
      .map(product => ({ ...product, ref: rewriteProduct(product.ref, owner) }))
      .filter(product => product.ref)
    if (!products.length) continue
    const defaultProduct = rewriteProduct(source.defaultProduct, owner) || products[0].ref
    plans.set(kind, { ...source, kind, seller: owner, products, defaultProduct })
  }

  const byProduct = new Map()
  for (const plan of plans.values()) {
    for (const product of plan.products) byProduct.set(product.ref, { plan, product })
  }

  return {
    seller: owner,
    list: () => [...plans.values()],
    get: kind => plans.get(normalizeEntitlementKind(kind)) || null,
    product: ref => {
      const parsed = normalizeProductRef(ref)
      return parsed ? byProduct.get(parsed.ref) || null : null
    },
    has: kind => plans.has(normalizeEntitlementKind(kind))
  }
}
