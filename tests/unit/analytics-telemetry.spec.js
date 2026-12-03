import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ANALYTICS_CONSENT_KEY,
  analyticsAllowed,
  analyticsRouteContext,
  flushAnalytics,
  getAnalyticsConsent,
  setAnalyticsConsent,
  trackRoute
} from '../../src/services/usageAnalytics.js'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  setAnalyticsConsent('denied')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('analytics route attribution', () => {
  it('attributes apex posts, account pages and products', () => {
    expect(analyticsRouteContext({
      name: 'post',
      params: { author: 'Alice', permlink: 'hello' }
    })).toEqual({ owner: 'alice', post: 'alice/hello', content_type: 'post' })

    expect(analyticsRouteContext({
      name: 'account',
      params: { username: 'Alice' }
    })).toEqual({ owner: 'alice', content_type: 'profile' })

    expect(analyticsRouteContext({
      name: 'wallet',
      params: { username: 'alice' }
    })).toEqual({ owner: 'alice', content_type: 'profile' })

    expect(analyticsRouteContext({
      name: 'pay',
      query: { product: 'Alice/ebook' }
    })).toEqual({ owner: 'alice', product: 'alice/ebook', content_type: 'product' })
  })

  it('attributes blog pages to the blog owner', () => {
    expect(analyticsRouteContext({
      name: 'blog-post',
      params: { permlink: 'hello' }
    }, { blogAccount: 'Alice' })).toEqual({
      owner: 'alice',
      post: 'alice/hello',
      content_type: 'blog_post'
    })

    expect(analyticsRouteContext({
      name: 'blog-shop-product',
      params: { permlink: 'ebook' }
    }, { blogAccount: 'alice' })).toEqual({
      owner: 'alice',
      product: 'alice/ebook',
      content_type: 'product'
    })

    expect(analyticsRouteContext({
      name: 'blog-home'
    }, { blogAccount: 'alice' })).toEqual({ owner: 'alice', content_type: 'blog' })
  })

  it('does not attribute generic app pages or invalid references', () => {
    expect(analyticsRouteContext({ name: 'browse' })).toEqual({})
    expect(analyticsRouteContext({
      name: 'post',
      params: { author: 'not an account', permlink: 'hello' }
    })).toEqual({ owner: '', post: '', content_type: 'post' })
  })
})

describe('analytics consent and batching', () => {
  it('starts undecided and records a choice', () => {
    localStorage.clear()
    expect(getAnalyticsConsent()).toBe('')
    expect(analyticsAllowed()).toBe(false)
    setAnalyticsConsent('granted')
    expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBe('granted')
    expect(analyticsAllowed()).toBe(true)
    setAnalyticsConsent('denied')
    expect(analyticsAllowed()).toBe(false)
  })

  it('does not send events without consent', () => {
    const fetchMock = vi.fn(async () => ({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)
    trackRoute({ name: 'post', path: '/@alice/hello', params: { author: 'alice', permlink: 'hello' } })
    expect(flushAnalytics()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends the current route when consent is granted', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)
    trackRoute(
      { name: 'post', path: '/@alice/hello', params: { author: 'alice', permlink: 'hello' } },
      { blogAccount: '' }
    )
    setAnalyticsConsent('granted')
    expect(flushAnalytics()).toBe(true)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/analytics/collect')
    expect(options.method).toBe('POST')
    const body = JSON.parse(options.body)
    expect(body).toMatchObject({ v: 1, signed_in: false })
    expect(body.session).toBeTruthy()
    expect(body.events[0]).toMatchObject({
      type: 'route_view',
      route: 'post',
      path: '/@alice/hello',
      owner: 'alice',
      post: 'alice/hello',
      content_type: 'post'
    })
  })
})
