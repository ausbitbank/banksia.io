// Hive Open Market data layer for the read-only blog shop.
//
// A product is a normal Hive post whose `json_metadata` says
// `content_type: "product"`. The chain post is the only source of truth for
// money: even when the market API supplies discovery candidates, its `price`
// field is a milli-ticker integer and is deliberately ignored. Every candidate
// is re-read from chain and normalised with `normalizeProduct` before display.
//
// Reads are paginated with an opaque cursor and never throw on a malformed
// post: bad products are skipped so one bad row cannot break a shop page.

import {
  SHOP_MAX_PRODUCT_PRICE,
  SHOP_MAX_RECURRENCE_HOURS,
  SHOP_MIN_RECURRENCE_HOURS
} from 'src/config/blog'
import { stripMarkdownImages, stripMarkdownLinks } from '../../utils/media'
import { blogPostImage } from '../blog/blogPosts'
import { fetchAccountPosts, fetchPostContent, fetchRankedPosts } from '../chain/chainData'
import { parseEntitlementProduct } from '../entitlements.js'
import { postMetadata } from '../post/posts'

const SUPPORTED = {
  'HIVE:HBD': 'HBD',
  'HIVE:HIVE': 'HIVE'
}

const STATUS_LABELS = {
  1: 'Available',
  2: 'Inactive',
  3: 'Out of stock'
}

const SCHEMA_AVAILABILITY = {
  1: 'https://schema.org/InStock',
  2: 'https://schema.org/Discontinued',
  3: 'https://schema.org/OutOfStock'
}

/** Discovery only. Money from this endpoint is unverified and never displayed. */
const MARKET_API = 'https://market-api.hivehub.dev/products'
// Keep this short. The Playwright e2e mocks only intercept Hive chain calls, so
// an external market-api request can otherwise hang the shop page. A timeout
// falls back to the chain feed for single-author/single-tag/global listings.
const MARKET_API_TIMEOUT_MS = 2000

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50
const CHAIN_PAGE_SIZE = 20
const MAX_CHAIN_PAGES = 10
const FEATURED_LIMIT = 20
const CURSOR_PREFIX = 'hm1.'
// Discovery filters are bounded so a settings blob or a crafted URL cannot ask
// the market API for an unbounded OR expression.
const MAX_AUTHOR_FILTERS = 20
const MAX_TAG_FILTERS = 6
const MAX_SEARCH_LENGTH = 80
const MARKET_READ_CONCURRENCY = 8

function clampLimit (value) {
  const count = Math.trunc(Number(value))
  if (!Number.isFinite(count) || count <= 0) return DEFAULT_LIMIT
  return Math.min(MAX_LIMIT, Math.max(1, count))
}

function normalizeAuthor (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function normalizeTag (value) {
  return String(value || '').trim().replace(/^#/, '').toLowerCase()
}

/** Normalise an `author`/`authors` or `tag`/`tags` input into a bounded list. */
function uniqueList (values, normalize, cap) {
  const out = []
  const seen = new Set()
  const list = Array.isArray(values) ? values : [values]
  for (const value of list) {
    const normalized = normalize(value)
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    out.push(normalized)
    if (out.length >= cap) break
  }
  return out
}

/** Author names safe to place inside a PostgREST filter. */
function marketAuthor (value) {
  return normalizeAuthor(value).replace(/[^a-z0-9.-]/g, '')
}

/** Hive tags safe to place inside a JSON containment filter. */
function marketTag (value) {
  const tag = normalizeTag(value).replace(/[^a-z0-9-]/g, '')
  return /^[a-z0-9][a-z0-9-]{0,23}$/.test(tag) ? tag : ''
}

/**
 * PostgREST uses commas and parentheses as syntax separators and `*` as the
 * `ilike` wildcard. Remove anything that could change the query tree, then cap
 * the term so a huge paste cannot become an enormous URL.
 */
function sanitizeSearch (value) {
  return String(value || '')
    .replace(/[(),*%\\"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SEARCH_LENGTH)
}

/** Dedupe key: Hive account names are case-insensitive; permlinks are matched
 * case-insensitively too so the same product cannot appear twice. */
function productKey (product) {
  return String(product.author).toLowerCase() + '/' + String(product.permlink).toLowerCase()
}

function productAllowed (product, includeInactive) {
  if (!product) return false
  return includeInactive ? true : product.status === 1
}

/** Degraded local search used only when the discovery API is unavailable. */
function productMatchesSearch (product, term) {
  if (!term) return true
  const tags = Array.isArray(product.tags) ? product.tags : []
  return [product.title, product.body, ...tags].join(' ').toLowerCase().includes(term.toLowerCase())
}

/** Cursors are opaque to callers. The encoding is an implementation detail. */
export function encodeCursor (value) {
  return CURSOR_PREFIX + encodeURIComponent(JSON.stringify(value))
}

export function decodeCursor (cursor) {
  if (typeof cursor !== 'string' || !cursor.startsWith(CURSOR_PREFIX)) return null
  try {
    const parsed = JSON.parse(decodeURIComponent(cursor.slice(CURSOR_PREFIX.length)))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function formatProductAmount (value, ticker) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 1000) < 1) return ''
  return amount.toFixed(3) + ' ' + String(ticker || '').toUpperCase()
}

/** Every safe https image advertised by a post, in order, deduplicated. */
export function productImages (post) {
  const meta = postMetadata(post)
  const values = Array.isArray(meta.image) ? meta.image : [meta.image]
  const seen = new Set()
  const images = []
  for (const value of values) {
    if (typeof value !== 'string' || !/^https:\/\//i.test(value.trim())) continue
    const url = value.trim()
    if (seen.has(url)) continue
    seen.add(url)
    images.push(url)
  }
  return images
}

/** Parse a Hive post into a product, or return null when it is not one. */
export function normalizeProduct (post) {
  if (!post || !post.author || !post.permlink) return null
  const meta = postMetadata(post)
  if (String(meta.content_type || '').toLowerCase() !== 'product') return null
  const currency = String(meta.currency || '').toUpperCase()
  const ticker = SUPPORTED[currency] || ''
  const price = Number(meta.price)
  const milli = Math.round(price * 1000)
  // HOM prices are positive assets with at most three decimals. Reject values
  // that would round to zero or overflow the transfer amount.
  if (!ticker || !Number.isFinite(price) || price <= 0 || price > SHOP_MAX_PRODUCT_PRICE ||
    milli < 1 || Math.abs(price * 1000 - milli) > 1e-6) return null
  const statusValue = meta.status === undefined ? 1 : Number(meta.status)
  // HOM only defines 1/2/3. A malformed status must not be treated as active.
  if (!STATUS_LABELS[statusValue]) return null
  const status = statusValue
  const recurrenceRaw = Number(meta.subscription_recurrence)
  const recurrenceHours = Number.isFinite(recurrenceRaw) && recurrenceRaw > 0 ? recurrenceRaw : 0
  const wantsSubscription = meta.subscription === 1 || meta.subscription === true ||
    String(meta.subscription) === '1'
  // The indexer accepts a recurring product only when the recurrence is a whole
  // number of hours inside the protocol window. A malformed recurrence must not
  // be downgraded to a one-time transfer: that would take money for a product
  // HOM itself would not list.
  if (wantsSubscription && (
    !Number.isInteger(recurrenceHours) ||
    recurrenceHours < SHOP_MIN_RECURRENCE_HOURS ||
    recurrenceHours > SHOP_MAX_RECURRENCE_HOURS
  )) return null
  const subscription = wantsSubscription
  const tags = Array.isArray(meta.tags)
    ? [...new Set(
        meta.tags
          .filter(tag => typeof tag === 'string' && tag.trim())
          .map(tag => tag.trim().replace(/^#+/, '').toLowerCase())
          .filter(Boolean)
      )].slice(0, 6)
    : []
  const images = productImages(post)
  const entitlementProduct = parseEntitlementProduct(post)
  // Custom domains use a host subject and a dedicated purchase flow, so the
  // generic shop does not build their memo. Every other entitlement product is
  // scoped to the paying account.
  const entitlement = entitlementProduct && entitlementProduct.kind !== 'custom_domain'
    ? { kind: entitlementProduct.kind, oneTime: entitlementProduct.oneTime === true }
    : null
  return {
    author: String(post.author).toLowerCase(),
    permlink: String(post.permlink),
    title: String(post.title || post.permlink),
    body: String(post.body || ''),
    created: post.created || '',
    image: blogPostImage(post) || images[0] || '',
    images,
    currency,
    ticker,
    price,
    priceLabel: formatProductAmount(price, ticker),
    status,
    statusLabel: STATUS_LABELS[status],
    subscription,
    recurrenceHours: subscription ? recurrenceHours : 0,
    tags,
    entitlement,
    post
  }
}

/** Backwards-compatible name kept from the original blog shop module. */
export const parseProductMetadata = normalizeProduct

export function productTotalLabel (product, quantity = 1) {
  if (!product) return ''
  return formatProductAmount(product.price * Math.max(1, Number(quantity) || 1), product.ticker)
}

export function purchaseMemo (author, permlink, quantity = 1) {
  return JSON.stringify({
    product: String(author).toLowerCase() + '/' + String(permlink),
    quantity: Math.max(1, Number(quantity) || 1)
  })
}

export function isSupportedProduct (product) {
  return Boolean(product && SUPPORTED[product.currency])
}

export function isPurchasable (product) {
  return Boolean(product && isSupportedProduct(product) && product.status === 1)
}

/**
 * schema.org Product/Offer for a Hive Open Market product.
 *
 * `priceCurrency` is the Hive ticker (`HBD` or `HIVE`). HBD is not an ISO 4217
 * currency, so there is no honest ISO code to substitute: schema.org accepts a
 * text currency, and we document the mapping instead of faking `USD`. Google's
 * rich-result validator may therefore decline the offer; the JSON-LD still
 * describes the product correctly for other consumers.
 */
export function productJsonLd (product, url) {
  if (!product) return null
  const productUrl = String(url || '')
  const images = product.images && product.images.length
    ? product.images
    : (product.image ? [product.image] : [])
  const description = stripMarkdownLinks(stripMarkdownImages(String(product.body || '')))
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300)
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description,
    sku: product.author + '/' + product.permlink,
    url: productUrl || undefined,
    image: images.length ? images : undefined,
    offers: {
      '@type': 'Offer',
      url: productUrl || undefined,
      price: Number(product.price).toFixed(3),
      priceCurrency: product.ticker,
      availability: SCHEMA_AVAILABILITY[product.status] || 'https://schema.org/InStock',
      seller: {
        '@type': 'Person',
        name: '@' + product.author,
        url: 'https://banksia.io/@' + product.author
      }
    }
  }
}

function parseFeaturedRef (value) {
  if (typeof value !== 'string') return null
  const match = value.trim().replace(/^@/, '').match(/^([^/\s]+)\/([^/\s]+)$/)
  if (!match) return null
  return { author: match[1].toLowerCase(), permlink: match[2] }
}

/**
 * Resolve curated `author/permlink` entries from chain. Invalid or missing
 * posts are skipped rather than failing the whole listing.
 */
async function resolveFeatured (featured, includeInactive) {
  const refs = []
  const seenRefs = new Set()
  for (const entry of (Array.isArray(featured) ? featured : []).slice(0, FEATURED_LIMIT)) {
    const ref = parseFeaturedRef(entry)
    if (!ref) continue
    const key = ref.author + '/' + ref.permlink.toLowerCase()
    if (seenRefs.has(key)) continue
    seenRefs.add(key)
    refs.push(ref)
  }
  if (refs.length === 0) return []

  const posts = await Promise.all(
    refs.map(ref => fetchPostContent(ref.author, ref.permlink).catch(() => null))
  )

  const products = []
  const seen = new Set()
  for (const post of posts) {
    const product = normalizeProduct(post)
    if (!productAllowed(product, includeInactive)) continue
    const key = productKey(product)
    if (seen.has(key)) continue
    seen.add(key)
    products.push(product)
  }
  return products
}

function chainParams ({ author, tag, start }) {
  const params = { limit: CHAIN_PAGE_SIZE }
  if (author) {
    params.sort = 'posts'
    params.account = author
    params.observer = ''
  } else {
    params.sort = 'created'
    if (tag) params.tag = tag
  }
  if (start && start.a && start.p) {
    params.start_author = start.a
    params.start_permlink = start.p
  }
  return params
}

/**
 * Walk bridge feed pages until `need` products are collected. The cursor
 * remembers the last raw post examined, not a product offset, so skipped
 * non-products and inactive rows are never re-read.
 */
async function collectChain ({ author, tag, start, need, includeInactive, seen }) {
  const items = []
  let cursor = start && start.a && start.p ? { a: start.a, p: start.p } : null
  let exhausted = false

  for (let page = 0; page < MAX_CHAIN_PAGES && items.length < need; page += 1) {
    const params = chainParams({ author, tag, start: cursor })
    // A node failure is not an empty catalogue. Let the page show a retryable
    // error instead of claiming the shop has no products.
    const rows = author ? await fetchAccountPosts(params) : await fetchRankedPosts(params)
    if (!Array.isArray(rows) || rows.length === 0) {
      exhausted = true
      break
    }

    let advanced = false
    for (const row of rows) {
      if (!row || !row.author || !row.permlink) continue
      cursor = { a: String(row.author), p: String(row.permlink) }
      advanced = true

      const product = normalizeProduct(row)
      if (!productAllowed(product, includeInactive)) continue
      const key = productKey(product)
      if (seen.has(key)) continue
      seen.add(key)
      items.push(product)
      if (items.length >= need) break
    }

    // A page of unusable rows would otherwise loop forever on the same cursor.
    if (!advanced) {
      exhausted = true
      break
    }
    if (rows.length < CHAIN_PAGE_SIZE) {
      exhausted = true
      break
    }
  }

  return {
    items,
    nextCursor: exhausted || !cursor ? null : encodeCursor({ ...cursor })
  }
}

/**
 * Build a PostgREST discovery URL. Only `author,permlink` is selected: money,
 * status and titles must always come from the chain post, never from the API.
 *
 * Verified filter shapes:
 * - `author=eq.<name>`
 * - `author=in.(a,b)`
 * - `tags=cs.%5B%22hosting%22%5D` (JSON containment, single tag)
 * - `or=(tags.cs.%5B%22a%22%5D,tags.cs.%5B%22b%22%5D)` (multiple tags)
 * - `or=(post_title.ilike.*term*,post_body.ilike.*term*)` (search)
 */
export function marketDiscoveryUrl ({
  authors = [],
  tags = [],
  search = '',
  offset = 0,
  count = CHAIN_PAGE_SIZE
} = {}) {
  const authorNames = uniqueList(authors, marketAuthor, MAX_AUTHOR_FILTERS)
  const tagNames = uniqueList(tags, marketTag, MAX_TAG_FILTERS)
  const term = sanitizeSearch(search)
  const parts = [
    'select=author,permlink',
    'order=created.desc',
    'limit=' + Math.max(1, Math.min(MAX_LIMIT, Math.trunc(count) || CHAIN_PAGE_SIZE)),
    'offset=' + Math.max(0, Math.trunc(offset) || 0)
  ]

  if (authorNames.length === 1) {
    parts.push('author=eq.' + encodeURIComponent(authorNames[0]))
  } else if (authorNames.length > 1) {
    parts.push('author=in.(' + authorNames.map(encodeURIComponent).join(',') + ')')
  }

  // A single tag is a plain containment filter. Multiple tags and search are
  // OR groups; when both exist they are ANDed so tag and search both apply.
  const groups = []
  if (tagNames.length === 1) {
    parts.push('tags=cs.' + encodeURIComponent(JSON.stringify([tagNames[0]])))
  } else if (tagNames.length > 1) {
    groups.push(tagNames.map(tag => 'tags.cs.' + encodeURIComponent(JSON.stringify([tag]))))
  }
  if (term) {
    const pattern = encodeURIComponent('*' + term + '*')
    groups.push([
      'post_title.ilike.' + pattern,
      'post_body.ilike.' + pattern
    ])
  }
  if (groups.length === 1) {
    parts.push('or=(' + groups[0].join(',') + ')')
  } else if (groups.length > 1) {
    parts.push('and=(' + groups.map(group =>
      group.length === 1 ? group[0] : 'or(' + group.join(',') + ')'
    ).join(',') + ')')
  }

  return MARKET_API + '?' + parts.join('&')
}

/**
 * Ask the market API for discovery candidates only. Any failure (including the
 * short timeout that keeps e2e from hanging on an unmocked external host)
 * returns null so callers can fail open to chain reads.
 */
async function fetchMarketCandidates ({ authors, tags, search, offset, count }) {
  if (typeof fetch !== 'function') return null
  const url = marketDiscoveryUrl({ authors, tags, search, offset, count })
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timeout = controller ? setTimeout(() => controller.abort(), MARKET_API_TIMEOUT_MS) : null
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    })
    if (!response || !response.ok) return null
    const rows = await response.json()
    return Array.isArray(rows) ? rows : null
  } catch {
    return null
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}

/** Run async work with a bounded number of concurrent chain reads. */
async function mapWithConcurrency (items, limit, mapper) {
  const results = new Array(items.length)
  let nextIndex = 0
  const workers = Math.min(Math.max(1, limit), items.length)
  await Promise.all(Array.from({ length: workers }, async () => {
    while (true) {
      const index = nextIndex++
      if (index >= items.length) return
      results[index] = await mapper(items[index], index)
    }
  }))
  return results
}

/** One API-discovery batch, resolving each candidate against its chain post. */
async function collectMarketApi ({ authors, tags, search, offset, need, includeInactive, seen }) {
  const batchSize = Math.min(MAX_LIMIT, Math.max(CHAIN_PAGE_SIZE, need * 2))
  const rows = await fetchMarketCandidates({ authors, tags, search, offset, count: batchSize })
  if (rows === null) return null
  if (rows.length === 0) return { items: [], nextCursor: null }

  const posts = await mapWithConcurrency(rows, MARKET_READ_CONCURRENCY, row => {
    if (!row || !row.author || !row.permlink) return null
    return fetchPostContent(row.author, row.permlink).catch(() => null)
  })

  const items = []
  let consumed = 0
  for (let index = 0; index < rows.length && items.length < need; index += 1) {
    consumed = index + 1
    const product = normalizeProduct(posts[index])
    if (!productAllowed(product, includeInactive)) continue
    const key = productKey(product)
    if (seen.has(key)) continue
    seen.add(key)
    items.push(product)
  }

  const more = rows.length === batchSize || consumed < rows.length
  return {
    items,
    nextCursor: more ? encodeCursor({ o: offset + consumed }) : null
  }
}

/**
 * List products for a shop page.
 *
 * - `author`/`authors` filter by one or more sellers; `tag`/`tags` filter by
 *   one or more Hive tags; `search` matches title/body. Any filter uses the
 *   market API for discovery first and falls back to a chain feed only when the
 *   filter can be represented by that feed (single author/tag/global).
 * - `cursor` is opaque and must be passed back unchanged; `nextCursor` is null
 *   once the listing is exhausted.
 * - `featured` (`author/permlink` entries) is resolved from chain and
 *   prepended in order on the first page only.
 * - `includeInactive` defaults to false, which returns status 1 only.
 */
export async function listProducts ({
  author = '',
  authors = [],
  tag = '',
  tags = [],
  search = '',
  limit = DEFAULT_LIMIT,
  cursor = null,
  includeInactive = false,
  featured = []
} = {}) {
  const size = clampLimit(limit)
  const authorList = uniqueList(
    [author, ...(Array.isArray(authors) ? authors : [])],
    normalizeAuthor,
    MAX_AUTHOR_FILTERS
  )
  const tagList = uniqueList(
    [tag, ...(Array.isArray(tags) ? tags : [])],
    normalizeTag,
    MAX_TAG_FILTERS
  )
  const searchTerm = sanitizeSearch(search)
  const firstPage = !cursor
  const seen = new Set()
  const items = []

  if (firstPage) {
    for (const product of await resolveFeatured(featured, includeInactive)) {
      const key = productKey(product)
      if (seen.has(key)) continue
      seen.add(key)
      items.push(product)
    }
  }

  const need = size - items.length
  if (need <= 0) return { items: items.slice(0, size), nextCursor: null }

  const decoded = firstPage ? null : decodeCursor(cursor)
  if (!firstPage && !decoded) return { items: [], nextCursor: null }

  let page
  // Degraded filters used only when the discovery API is unavailable. The
  // server path does this filtering in PostgREST; the chain fallback applies
  // it over the fetched page so an author+tag click still narrows the list.
  const filterFallbackItems = (items) => {
    let filtered = items
    if (authorList.length && tagList.length === 1) {
      filtered = filtered.filter(product =>
        Array.isArray(product.tags) && product.tags.includes(tagList[0])
      )
    }
    if (searchTerm) {
      filtered = filtered.filter(product => productMatchesSearch(product, searchTerm))
    }
    return filtered
  }

  if (!firstPage && decoded && decoded.a && decoded.p && !Number.isFinite(Number(decoded.o))) {
    // Continue a chain-feed page that began because the API was unavailable.
    const fallback = await collectChain({
      author: authorList.length === 1 ? authorList[0] : '',
      tag: authorList.length === 0 && tagList.length === 1 ? tagList[0] : '',
      start: decoded,
      need,
      includeInactive,
      seen
    })
    page = {
      items: filterFallbackItems(fallback.items),
      nextCursor: fallback.nextCursor
    }
  } else {
    const offset = decoded && Number.isFinite(Number(decoded.o))
      ? Math.max(0, Number(decoded.o))
      : 0
    page = await collectMarketApi({
      authors: authorList,
      tags: tagList,
      search: searchTerm,
      offset,
      need,
      includeInactive,
      seen
    })
    // Only a fresh, single-author/single-tag/global listing can be
    // reconstructed from a chain feed. Restarting a later API page at the
    // newest chain post would serve page 1 twice, so those requests end
    // cleanly instead.
    const canFallback = offset === 0 &&
      authorList.length <= 1 &&
      tagList.length <= 1 &&
      !(decoded && decoded.a && decoded.p)
    const chainFallback = async () => {
      const fallback = await collectChain({
        author: authorList[0] || '',
        tag: authorList.length === 0 ? (tagList[0] || '') : '',
        start: null,
        need,
        includeInactive,
        seen
      })
      return {
        items: filterFallbackItems(fallback.items),
        nextCursor: fallback.nextCursor
      }
    }
    if (!page) {
      page = canFallback ? await chainFallback() : { items: [], nextCursor: null }
    } else if (canFallback && !page.nextCursor && page.items.length === 0) {
      // An empty filtered API page can mean the index has not seen a product
      // yet. Fail open to the chain feed on the first page so a freshly posted
      // product still appears; later pages keep the API's own exhaustion signal.
      page = await chainFallback()
    }
  }

  return {
    items: items.concat(page.items).slice(0, size),
    nextCursor: page.nextCursor
  }
}

/**
 * Read an account's recent posts and return product posts. Bridge caps a page
 * at 20 rows, so paginate a few pages rather than fetching one large page.
 */
export async function fetchAccountProducts (account, { max = 24, pages = 5 } = {}) {
  const name = normalizeAuthor(account)
  if (!name) return []
  const products = []
  const seen = new Set()
  let startAuthor = null
  let startPermlink = null

  for (let page = 0; page < pages; page += 1) {
    const rows = await fetchAccountPosts({
      sort: 'posts',
      account: name,
      observer: '',
      limit: CHAIN_PAGE_SIZE,
      start_author: startAuthor,
      start_permlink: startPermlink
    })
    if (!Array.isArray(rows) || rows.length === 0) break

    for (const row of rows) {
      const product = normalizeProduct(row)
      if (!product) continue
      const key = productKey(product)
      if (seen.has(key)) continue
      seen.add(key)
      products.push(product)
      if (products.length >= max) return products
    }

    const last = rows[rows.length - 1]
    startAuthor = last.author
    startPermlink = last.permlink
  }

  return products
}
