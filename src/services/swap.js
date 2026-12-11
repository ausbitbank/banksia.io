// Cross-chain swap quotes.
//
// Phase 2 of docs/integrations/cross-chain-swaps.md: a read-only quote layer
// over instant exchangers. Nothing here signs, queues or moves funds — the page
// links out to the partner, which handles custody, AML and settlement.
//
// Live quotes need a partner attribution key (VITE_SWAP_*_KEY). Without one the
// caller still gets a clearly-labelled estimate derived from CoinGecko prices
// and the partner's published fee, plus the deep link. Partner API keys cannot
// authorise a transfer, so exposing one in the bundle is the same class of key
// as a referral id.

import { buildQuoteRequest, providerFeePct, providerSupportsPair, swapEnv } from '../config/swap'
import { getHivePrices } from './prices'
import { ignoreError } from 'src/utils/bestEffort'

const PRICE_TTL = 60 * 1000
const PRICE_TIMEOUT = 6000
const QUOTE_TIMEOUT = 8000
const COINGECKO_URL = 'https://api.coingecko.com/api/v3/simple/price'
const COINGECKO_IDS = ['hive', 'hive_dollar', 'bitcoin', 'ethereum', 'tether', 'solana', 'litecoin', 'dogecoin', 'monero']

let priceCache = null
let priceInflight = null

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

function usdOf (row) {
  return positiveNumber(row?.usd)
}

/** Test helper: drop the memoised swap price cache. */
export function resetSwapPriceCache () {
  priceCache = null
  priceInflight = null
}

/**
 * Normalise CoinGecko's simple-price payload into `{ hive: { usd }, … }` keyed
 * by the asset ids used on the swap page. Missing or non-positive prices stay
 * `null` so the caller can say "rate at partner" instead of inventing a number.
 */
export function normaliseSwapPrices (data) {
  const pick = id => ({ usd: usdOf(data?.[id]) })
  return {
    hive: pick('hive'),
    hbd: pick('hive_dollar'),
    btc: pick('bitcoin'),
    eth: pick('ethereum'),
    usdt: pick('tether'),
    sol: pick('solana'),
    ltc: pick('litecoin'),
    doge: pick('dogecoin'),
    xmr: pick('monero'),
    source: 'coingecko'
  }
}

function emptyPrices (source) {
  return {
    hive: { usd: null },
    hbd: { usd: null },
    btc: { usd: null },
    eth: { usd: null },
    usdt: { usd: null },
    sol: { usd: null },
    ltc: { usd: null },
    doge: { usd: null },
    xmr: { usd: null },
    source
  }
}

async function fallbackPrices () {
  const value = emptyPrices('fallback')
  try {
    const prices = await getHivePrices()
    value.hive.usd = usdOf(prices?.hive)
    value.hbd.usd = usdOf(prices?.hive_dollar)
  } catch {
    // Keep the nulls; the page shows the partner rate instead.
    ignoreError()
  }
  return value
}

/**
 * USD spot prices for HIVE, HBD and the supported destination assets. Cached
 * for a minute and de-duplicated across callers; on any failure it falls back
 * to the existing Hive price service rather than throwing.
 */
export async function getSwapPrices ({ maxAge = PRICE_TTL, fetchImpl = fetch } = {}) {
  if (priceCache && Date.now() - priceCache.at < maxAge) return priceCache.value
  if (priceInflight) return priceInflight

  priceInflight = (async () => {
    let value
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), PRICE_TIMEOUT)
      try {
        const response = await fetchImpl(
          COINGECKO_URL + '?ids=' + COINGECKO_IDS.join(',') + '&vs_currencies=usd',
          { signal: controller.signal }
        )
        if (!response.ok) throw new Error('CoinGecko HTTP ' + response.status)
        value = normaliseSwapPrices(await response.json())
        if (!value.hive.usd) throw new Error('CoinGecko returned no HIVE price')
      } finally {
        clearTimeout(timer)
      }
    } catch {
      value = await fallbackPrices()
    }
    priceCache = { at: Date.now(), value }
    return value
  })().finally(() => { priceInflight = null })

  return priceInflight
}

/**
 * Local estimate: amount × (sell USD / buy USD) × (1 − partner fee).
 * Returns null when an input is missing or invalid so the UI never shows a
 * fabricated output.
 */
export function estimateOutput ({ amount, fromUsd, toUsd, feePct = 0 }) {
  const input = Number(amount)
  const sell = Number(fromUsd)
  const buy = Number(toUsd)
  const fee = Number(feePct)
  if (!Number.isFinite(input) || input <= 0) return null
  if (!Number.isFinite(sell) || sell <= 0) return null
  if (!Number.isFinite(buy) || buy <= 0) return null
  if (!Number.isFinite(fee) || fee < 0 || fee >= 100) return null
  const output = input * (sell / buy) * (1 - fee / 100)
  return Number.isFinite(output) && output > 0 ? output : null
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
    return new SwapQuoteError('The partner API key is missing or invalid.', {
      status: 'unauthorized', provider: provider.id, httpStatus: response.status
    })
  }
  if (response.status === 429) {
    return new SwapQuoteError('The partner is rate limiting quotes. Try again shortly.', {
      status: 'rate-limit', provider: provider.id, httpStatus: response.status
    })
  }
  if (response.status === 400 || response.status === 404 || response.status === 422) {
    return new SwapQuoteError(detail || 'This pair is not available at the partner right now.', {
      status: 'pair-unavailable', provider: provider.id, httpStatus: response.status
    })
  }
  return new SwapQuoteError(detail || 'The partner API returned HTTP ' + response.status + '.', {
    status: 'provider-error', provider: provider.id, httpStatus: response.status
  })
}

function parseQuote (provider, data) {
  const api = provider.quote
  let amountOut = null
  let minAmount = null
  let maxAmount = null
  if (api.kind === 'changenow') {
    amountOut = positiveNumber(data?.toAmount ?? data?.quote?.toAmount)
    minAmount = positiveNumber(data?.minAmount ?? data?.quote?.minAmount)
    maxAmount = positiveNumber(data?.maxAmount ?? data?.quote?.maxAmount)
  } else if (api.kind === 'simpleswap') {
    amountOut = positiveNumber(data?.estimated_amount ?? data?.estimatedAmount ?? data?.amount)
    minAmount = positiveNumber(data?.min_amount ?? data?.minAmount)
    maxAmount = positiveNumber(data?.max_amount ?? data?.maxAmount)
  }
  if (!amountOut) {
    throw new SwapQuoteError('The partner did not return a usable quote.', {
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
      ? 'The partner API timed out.'
      : status === 'offline'
        ? 'You are offline.'
        : 'The partner API could not be reached.'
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
 * One provider row: live quote when a key is configured, otherwise the local
 * estimate and a `no-key`/`link-only` status. Never throws; the page renders a
 * degraded row instead of losing the whole grid.
 */
export async function quoteProvider ({ provider, from, to, amount, prices, fetchImpl } = {}) {
  const feePct = providerFeePct(provider)
  const supported = providerSupportsPair(provider, from, to)
  const estimate = supported && feePct !== null
    ? estimateOutput({
      amount,
      fromUsd: prices?.[from]?.usd,
      toUsd: prices?.[to]?.usd,
      feePct
    })
    : null

  if (!supported) return { provider, status: 'unsupported', estimate, feePct }
  if (!provider.quote) return { provider, status: 'link-only', estimate, feePct }

  try {
    const live = await fetchProviderQuote(provider, { from, to, amount, fetchImpl })
    return { provider, ...live, estimate, feePct }
  } catch (error) {
    return {
      provider,
      status: error?.status || 'provider-error',
      message: error?.message || '',
      estimate,
      feePct
    }
  }
}

/** Short badge copy for a quote row. */
export function swapStatusLabel (status) {
  switch (status) {
    case 'live': return 'Live quote'
    case 'link-only': return 'At partner'
    case 'unsupported': return 'Unavailable'
    case 'pair-unavailable': return 'Pair offline'
    case 'rate-limit': return 'Rate limited'
    case 'unauthorized': return 'Preview only'
    case 'timeout':
    case 'unreachable':
    case 'offline': return 'Estimate'
    default: return 'Estimate'
  }
}

export function formatSwapAmount (value, { maxDecimals = 8 } = {}) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return '—'
  if (number < 0.00000001) return '< 0.00000001'
  return number.toLocaleString('en-US', { maximumFractionDigits: maxDecimals })
}
