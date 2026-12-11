import { describe, expect, it } from 'vitest'
import {
  aggregateReviews,
  buildReviewOperation,
  hasReviewed,
  reviewFromPost,
  reviewMetadata,
  reviewPermlink,
  verifyReviewPayment
} from '../../src/services/shop/shopReviews'

const MEMO = '{"product":"alice/managed-hosting","quantity":1}'

function historyRow (overrides = {}) {
  return [1, {
    op: ['transfer', {
      from: 'buyer',
      to: 'alice',
      amount: '25.000 HBD',
      memo: MEMO
    }],
    timestamp: '2026-11-27T10:00:00',
    trx_id: 'abc123',
    block: 100,
    ...overrides
  }]
}

function reviewPost (metadata = {}) {
  return {
    author: 'buyer',
    permlink: 're-abc123',
    body: 'Delivered exactly as described.',
    created: '2026-11-28T10:00:00',
    json_metadata: JSON.stringify({
      banksia_review: {
        v: 1,
        protocol: 'banksia.shop.review',
        product: 'alice/managed-hosting',
        purchase_tx: 'abc123',
        rating: 5,
        created: '2026-11-28T10:00:00',
        ...metadata
      }
    })
  }
}

describe('shop reviews', () => {
  it('builds one queued comment per purchase transaction', () => {
    const operation = buildReviewOperation({
      author: 'Buyer',
      product: { author: 'alice', permlink: 'managed-hosting' },
      purchaseTx: 'abc123',
      rating: 4,
      body: 'Good service.'
    })
    expect(operation[0]).toBe('comment')
    expect(operation[1]).toMatchObject({
      parent_author: 'alice',
      parent_permlink: 'managed-hosting',
      author: 'buyer',
      permlink: 're-abc123',
      title: '',
      body: 'Good service.'
    })
    const metadata = JSON.parse(operation[1].json_metadata)
    expect(metadata.banksia_review).toMatchObject({
      v: 1,
      protocol: 'banksia.shop.review',
      product: 'alice/managed-hosting',
      purchase_tx: 'abc123',
      rating: 4
    })
  })

  it('rejects invalid ratings, products and transaction ids', () => {
    expect(reviewPermlink('abc123')).toBe('re-abc123')
    expect(reviewPermlink('not a tx')).toBe('')
    expect(reviewMetadata({ product: 'alice/hosting', purchaseTx: 'abc', rating: 0 })).toBeNull()
    expect(reviewMetadata({ product: 'alice/hosting', purchaseTx: 'abc', rating: 6 })).toBeNull()
    expect(buildReviewOperation({ author: 'bad name', product: 'alice/hosting', purchaseTx: 'abc', rating: 5 })).toBeNull()
  })

  it('parses only namespaced review replies', () => {
    expect(reviewFromPost(reviewPost())).toMatchObject({
      author: 'buyer',
      product: 'alice/managed-hosting',
      purchaseTx: 'abc123',
      rating: 5,
      body: 'Delivered exactly as described.'
    })
    expect(reviewFromPost({
      author: 'buyer',
      permlink: 'comment',
      body: 'hello',
      json_metadata: '{"tags":["hive-open-market"]}'
    })).toBeNull()
    expect(reviewFromPost(reviewPost({ rating: 9 }))).toBeNull()
    expect(reviewFromPost({ author: 'buyer', permlink: 'x', json_metadata: '{broken' })).toBeNull()
  })

  it('verifies a review against the buyer history', () => {
    const review = reviewFromPost(reviewPost())
    expect(verifyReviewPayment(review, [historyRow()], 'buyer')).toMatchObject({
      verified: true,
      order: { txid: 'abc123', kind: 'purchase' }
    })
    expect(verifyReviewPayment(review, [historyRow({ trx_id: 'other' })], 'buyer').verified).toBe(false)
    expect(verifyReviewPayment(review, [], 'buyer').verified).toBe(false)
  })

  it('supports virtual recurring-payment ids', () => {
    expect(reviewPermlink('8123456:4')).toBe('re-8123456-4')
    const review = reviewFromPost(reviewPost({ purchase_tx: '8123456:4' }))
    const rows = [[9, {
      op: ['fill_recurrent_transfer', {
        from: 'buyer',
        to: 'alice',
        amount: '25.000 HBD',
        memo: MEMO,
        remaining_executions: 11
      }],
      timestamp: '2026-11-27T10:00:00',
      trx_id: '0000000000000000000000000000000000000000',
      block: 8123456,
      op_in_trx: 4
    }]]
    expect(verifyReviewPayment(review, rows, 'buyer')).toMatchObject({
      verified: true,
      order: { virtualId: '8123456:4', recurring: true }
    })
  })

  it('aggregates ratings and detects duplicate reviews', () => {
    const reviews = [
      reviewFromPost(reviewPost()),
      { ...reviewFromPost(reviewPost()), author: 'carol', purchaseTx: 'def456', rating: 3 }
    ]
    expect(aggregateReviews(reviews)).toMatchObject({
      count: 2,
      average: 4,
      distribution: [
        { rating: 1, count: 0 },
        { rating: 2, count: 0 },
        { rating: 3, count: 1 },
        { rating: 4, count: 0 },
        { rating: 5, count: 1 }
      ]
    })
    expect(hasReviewed(reviews, { author: 'buyer', purchaseTx: 'abc123' })).toBe(true)
    expect(hasReviewed(reviews, { author: 'buyer', purchaseTx: 'def456' })).toBe(false)
  })
})
