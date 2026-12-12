// Hive Open Market data layer: parsing, pagination, discovery and JSON-LD.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  formatProductAmount,
  listProducts,
  marketDiscoveryUrl,
  normalizeProduct,
  productJsonLd,
  productTotalLabel,
  purchaseMemo
} from '../../src/services/hive/hiveMarket'

vi.mock('../../src/services/chain/chainData', () => ({
  fetchAccountPosts: vi.fn(),
  fetchPostContent: vi.fn(),
  fetchRankedPosts: vi.fn()
}))

import { fetchAccountPosts, fetchPostContent, fetchRankedPosts } from '../../src/services/chain/chainData'

function productPost ({
  author = 'alice',
  permlink = 'managed-hosting',
  title = 'Managed Hive hosting',
  body = 'Hosting.',
  created = '2026-11-18T10:00:00',
  meta = {}
} = {}) {
  return {
    author,
    permlink,
    title,
    body,
    created,
    json_metadata: JSON.stringify({
      content_type: 'product',
      version: 0.1,
      currency: 'HIVE:HBD',
      price: 25,
      subscription: 0,
      status: 1,
      tags: ['hosting', 'linux'],
      image: ['https://images.hive.blog/hosting.png'],
      ...meta
    })
  }
}

function nonProduct (author = 'alice', permlink = 'a-post') {
  return {
    author,
    permlink,
    title: 'A post',
    body: 'Not a product.',
    json_metadata: JSON.stringify({ tags: ['blog'] })
  }
}

function padToPage (rows) {
  const page = rows.slice()
  while (page.length < 20) {
    page.push(nonProduct('filler', 'post-' + page.length))
  }
  return page
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  fetchAccountPosts.mockResolvedValue([])
  fetchRankedPosts.mockResolvedValue([])
  fetchPostContent.mockResolvedValue(null)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('normalizeProduct', () => {
  it('parses a one-time HBD product', () => {
    expect(normalizeProduct(productPost())).toMatchObject({
      author: 'alice',
      permlink: 'managed-hosting',
      title: 'Managed Hive hosting',
      currency: 'HIVE:HBD',
      ticker: 'HBD',
      price: 25,
      priceLabel: '25.000 HBD',
      subscription: false,
      status: 1,
      statusLabel: 'Available',
      tags: ['hosting', 'linux']
    })
  })

  it('normalises product metadata tags with trim and lowercase', () => {
    const product = normalizeProduct(productPost({
      meta: { tags: [' Hosting ', 'LINUX', '#Hosting', '', '  '] }
    }))
    expect(product.tags).toEqual(['hosting', 'linux'])
  })

  it('parses subscriptions and keeps recurrence hours', () => {
    const product = normalizeProduct(productPost({
      meta: { subscription: 1, subscription_recurrence: 730 }
    }))
    expect(product.subscription).toBe(true)
    expect(product.recurrenceHours).toBe(730)
    // A recurring product with an out-of-range recurrence is not a valid HOM
    // product. Downgrading it to a one-time transfer would take money for an
    // offer the indexer itself would reject.
    expect(normalizeProduct(productPost({
      meta: { subscription: 1, subscription_recurrence: 0 }
    }))).toBeNull()
    expect(normalizeProduct(productPost({
      meta: { subscription: 1, subscription_recurrence: 12 }
    }))).toBeNull()
    expect(normalizeProduct(productPost({
      meta: { subscription: 1, subscription_recurrence: 8761 }
    }))).toBeNull()
    // The indexer casts JSON booleans, so accept `true` as well as 1.
    expect(normalizeProduct(productPost({
      meta: { subscription: true, subscription_recurrence: 24 }
    })).subscription).toBe(true)
    // A one-time product ignores a stale recurrence value.
    expect(normalizeProduct(productPost({
      meta: { subscription: 0, subscription_recurrence: 730 }
    })).recurrenceHours).toBe(0)
  })

  it('exposes generic entitlement products but not host-scoped domains', () => {
    expect(normalizeProduct(productPost({
      meta: {
        price: 5,
        banksia_entitlement: { v: 1, kind: 'analytics', one_time: true, period_hours: 730 }
      }
    })).entitlement).toEqual({ kind: 'analytics', oneTime: true })

    expect(normalizeProduct(productPost({
      meta: {
        price: 3,
        banksia_custom_domain: { v: 1, plan: 'domain', recurrence: 730, executions: 24 }
      }
    })).entitlement).toBeNull()
  })

  it('rejects a status the protocol does not define', () => {
    expect(normalizeProduct(productPost({ meta: { status: 9 } }))).toBeNull()
  })

  it('keeps inactive and out-of-stock states', () => {
    expect(normalizeProduct(productPost({ meta: { status: 2 } })))
      .toMatchObject({ status: 2, statusLabel: 'Inactive' })
    expect(normalizeProduct(productPost({ meta: { status: 3 } })))
      .toMatchObject({ status: 3, statusLabel: 'Out of stock' })
  })

  it('rejects non-products, bad currencies and zero prices', () => {
    expect(normalizeProduct(nonProduct())).toBeNull()
    expect(normalizeProduct(productPost({ meta: { content_type: 'post' } }))).toBeNull()
    expect(normalizeProduct(productPost({ meta: { currency: 'BTC:BTC' } }))).toBeNull()
    expect(normalizeProduct(productPost({ meta: { price: 0 } }))).toBeNull()
    expect(normalizeProduct(productPost({ meta: { price: -1 } }))).toBeNull()
    expect(normalizeProduct(productPost({ meta: { price: 0.0004 } }))).toBeNull()
    expect(normalizeProduct(productPost({ meta: { price: 1.2345 } }))).toBeNull()
    expect(normalizeProduct(productPost({ meta: { price: 1e308 } }))).toBeNull()
    expect(normalizeProduct(productPost({ meta: { price: 1e12 + 1 } }))).toBeNull()
    expect(normalizeProduct(null)).toBeNull()
  })

  it('always formats money with three decimals', () => {
    expect(formatProductAmount(0.001, 'HBD')).toBe('0.001 HBD')
    expect(formatProductAmount(25, 'HBD')).toBe('25.000 HBD')
    expect(formatProductAmount(0.0004, 'HBD')).toBe('')
    expect(formatProductAmount(NaN, 'HBD')).toBe('')
    const product = normalizeProduct(productPost({ meta: { price: 0.001 } }))
    expect(product.priceLabel).toBe('0.001 HBD')
    expect(productTotalLabel(product, 2)).toBe('0.002 HBD')
    expect(purchaseMemo('Alice', 'managed-hosting', 2))
      .toBe('{"product":"alice/managed-hosting","quantity":2}')
  })
})

describe('listProducts', () => {
  it('dedupes rows and pages with an opaque cursor', async () => {
    const alpha = productPost({ author: 'Alice', permlink: 'alpha' })
    const alphaAgain = productPost({ author: 'alice', permlink: 'ALPHA' })
    const beta = productPost({ author: 'bob', permlink: 'beta' })
    const gamma = productPost({ author: 'carol', permlink: 'gamma' })

    fetchAccountPosts.mockImplementation(async params => {
      if (params.start_permlink === 'beta') return [gamma]
      return padToPage([alpha, alphaAgain, beta])
    })

    const first = await listProducts({ author: 'alice', limit: 2 })
    expect(first.items.map(product => product.permlink)).toEqual(['alpha', 'beta'])
    expect(first.nextCursor).toEqual(expect.any(String))
    expect(first.nextCursor).not.toBe('')

    const second = await listProducts({ author: 'alice', limit: 2, cursor: first.nextCursor })
    expect(second.items.map(product => product.permlink)).toEqual(['gamma'])
    expect(second.nextCursor).toBeNull()

    expect(fetchAccountPosts).toHaveBeenLastCalledWith(expect.objectContaining({
      sort: 'posts',
      account: 'alice',
      start_author: 'bob',
      start_permlink: 'beta'
    }))
  })

  it('filters inactive products unless includeInactive is set', async () => {
    fetchAccountPosts.mockResolvedValue([
      productPost({ permlink: 'active' }),
      productPost({ permlink: 'paused', meta: { status: 2 } }),
      productPost({ permlink: 'sold-out', meta: { status: 3 } })
    ])

    const active = await listProducts({ author: 'alice', limit: 10 })
    expect(active.items.map(product => product.permlink)).toEqual(['active'])

    const all = await listProducts({ author: 'alice', limit: 10, includeInactive: true })
    expect(all.items.map(product => product.permlink)).toEqual(['active', 'paused', 'sold-out'])
  })

  it('prepends curated featured posts without duplicates', async () => {
    fetchAccountPosts.mockResolvedValue([
      productPost({ author: 'alice', permlink: 'alpha' }),
      productPost({ author: 'alice', permlink: 'beta' })
    ])
    fetchPostContent.mockImplementation(async (author, permlink) => {
      if (permlink === 'featured') return productPost({ author: 'zed', permlink: 'featured' })
      if (permlink === 'alpha') return productPost({ author: 'alice', permlink: 'alpha' })
      return null
    })

    const result = await listProducts({
      author: 'alice',
      limit: 5,
      featured: ['zed/featured', 'alice/alpha', 'missing/post', 'not-a-ref']
    })

    expect(result.items.map(product => product.author + '/' + product.permlink)).toEqual([
      'zed/featured',
      'alice/alpha',
      'alice/beta'
    ])
    expect(fetchPostContent).toHaveBeenCalledWith('zed', 'featured')
    expect(fetchPostContent).toHaveBeenCalledWith('missing', 'post')
    expect(fetchPostContent).not.toHaveBeenCalledWith('not-a-ref', undefined)
  })

  it('does not re-resolve featured posts on later pages', async () => {
    fetchPostContent.mockResolvedValue(productPost({ author: 'zed', permlink: 'featured' }))
    fetchAccountPosts.mockImplementation(async params => (
      params.start_permlink === 'alpha'
        ? [productPost({ permlink: 'beta' })]
        : padToPage([productPost({ permlink: 'alpha' })])
    ))

    const first = await listProducts({
      author: 'alice',
      limit: 2,
      featured: ['zed/featured']
    })
    expect(first.items.map(product => product.permlink)).toEqual(['featured', 'alpha'])
    expect(first.nextCursor).toEqual(expect.any(String))
    fetchPostContent.mockClear()

    const second = await listProducts({
      author: 'alice',
      limit: 2,
      cursor: first.nextCursor,
      featured: ['zed/featured']
    })
    expect(second.items.map(product => product.permlink)).toEqual(['beta'])
    expect(fetchPostContent).not.toHaveBeenCalled()
  })

  it('falls back to the ranked chain feed for a single tag when the API is down', async () => {
    fetchRankedPosts.mockResolvedValue([productPost({ author: 'dave', permlink: 'tagged' })])

    const result = await listProducts({ tag: 'hive-open-market', limit: 5 })

    expect(result.items.map(product => product.permlink)).toEqual(['tagged'])
    expect(fetchRankedPosts).toHaveBeenCalledWith(expect.objectContaining({
      sort: 'created',
      tag: 'hive-open-market'
    }))
    expect(String(fetch.mock.calls[0][0])).toContain('tags=cs.%5B%22hive-open-market%22%5D')
  })

  it('falls back to chain and filters locally when search API is unavailable', async () => {
    fetchAccountPosts.mockResolvedValue([
      productPost({ author: 'alice', permlink: 'hosting', title: 'Managed Hive hosting' }),
      productPost({ author: 'alice', permlink: 'consulting', title: 'Consulting call' })
    ])

    const result = await listProducts({ author: 'alice', search: 'consulting' })

    expect(result.items.map(product => product.permlink)).toEqual(['consulting'])
    expect(fetchAccountPosts).toHaveBeenCalled()
  })

  it('filters an account fallback by tag when the API is unavailable', async () => {
    fetchAccountPosts.mockResolvedValue([
      productPost({ author: 'alice', permlink: 'hosting', meta: { tags: ['hosting'] } }),
      productPost({ author: 'alice', permlink: 'consulting', meta: { tags: ['consulting'] } })
    ])

    const result = await listProducts({ author: 'alice', tags: ['hosting'] })

    expect(result.items.map(product => product.permlink)).toEqual(['hosting'])
    expect(fetchAccountPosts).toHaveBeenCalled()
  })

  it('builds single-author, single-tag and search PostgREST filters', async () => {
    const single = marketDiscoveryUrl({
      authors: ['Alice'],
      tags: ['Hosting'],
      offset: 0,
      count: 20
    })
    expect(single).toContain('https://market-api.hivehub.dev/products?')
    expect(single).toContain('select=author,permlink')
    expect(single).toContain('order=created.desc')
    expect(single).toContain('author=eq.alice')
    expect(single).toContain('tags=cs.%5B%22hosting%22%5D')

    fetch.mockResolvedValue({ ok: true, json: async () => [] })
    await listProducts({ search: 'hive, (hosting)*' })
    const decoded = decodeURIComponent(String(fetch.mock.calls[0][0]))
    expect(decoded).toContain('post_title.ilike.*hive hosting*')
    expect(decoded).toContain('post_body.ilike.*hive hosting*')
    expect(decoded).not.toContain('hosting)')
  })

  it('uses OR containment for multiple tags and an IN filter for multiple authors', async () => {
    fetch.mockResolvedValue({ ok: true, json: async () => [] })

    await listProducts({
      authors: ['Alice', 'bob'],
      tags: ['Hosting', 'Linux']
    })

    const url = String(fetch.mock.calls[0][0])
    const decoded = decodeURIComponent(url)
    expect(decoded).toContain('author=in.(alice,bob)')
    expect(decoded).toContain('or=(tags.cs.["hosting"],tags.cs.["linux"])')
  })

  it('uses the market API for single-author discovery and still reads money from chain', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{
        author: 'carol',
        permlink: 'discovered',
        price: 999999,
        currency: 'HIVE:HBD'
      }]
    })
    fetchPostContent.mockResolvedValue(productPost({
      author: 'carol',
      permlink: 'discovered',
      meta: { price: 0.001 }
    }))

    const result = await listProducts({ author: 'alice', limit: 1 })

    expect(String(fetch.mock.calls[0][0])).toContain('author=eq.alice')
    expect(fetchAccountPosts).not.toHaveBeenCalled()
    expect(result.items[0]).toMatchObject({
      author: 'carol',
      permlink: 'discovered',
      price: 0.001,
      priceLabel: '0.001 HBD'
    })
  })

  it('does not restart a page-one chain feed when a later API page fails', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { author: 'carol', permlink: 'one' },
        { author: 'carol', permlink: 'two' }
      ]
    })
    fetchPostContent.mockImplementation(async (author, permlink) => (
      permlink === 'one' ? productPost({ author: 'carol', permlink: 'one' }) : null
    ))

    const first = await listProducts({ limit: 1 })
    expect(first.items.map(product => product.permlink)).toEqual(['one'])
    expect(first.nextCursor).toEqual(expect.any(String))

    fetch.mockRejectedValueOnce(new Error('offline'))
    fetchRankedPosts.mockClear()
    fetchAccountPosts.mockClear()

    const second = await listProducts({ limit: 1, cursor: first.nextCursor })
    expect(second).toEqual({ items: [], nextCursor: null })
    expect(fetchRankedPosts).not.toHaveBeenCalled()
    expect(fetchAccountPosts).not.toHaveBeenCalled()
  })

  it('does not restart a filtered feed when a later API page fails', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { author: 'alice', permlink: 'one' },
        { author: 'alice', permlink: 'two' }
      ]
    })
    fetchPostContent.mockImplementation(async (author, permlink) => (
      permlink === 'one' ? productPost({ author: 'alice', permlink: 'one' }) : null
    ))

    const first = await listProducts({ author: 'alice', limit: 1 })
    expect(first.nextCursor).toEqual(expect.any(String))

    fetch.mockRejectedValueOnce(new Error('offline'))
    fetchAccountPosts.mockClear()

    const second = await listProducts({ author: 'alice', limit: 1, cursor: first.nextCursor })
    expect(second).toEqual({ items: [], nextCursor: null })
    expect(fetchAccountPosts).not.toHaveBeenCalled()
  })

  it('falls back to the global chain feed when the market API is down', async () => {
    fetchRankedPosts.mockResolvedValue([productPost({ author: 'erin', permlink: 'global' })])

    const result = await listProducts({})

    expect(result.items.map(product => product.permlink)).toEqual(['global'])
    expect(fetchRankedPosts).toHaveBeenCalledWith(expect.objectContaining({ sort: 'created' }))
  })

  it('uses API candidates for discovery but takes money from chain', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{
        author: 'carol',
        permlink: 'discovered',
        price: 999999,
        currency: 'HIVE:HBD'
      }]
    })
    fetchPostContent.mockResolvedValue(productPost({
      author: 'carol',
      permlink: 'discovered',
      meta: { price: 0.001 }
    }))

    const result = await listProducts({ limit: 1 })

    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({
      author: 'carol',
      permlink: 'discovered',
      price: 0.001,
      priceLabel: '0.001 HBD'
    })
    expect(fetchPostContent).toHaveBeenCalledWith('carol', 'discovered')
    expect(String(fetch.mock.calls[0][0])).toContain('https://market-api.hivehub.dev/products')
  })

  it('skips broken posts rather than throwing', async () => {
    fetchAccountPosts.mockResolvedValue([
      null,
      { author: 'alice' },
      nonProduct(),
      productPost({ permlink: 'ok' })
    ])

    const result = await listProducts({ author: 'alice' })
    expect(result.items.map(product => product.permlink)).toEqual(['ok'])
  })

  it('surfaces a chain read failure instead of pretending the shop is empty', async () => {
    fetchAccountPosts.mockRejectedValue(new Error('node unavailable'))

    await expect(listProducts({ author: 'alice' })).rejects.toThrow('node unavailable')
  })
})

describe('productJsonLd', () => {
  it('emits Product/Offer JSON-LD with HBD ticker and stock state', () => {
    const product = normalizeProduct(productPost({ meta: { price: 0.001, status: 3 } }))
    const jsonLd = productJsonLd(product, 'https://alice.banksia.io/shop/managed-hosting')

    expect(jsonLd).toMatchObject({
      '@type': 'Product',
      name: 'Managed Hive hosting',
      sku: 'alice/managed-hosting',
      url: 'https://alice.banksia.io/shop/managed-hosting',
      offers: {
        '@type': 'Offer',
        price: '0.001',
        priceCurrency: 'HBD',
        availability: 'https://schema.org/OutOfStock',
        seller: { '@type': 'Person', name: '@alice', url: 'https://banksia.io/@alice' }
      }
    })
  })

  it('maps every status to schema.org availability', () => {
    const url = 'https://alice.banksia.io/shop/x'
    expect(productJsonLd(normalizeProduct(productPost()), url).offers.availability)
      .toBe('https://schema.org/InStock')
    expect(productJsonLd(normalizeProduct(productPost({ meta: { status: 2 } })), url)
      .offers.availability).toBe('https://schema.org/Discontinued')
    expect(productJsonLd(normalizeProduct(productPost({ meta: { currency: 'HIVE:HIVE' } })), url)
      .offers.priceCurrency).toBe('HIVE')
    expect(productJsonLd(null, url)).toBeNull()
  })
})
