// Client for the entitlement control plane.
//
// The custom-domain service owns DNS, the on-chain declaration and TLS. The
// entitlement service owns the billing ledger. This client lets the domain
// plane compare its money state (shadow mode) or use it as the source of truth
// (authoritative mode) without sharing a store file.

export class EntitlementsClientError extends Error {
  constructor (status, code, message) {
    super(message)
    this.name = 'EntitlementsClientError'
    this.status = status
    this.code = code
  }
}

function baseUrlOf (value) {
  return String(value || '').trim().replace(/\/+$/, '') || 'http://127.0.0.1:8786'
}

export function createEntitlementsClient ({
  baseUrl = 'http://127.0.0.1:8786',
  token = '',
  timeoutMs = 3000,
  fetchImpl = globalThis.fetch
} = {}) {
  const base = baseUrlOf(baseUrl)

  async function request (path, { method = 'GET', body, admin = false } = {}) {
    if (typeof fetchImpl !== 'function') throw new Error('fetch is not available')
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
    try {
      const headers = { accept: 'application/json' }
      if (body !== undefined) headers['content-type'] = 'application/json'
      if (admin) {
        if (!token) {
          throw new EntitlementsClientError(403, 'token_required', 'An entitlement admin token is required.')
        }
        headers.authorization = 'Bearer ' + token
      }
      const response = await fetchImpl(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller ? controller.signal : undefined
      })
      const text = await response.text()
      let parsed = null
      try {
        parsed = text ? JSON.parse(text) : null
      } catch {
        parsed = null
      }
      if (!response.ok || !parsed || parsed.ok === false) {
        throw new EntitlementsClientError(
          response.status || 500,
          parsed && parsed.code ? parsed.code : 'request_failed',
          parsed && parsed.error ? parsed.error : 'The entitlement service request failed.'
        )
      }
      return parsed
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  return {
    baseUrl: base,
    health: () => request('/health'),
    plans: () => request('/api/entitlements/plans'),
    status: ({ kind, subject } = {}) => request(
      '/api/entitlements/status?kind=' + encodeURIComponent(kind || '') +
      '&subject=' + encodeURIComponent(subject || '')
    ),
    list: ({ account } = {}) => request('/api/entitlements/list?account=' + encodeURIComponent(account || '')),
    claim: ({ kind, subject, account, product } = {}) => request('/api/entitlements/claim', {
      method: 'POST',
      body: { kind, subject, account, product }
    }),
    grant: (payload = {}) => request('/api/entitlements/grant', { method: 'POST', body: payload, admin: true }),
    activate: ({ kind, subject } = {}) => request('/api/entitlements/activate', {
      method: 'POST',
      body: { kind, subject },
      admin: true
    }),
    block: ({ kind, subject, reason } = {}) => request('/api/entitlements/block', {
      method: 'POST',
      body: { kind, subject, reason },
      admin: true
    }),
    revoke: ({ kind, subject, reason } = {}) => request('/api/entitlements/revoke', {
      method: 'POST',
      body: { kind, subject, reason },
      admin: true
    }),
    tick: () => request('/api/entitlements/tick', { method: 'POST', body: {}, admin: true })
  }
}
