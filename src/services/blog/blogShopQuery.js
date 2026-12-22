// Shareable filter state for the blog shop.
//
// Query -> filter state and filter state -> query are pure so the shop page can
// restore a shared link without loops and tests can cover the round trip.

export const SHOP_SORT_VALUES = ['newest', 'price-asc', 'price-desc']

export function shopQueryString (value) {
  const item = Array.isArray(value) ? value[0] : value
  return typeof item === 'string' ? item : ''
}

export function normalizeShopTag (value) {
  return shopQueryString(value).trim().replace(/^#/, '').toLowerCase()
}

export function shopQueriesEqual (left, right) {
  const a = left || {}
  const b = right || {}
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const key of keys) {
    if (shopQueryString(a[key]) !== shopQueryString(b[key])) return false
  }
  return true
}

function parseSoldOut (raw) {
  if (raw === '1' || raw === 'true') return true
  if (raw === '0' || raw === 'false') return false
  return null
}

/** Parse route query params into shop filter state. Invalid values become defaults. */
export function parseShopQuery (query) {
  const source = query || {}
  const rawSort = shopQueryString(source.sort)
  return {
    search: shopQueryString(source.q),
    tag: normalizeShopTag(source.tag),
    sort: SHOP_SORT_VALUES.includes(rawSort) ? rawSort : null,
    soldOut: parseSoldOut(shopQueryString(source.soldout))
  }
}

/**
 * Merge shop filter state into a query object, preserving unrelated params
 * and keeping defaults out of the URL so default pages stay clean.
 */
export function buildShopQuery (current, state, {
  defaultSort = 'newest',
  defaultSoldOut = false
} = {}) {
  const query = { ...(current || {}) }
  const set = (key, value) => {
    if (!value) delete query[key]
    else query[key] = value
  }
  const search = String(state && state.search || '').trim()
  const tag = normalizeShopTag(state && state.tag)
  const sort = SHOP_SORT_VALUES.includes(state && state.sort) ? state.sort : defaultSort
  set('q', search)
  set('tag', tag)
  set('sort', sort === defaultSort ? '' : sort)
  const soldOut = Boolean(state && state.soldOut)
  if (soldOut === Boolean(defaultSoldOut)) delete query.soldout
  else query.soldout = soldOut ? '1' : '0'
  return query
}
