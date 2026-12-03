// Client for the Banksia analytics service.

import { ANALYTICS_API } from '../config/analytics.js'

export class AnalyticsApiError extends Error {
  constructor (status, code, message) {
    super(message)
    this.name = 'AnalyticsApiError'
    this.status = status
    this.code = code
  }
}

async function request (path, { fetchImpl = globalThis.fetch, timeoutMs = 12_000 } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available')
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetchImpl(ANALYTICS_API + path, {
      headers: { accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok || !body || body.ok === false) {
      throw new AnalyticsApiError(
        response.status || 500,
        body && body.code ? body.code : 'request_failed',
        body && body.error ? body.error : 'The analytics service could not complete that request.'
      )
    }
    return body
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function fetchAnalyticsConfig (options) {
  return request('/config', options)
}

export async function fetchAnalyticsStatus ({ account } = {}, options) {
  return request('/status?account=' + encodeURIComponent(account || ''), options)
}

export async function fetchAnalyticsSummary ({ account, days } = {}, options) {
  const query = '?account=' + encodeURIComponent(account || '') +
    '&days=' + encodeURIComponent(String(days || 30))
  const body = await request('/summary' + query, options)
  return body.summary
}

export function isAnalyticsPlanRequired (error) {
  return Boolean(error && (error.code === 'plan_required' || error.status === 402))
}
