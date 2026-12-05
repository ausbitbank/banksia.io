// Purchase-bound shop reviews.
//
// A review is a normal Hive reply to the product post. The reply metadata adds
// a namespaced `banksia_review` block that names the purchase transaction, so a
// client can verify the author actually paid before showing a verified badge.
// The protocol is intentionally opt-in and separate from HOM core: other HOM
// clients can ignore the replies or show them as ordinary comments.

import { isValidHiveAccountName } from './blogHost'
import { collectOrders, productKey } from './shopOrders'

export const SHOP_REVIEW_PROTOCOL = 'banksia.shop.review'
export const SHOP_REVIEW_VERSION = 1
export const SHOP_REVIEW_MIN_RATING = 1
export const SHOP_REVIEW_MAX_RATING = 5
export const SHOP_REVIEW_MAX_BODY = 2000
export const SHOP_REVIEW_MAX_REVIEWS = 100

const TXID_RE = /^[a-zA-Z0-9:]+$/

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export function reviewPermlink (purchaseTx) {
  const text = String(purchaseTx || '').trim().toLowerCase()
  if (!TXID_RE.test(text)) return ''
  return ('re-' + text.replace(/[^a-z0-9._-]/g, '-')).slice(0, 256)
}

export function reviewMetadata ({ product, purchaseTx, rating, created = new Date().toISOString() } = {}) {
  const key = productKey(product)
  const tx = String(purchaseTx || '').trim()
  const score = Math.trunc(Number(rating))
  if (!key || !TXID_RE.test(tx)) return null
  if (!Number.isInteger(score) || score < SHOP_REVIEW_MIN_RATING || score > SHOP_REVIEW_MAX_RATING) return null
  return {
    v: SHOP_REVIEW_VERSION,
    protocol: SHOP_REVIEW_PROTOCOL,
    product: key,
    purchase_tx: tx,
    rating: score,
    created: String(created || '')
  }
}

/**
 * Build a queued posting-key comment operation for a review.
 *
 * The caller must already have verified that the review author owns the
 * purchase transaction. This helper only shapes the operation.
 */
export function buildReviewOperation ({
  author,
  product,
  purchaseTx,
  rating,
  body = '',
  created = new Date().toISOString()
} = {}) {
  const account = normalizeAccount(author)
  const parent = productKey(product)
  const [parentAuthor, parentPermlink] = parent.split('/')
  const permlink = reviewPermlink(purchaseTx)
  const metadata = reviewMetadata({ product, purchaseTx, rating, created })
  if (!isValidHiveAccountName(account) || !parentAuthor || !parentPermlink || !permlink || !metadata) {
    return null
  }
  const text = String(body || '').slice(0, SHOP_REVIEW_MAX_BODY)
  return ['comment', {
    parent_author: parentAuthor,
    parent_permlink: parentPermlink,
    author: account,
    permlink,
    title: '',
    body: text,
    json_metadata: JSON.stringify({
      tags: ['hive-open-market', 'review', parentPermlink.slice(0, 24)],
      banksia_review: metadata
    })
  }]
}

/** Parse a product reply into a review, or null when it is an ordinary reply. */
export function reviewFromPost (post) {
  if (!post || !post.author || !post.permlink) return null
  let metadata
  try {
    metadata = typeof post.json_metadata === 'string'
      ? JSON.parse(post.json_metadata)
      : post.json_metadata
  } catch {
    return null
  }
  const review = metadata && metadata.banksia_review
  if (!review || review.v !== SHOP_REVIEW_VERSION || review.protocol !== SHOP_REVIEW_PROTOCOL) return null
  const key = productKey(review.product)
  const score = Math.trunc(Number(review.rating))
  const tx = String(review.purchase_tx || '')
  if (!key || !TXID_RE.test(tx)) return null
  if (!Number.isInteger(score) || score < SHOP_REVIEW_MIN_RATING || score > SHOP_REVIEW_MAX_RATING) return null
  return {
    author: normalizeAccount(post.author),
    permlink: String(post.permlink),
    product: key,
    purchaseTx: tx,
    rating: score,
    body: String(post.body || '').slice(0, SHOP_REVIEW_MAX_BODY),
    created: String(review.created || post.created || ''),
    post
  }
}

/**
 * Verify that `rows` contains a payment for the review.
 * Returns `{ verified, order }`; verification is false when no matching
 * purchase transaction exists.
 */
export function verifyReviewPayment (review, rows, account = '') {
  if (!review || !Array.isArray(rows)) return { verified: false, order: null }
  const who = normalizeAccount(account || review.author)
  const orders = collectOrders(rows, who).purchases
  const order = orders.find(entry =>
    productKey(entry) === productKey(review.product) &&
    ((entry.txid && entry.txid === review.purchaseTx) ||
      (entry.virtualId && entry.virtualId === review.purchaseTx))
  ) || null
  return { verified: Boolean(order), order }
}

export function aggregateReviews (reviews) {
  const list = (Array.isArray(reviews) ? reviews : [])
    .filter(review => review && Number.isFinite(Number(review.rating)))
    .slice(0, SHOP_REVIEW_MAX_REVIEWS)
  const count = list.length
  const total = list.reduce((sum, review) => sum + Number(review.rating), 0)
  return {
    count,
    average: count ? Math.round((total / count) * 10) / 10 : 0,
    distribution: [1, 2, 3, 4, 5].map(rating => ({
      rating,
      count: list.filter(review => Number(review.rating) === rating).length
    })),
    reviews: list
  }
}

/** One review per purchase transaction, and one review per author/product. */
export function hasReviewed (reviews, { author, purchaseTx } = {}) {
  const who = normalizeAccount(author)
  const tx = String(purchaseTx || '')
  if (!who || !tx) return false
  return (Array.isArray(reviews) ? reviews : []).some(review =>
    normalizeAccount(review.author) === who && review.purchaseTx === tx
  )
}
