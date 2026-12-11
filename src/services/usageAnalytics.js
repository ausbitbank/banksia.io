// First-party, consent-gated usage analytics.
//
// Nothing is queued until the visitor chooses "Allow analytics". Events are
// batched, sent to our own /api/analytics/collect endpoint, and never include an
// account name, a cookie or a third-party identifier.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'
import { isValidHiveAccountName } from './blog/blogHost.js'

export const ANALYTICS_CONSENT_KEY = 'banksia.analyticsConsent.v1'
const SESSION_KEY = 'banksia.analyticsSession.v1'
const COLLECT_PATH = '/api/analytics/collect'
const FLUSH_MS = 4000
const MAX_QUEUE = 40
const REF_RE = /^([a-z0-9.-]{3,16})\/([a-z0-9][a-z0-9._-]{0,255})$/

let queue = []
let timer = null
let lastRoute = null
let installed = false
let session = ''

function localStore () {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function sessionStore () {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

export function getAnalyticsConsent () {
  const store = localStore()
  if (!store) return ''
  try {
    const value = store.getItem(ANALYTICS_CONSENT_KEY)
    return value === 'granted' || value === 'denied' ? value : ''
  } catch {
    return ''
  }
}

export function analyticsConsentDecided () {
  return getAnalyticsConsent() !== ''
}

export function analyticsAllowed () {
  return getAnalyticsConsent() === 'granted'
}

export function setAnalyticsConsent (value) {
  const decision = value === 'denied' ? 'denied' : 'granted'
  const store = localStore()
  if (store) {
    bestEffort(() => store.setItem(ANALYTICS_CONSENT_KEY, decision))
  }
  if (decision === 'denied') {
    queue = []
    clearTimer()
    return
  }
  if (lastRoute) enqueue(lastRoute)
}

function newSessionId () {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID()
    }
  } catch { ignoreError() }
  return 's_' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export function analyticsSessionId () {
  if (session) return session
  const store = sessionStore()
  if (store) {
    try {
      const existing = store.getItem(SESSION_KEY)
      if (existing) {
        session = existing
        return session
      }
    } catch { ignoreError() }
  }
  session = newSessionId()
  if (store) {
    bestEffort(() => store.setItem(SESSION_KEY, session))
  }
  return session
}

function accountName (value) {
  const name = String(value || '').trim().replace(/^@/, '').toLowerCase()
  return isValidHiveAccountName(name) ? name : ''
}

function contentRef (value) {
  const text = String(value || '').trim().toLowerCase()
  const match = text.match(REF_RE)
  if (!match || !isValidHiveAccountName(match[1])) return ''
  return match[1] + '/' + match[2]
}

function signedIn () {
  const store = sessionStore()
  if (!store) return false
  try {
    return Boolean(store.getItem('loggedInUser'))
  } catch {
    return false
  }
}

/**
 * Derive the content owner and content ids from a Vue Router route.
 *
 * This is deliberately a pure function: the router uses it for every navigation
 * and tests can assert the attribution without a browser.
 */
export function analyticsRouteContext (to, { blogAccount = '' } = {}) {
  if (!to) return {}
  const name = String(to.name || '')
  const params = to.params || {}
  const owner = accountName(blogAccount)

  if (name.startsWith('blog-')) {
    if (name === 'blog-post' || name === 'blog-post-fallback') {
      return { owner, post: contentRef(owner + '/' + params.permlink), content_type: 'blog_post' }
    }
    if (name === 'blog-post-author') {
      return {
        owner,
        post: contentRef(params.author + '/' + params.permlink),
        content_type: 'blog_post'
      }
    }
    if (name === 'blog-shop-product' || name === 'blog-shop-product-author') {
      return {
        owner,
        product: contentRef((params.author || owner) + '/' + params.permlink),
        content_type: 'product'
      }
    }
    if (name === 'blog-shop') return { owner, content_type: 'shop' }
    return { owner, content_type: 'blog' }
  }

  if (name === 'post' || name === 'post-tagged') {
    return {
      owner: accountName(params.author),
      post: contentRef(params.author + '/' + params.permlink),
      content_type: 'post'
    }
  }

  if (name === 'short-form-post' || name === 'short-form') {
    if (name === 'short-form-post') {
      return {
        owner: accountName(params.author),
        post: contentRef(params.author + '/' + params.permlink),
        content_type: 'post'
      }
    }
    return {}
  }

  if (name === 'pay') {
    const product = contentRef(to.query && to.query.product)
    if (product) {
      return { owner: product.split('/')[0], product, content_type: 'product' }
    }
    return {}
  }

  if (name === 'account' || name === 'account-alias' ||
      name === 'wallet' || name === 'wallet-token' ||
      name === 'followers' || name === 'following' ||
      name.startsWith('account-')) {
    return {
      owner: accountName(params.username || params.account),
      content_type: 'profile'
    }
  }

  return {}
}

function enqueue (event) {
  if (!analyticsAllowed() || !event) return
  queue.push(event)
  if (queue.length >= MAX_QUEUE) flushAnalytics()
  else schedule()
}

function schedule () {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    flushAnalytics()
  }, FLUSH_MS)
}

function clearTimer () {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
}

/** Record one route view. The last route is kept even before consent so the
 *  first consented page can be sent when the visitor accepts. */
export function trackRoute (to, { blogAccount = '' } = {}) {
  const context = analyticsRouteContext(to, { blogAccount })
  lastRoute = {
    type: 'route_view',
    route: String((to && to.name) || ''),
    path: String((to && to.path) || '/'),
    ref: typeof document !== 'undefined' ? document.referrer || '' : '',
    ...context
  }
  if (!analyticsAllowed()) return
  enqueue(lastRoute)
}

/** Generic event hook for later phases (product, read, action, Web Vitals). */
export function track (type, props = {}) {
  if (!analyticsAllowed()) return
  enqueue({
    type,
    path: typeof window !== 'undefined' ? window.location.pathname : '/',
    route: '',
    ref: typeof document !== 'undefined' ? document.referrer || '' : '',
    ...props
  })
}

export function flushAnalytics ({ beacon = false } = {}) {
  if (!analyticsAllowed() || !queue.length) return false
  const batch = queue.slice(0, MAX_QUEUE)
  queue = queue.slice(batch.length)
  clearTimer()
  const payload = JSON.stringify({
    v: 1,
    session: analyticsSessionId(),
    signed_in: signedIn(),
    events: batch
  })
  try {
    if (beacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' })
      navigator.sendBeacon(COLLECT_PATH, blob)
    } else if (typeof fetch === 'function') {
      fetch(COLLECT_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
        keepalive: true
      }).catch(() => {})
    }
  } catch { ignoreError() }
  if (queue.length) schedule()
  return true
}

export function installAnalyticsFlush () {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('pagehide', () => flushAnalytics({ beacon: true }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAnalytics({ beacon: true })
  })
}
