// Cross-chain swap quotes.
//
// Phase 2 of docs/integrations/cross-chain-swaps.md: a read-only quote layer
// over instant exchangers. Nothing here signs, queues or moves funds — the page
// links out to the partner, which handles custody, AML and settlement.
//
// Live quotes need a partner attribution key (VITE_SWAP_*_KEY). Without one the
// caller gets a link-out row and the partner's own rate page; Banksia never
// fabricates or ranks an estimate. Partner API keys cannot authorise a
// transfer, so exposing one in the bundle is the same class of key as a
// referral id.

import { buildQuoteRequest, providerFeePct, providerSupportsPair, swapEnv } from '../config/swap'
import { t } from '../i18n'

const QUOTE_TIMEOUT = 8000

export class SwapQuoteError extends Error {
  constructor (message, { status = 'provider-error', provider = '', httpStatus = 0 } = {}) {
    super(message)
    this.name = 'SwapQuoteError'
    this.status = status
    this.provider = provider
    this.httpStatus = httpStatus
  }
}

function positiveNumber (value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

async function requestJson (url, { fetchImpl = fetch, headers = {}, timeout = QUOTE_TIMEOUT, signal } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  const forwardAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', forwardAbort, { once: true })
  }
  try {
    const response = await fetchImpl(url, { headers, signal: controller.signal })
    const data = await response.json().catch(() => null)
    return { response, data }
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', forwardAbort)
  }
}

function partnerHttpError (provider, response, data) {
  const detail = data?.message || data?.error?.message || data?.description || data?.error || ''
  if (response.status === 401 || response.status === 403) {
    return new SwapQuoteError(t('swap.error.partnerKey'), {
      status: 'unauthorized', provider: provider.id, httpStatus: response.status
    })
  }
  if (response.status === 429) {
    return new SwapQuoteError(t('swap.error.rateLimit'), {
      status: 'rate-limit', provider: provider.id, httpStatus: response.status
    })
  }
  if (response.status === 400 || response.status === 404 || response.status === 422) {
    return new SwapQuoteError(detail || t('swap.error.pairUnavailable'), {
      status: 'pair-unavailable', provider: provider.id, httpStatus: response.status
    })
  }
  return new SwapQuoteError(detail || t('swap.error.http', { status: response.status }), {
    status: 'provider-error', provider: provider.id, httpStatus: response.status
  })
}

function parseQuote (provider, data) {
  const api = provider.quote
  let amountOut = null
  let minAmount = null
  let maxAmount = null
  if (api.kind === 'simpleswap') {
    amountOut = positiveNumber(data?.estimated_amount ?? data?.estimatedAmount ?? data?.amount)
    minAmount = positiveNumber(data?.min_amount ?? data?.minAmount)
    maxAmount = positiveNumber(data?.max_amount ?? data?.maxAmount)
  }
  if (!amountOut) {
    throw new SwapQuoteError(t('swap.error.usableQuote'), {
      status: 'provider-error', provider: provider.id
    })
  }
  return { amountOut, minAmount, maxAmount }
}

/**
 * Fetch one live quote from a partner API. Throws SwapQuoteError with a stable
 * `status` code; `quoteProvider` turns that into a row the page can render.
 */
export async function fetchProviderQuote (provider, { from, to, amount, fetchImpl = fetch, signal } = {}) {
  const api = provider?.quote
  if (!api) return { status: 'link-only', provider: provider?.id || '' }
  if (!providerSupportsPair(provider, from, to)) return { status: 'unsupported', provider: provider.id }

  const key = swapEnv(api.keyEnv)
  if (!key) return { status: 'no-key', provider: provider.id }

  const input = positiveNumber(amount)
  if (!input) return { status: 'invalid-amount', provider: provider.id }

  const request = buildQuoteRequest(provider, { from, to, amount: input, key })

  let response
  let data
  try {
    ({ response, data } = await requestJson(request.url, {
      fetchImpl, headers: request.headers, signal
    }))
  } catch (error) {
    const status = error?.name === 'AbortError'
      ? 'timeout'
      : (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unreachable')
    const message = status === 'timeout'
      ? t('swap.error.timeout')
      : status === 'offline'
        ? t('swap.error.offline')
        : t('swap.error.unreachable')
    throw new SwapQuoteError(message, { status, provider: provider.id })
  }

  if (!response.ok) throw partnerHttpError(provider, response, data)
  const parsed = parseQuote(provider, data)
  return {
    status: 'live',
    provider: provider.id,
    amountOut: parsed.amountOut,
    minAmount: parsed.minAmount,
    maxAmount: parsed.maxAmount,
    feePct: providerFeePct(provider),
    fetchedAt: Date.now()
  }
}

/**
 * One provider row: live quote when a key is configured, otherwise a
 * `no-key`/`link-only` link-out with no fabricated output. Never throws; the
 * page renders a degraded row instead of losing the whole grid.
 */
export async function quoteProvider ({ provider, from, to, amount, fetchImpl } = {}) {
  if (!provider) return { provider: null, status: 'provider-error', message: '' }
  if (!providerSupportsPair(provider, from, to)) {
    return { provider, status: 'unsupported' }
  }
  if (!provider.quote) {
    return { provider, status: 'link-only', feeNote: provider.feeNote || '' }
  }

  try {
    const live = await fetchProviderQuote(provider, { from, to, amount, fetchImpl })
    return { provider, ...live }
  } catch (error) {
    return {
      provider,
      status: error?.status || 'provider-error',
      message: error?.message || ''
    }
  }
}

/** Short badge copy for a quote row. */
export function swapStatusLabel (status) {
  switch (status) {
    case 'live': return t('lightningPayDialog.liveQuote')
    case 'link-only': return t('swap.status.atPartner')
    case 'unsupported': return t('healthPage.unavailable')
    case 'pair-unavailable': return t('swap.status.pairOffline')
    case 'rate-limit': return t('swap.status.rateLimited')
    case 'unauthorized': return t('swap.status.keyInvalid')
    case 'timeout': return t('swap.status.quoteTimedOut')
    case 'unreachable':
    case 'provider-error':
    case 'error': return t('satsQuoteCard.quoteUnavailable')
    case 'offline': return t('common.offline')
    case 'invalid-amount': return t('swap.status.enterAmount')
    case 'no-key':
    default: return t('swap.status.checkAtPartner')
  }
}

export function formatSwapAmount (value, { maxDecimals = 8 } = {}) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return '—'
  if (number < 0.00000001) return '< 0.00000001'
  return number.toLocaleString('en-US', { maximumFractionDigits: maxDecimals })
}
