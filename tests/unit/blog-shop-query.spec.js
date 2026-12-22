import { describe, expect, it } from 'vitest'
import {
  buildShopQuery,
  normalizeShopTag,
  parseShopQuery,
  shopQueriesEqual
} from '../../src/services/blog/blogShopQuery'

describe('blog shop query filters', () => {
  it('parses valid query values and ignores unknown sort states', () => {
    expect(parseShopQuery({
      q: 'wood bowl',
      tag: '#Wood',
      sort: 'price-desc',
      soldout: '1'
    })).toEqual({
      search: 'wood bowl',
      tag: 'wood',
      sort: 'price-desc',
      soldOut: true
    })
    expect(parseShopQuery({ q: ['mug'], sort: 'bogus', soldout: 'false' })).toEqual({
      search: 'mug',
      tag: '',
      sort: null,
      soldOut: false
    })
    expect(normalizeShopTag(' #Ceramics ')).toBe('ceramics')
  })

  it('builds compact shareable queries without dropping unrelated params', () => {
    const base = { ref: 'nav', q: 'old', tag: 'old', sort: 'price-asc', soldout: '1' }
    expect(buildShopQuery(base, {
      search: '  wooden bowl ',
      tag: '#Wood',
      sort: 'newest',
      soldOut: false
    })).toEqual({
      ref: 'nav',
      q: 'wooden bowl',
      tag: 'wood'
    })
    expect(buildShopQuery({ ref: 'nav' }, {
      search: '',
      tag: '',
      sort: 'price-asc',
      soldOut: true
    }, { defaultSort: 'newest', defaultSoldOut: false })).toEqual({
      ref: 'nav',
      sort: 'price-asc',
      soldout: '1'
    })
  })

  it('round-trips filter state through the URL query', () => {
    const query = buildShopQuery({}, {
      search: 'bowl',
      tag: 'wood',
      sort: 'price-asc',
      soldOut: true
    })
    expect(parseShopQuery(query)).toEqual({
      search: 'bowl',
      tag: 'wood',
      sort: 'price-asc',
      soldOut: true
    })
    expect(shopQueriesEqual(query, { ...query })).toBe(true)
    expect(shopQueriesEqual({ q: ['a'] }, { q: 'a' })).toBe(true)
    expect(shopQueriesEqual({ q: 'a' }, { q: 'b' })).toBe(false)
  })
})
