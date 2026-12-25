import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SWAPSPACE,
  SWAP_PROVIDERS,
  buildQuoteRequest,
  buildSwapSpaceTrackUrl,
  buildSwapSpaceWidgetUrl,
  getProvider,
  providerFeePct,
  providerSupportsPair,
  swapSpaceAsset
} from '../../src/config/swap'
import {
  SwapQuoteError,
  estimateOutput,
  fetchProviderQuote,
  formatSwapAmount,
  getSwapPrices,
  normaliseSwapPrices,
  quoteProvider,
  resetSwapPriceCache,
  swapStatusLabel
} from '../../src/services/swap'

function response (data, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: async () => data
  }
}

const CHANGENOW = getProvider('changenow')
const SIMPLESWAP = getProvider('simpleswap')
const SWAPZONE = getProvider('swapzone')
const CHANGELLY = getProvider('changelly')

beforeEach(() => {
  resetSwapPriceCache()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  resetSwapPriceCache()
})

describe('swap estimate math', () => {
  it('converts through USD and deducts the partner fee', () => {
    const output = estimateOutput({ amount: 10, fromUsd: 0.3, toUsd: 60000, feePct: 0.4 })
    expect(output).toBeCloseTo(10 * (0.3 / 60000) * 0.996, 12)
  })

  it('refuses to invent a quote when an input is missing', () => {
    expect(estimateOutput({ amount: 0, fromUsd: 0.3, toUsd: 60000 })).toBeNull()
    expect(estimateOutput({ amount: 10, fromUsd: null, toUsd: 60000 })).toBeNull()
    expect(estimateOutput({ amount: 10, fromUsd: 0.3, toUsd: null })).toBeNull()
    expect(estimateOutput({ amount: 10, fromUsd: 0.3, toUsd: 60000, feePct: 100 })).toBeNull()
  })

  it('reads an operator fee override and ignores nonsense values', () => {
    expect(providerFeePct(CHANGENOW)).toBe(0.4)
    vi.stubEnv('VITE_SWAP_CHANGENOW_FEE_PCT', '0.75')
    expect(providerFeePct(CHANGENOW)).toBe(0.75)
    vi.stubEnv('VITE_SWAP_CHANGENOW_FEE_PCT', 'not-a-number')
    expect(providerFeePct(CHANGENOW)).toBe(0.4)
  })

  it('does not invent a fee for an aggregator with no published rate', () => {
    expect(providerFeePct(SWAPZONE)).toBeNull()
    vi.stubEnv('VITE_SWAP_SWAPZONE_FEE_PCT', '1.2')
    expect(providerFeePct(SWAPZONE)).toBe(1.2)
  })
})

describe('swap partner registry', () => {
  it('quotes HIVE, and never claims HBD support it does not have', () => {
    for (const provider of SWAP_PROVIDERS) {
      expect(provider.from).toContain('hive')
      expect(provider.from).not.toContain('hbd')
      expect(providerSupportsPair(provider, 'hive', 'btc')).toBe(true)
      expect(providerSupportsPair(provider, 'hbd', 'btc')).toBe(false)
    }
  })

  it('builds the same request the app and the contract check use', () => {
    const changeNow = buildQuoteRequest(CHANGENOW, { from: 'hive', to: 'btc', amount: 10, key: 'secret' })
    expect(changeNow.url).toContain('fromCurrency=hive')
    expect(changeNow.url).toContain('toCurrency=btc')
    expect(changeNow.url).toContain('fromAmount=10')
    expect(changeNow.headers['x-changenow-api-key']).toBe('secret')

    const simpleSwap = buildQuoteRequest(SIMPLESWAP, { from: 'hive', to: 'btc', amount: 10, key: 'secret' })
    expect(simpleSwap.url).toContain('api_key=secret')
    expect(simpleSwap.url).toContain('currency_from=hive')
    expect(buildQuoteRequest(CHANGELLY, { from: 'hive', to: 'btc', amount: 10 })).toBeNull()
  })

  it('uses the recovered referral ids and lets the operator override them', () => {
    // ChangeNOW had no referral in the old drawer, so it stays off until set.
    expect(CHANGENOW.link({ from: 'hive', to: 'btc' })).toBe('https://changenow.io/currencies/hive/bitcoin')
    vi.stubEnv('VITE_SWAP_CHANGENOW_LINK_ID', 'banksia')
    expect(CHANGENOW.link({ from: 'hive', to: 'btc' })).toContain('link_id=banksia')

    // SimpleSwap and SwapZone ids were public in the removed navigation drawer.
    expect(SIMPLESWAP.link({ from: 'hive', to: 'btc' })).toBe(
      'https://simpleswap.io/crypto-to-crypto/hive-btc?ref=95c23a08220b'
    )
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_REF', 'banksia')
    expect(SIMPLESWAP.link({ from: 'hive', to: 'btc' })).toContain('ref=banksia')

    expect(SWAPZONE.link({ from: 'hive', to: 'btc' })).toBe(
      'https://swapzone.io/exchange/hive/btc?refId=HQhLzavlXg'
    )
    vi.stubEnv('VITE_SWAP_SWAPZONE_REF', 'banksia')
    expect(SWAPZONE.link({ from: 'hive', to: 'btc' })).toContain('refId=banksia')

    vi.stubEnv('VITE_SWAP_CHANGELLY_REF', 'banksia')
    const changelly = CHANGELLY.link({ from: 'hive', to: 'btc', amount: 10 })
    expect(changelly).toContain('ref_id=banksia')
    expect(changelly).toContain('amount=10')
  })
})

describe('swap live quotes', () => {
  it('reports the missing-key state instead of calling the API', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchProviderQuote(CHANGENOW, { from: 'hive', to: 'btc', amount: 10 }))
      .resolves.toMatchObject({ status: 'no-key' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('parses a ChangeNOW estimate', async () => {
    vi.stubEnv('VITE_SWAP_CHANGENOW_KEY', 'key')
    const fetchMock = vi.fn(async () => response({ toAmount: '0.00005', minAmount: '0.5', maxAmount: '1000' }))
    const quote = await fetchProviderQuote(CHANGENOW, { from: 'hive', to: 'btc', amount: 10, fetchImpl: fetchMock })
    expect(quote).toMatchObject({ status: 'live', provider: 'changenow', amountOut: 0.00005, minAmount: 0.5, maxAmount: 1000 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain('fromCurrency=hive')
  })

  it('parses a SimpleSwap estimate', async () => {
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_KEY', 'key')
    const fetchMock = vi.fn(async () => response({ estimated_amount: '0.000051' }))
    const quote = await fetchProviderQuote(SIMPLESWAP, { from: 'hive', to: 'btc', amount: 10, fetchImpl: fetchMock })
    expect(quote).toMatchObject({ status: 'live', provider: 'simpleswap', amountOut: 0.000051 })
  })

  it('maps partner HTTP failures to stable statuses', async () => {
    vi.stubEnv('VITE_SWAP_CHANGENOW_KEY', 'key')

    await expect(fetchProviderQuote(CHANGENOW, {
      from: 'hive', to: 'btc', amount: 10,
      fetchImpl: async () => response({ message: 'nope' }, { ok: false, status: 401 })
    })).rejects.toMatchObject({ name: 'SwapQuoteError', status: 'unauthorized' })

    await expect(fetchProviderQuote(CHANGENOW, {
      from: 'hive', to: 'btc', amount: 10,
      fetchImpl: async () => response({ message: 'offline pair' }, { ok: false, status: 422 })
    })).rejects.toMatchObject({ status: 'pair-unavailable' })

    await expect(fetchProviderQuote(CHANGENOW, {
      from: 'hive', to: 'btc', amount: 10,
      fetchImpl: async () => response({ message: 'slow down' }, { ok: false, status: 429 })
    })).rejects.toMatchObject({ status: 'rate-limit' })
  })

  it('treats a transport failure as unreachable', async () => {
    vi.stubEnv('VITE_SWAP_CHANGENOW_KEY', 'key')
    const error = await fetchProviderQuote(CHANGENOW, {
      from: 'hive', to: 'btc', amount: 10,
      fetchImpl: async () => { throw new TypeError('Failed to fetch') }
    }).catch(err => err)
    expect(error).toBeInstanceOf(SwapQuoteError)
    expect(error.status).toBe('unreachable')
  })

  it('keeps the estimate and degrades the row instead of throwing', async () => {
    vi.stubEnv('VITE_SWAP_CHANGENOW_KEY', 'key')
    const row = await quoteProvider({
      provider: CHANGENOW,
      from: 'hive',
      to: 'btc',
      amount: 10,
      prices: { hive: { usd: 0.3 }, btc: { usd: 60000 } },
      fetchImpl: async () => response({ message: 'offline' }, { ok: false, status: 422 })
    })
    expect(row.status).toBe('pair-unavailable')
    expect(row.estimate).toBeCloseTo(10 * (0.3 / 60000) * 0.996, 12)
  })

  it('returns a labelled estimate when no key is configured', async () => {
    const row = await quoteProvider({
      provider: CHANGENOW,
      from: 'hive',
      to: 'btc',
      amount: 10,
      prices: { hive: { usd: 0.3 }, btc: { usd: 60000 } }
    })
    expect(row.status).toBe('no-key')
    expect(row.estimate).toBeGreaterThan(0)
    expect(swapStatusLabel(row.status)).toBe('Estimate')
  })

  it('keeps an aggregator as a link-out with no invented output', async () => {
    const row = await quoteProvider({
      provider: SWAPZONE,
      from: 'hive',
      to: 'btc',
      amount: 10,
      prices: { hive: { usd: 0.3 }, btc: { usd: 60000 } }
    })
    expect(row.status).toBe('link-only')
    expect(row.estimate).toBeNull()
    expect(swapStatusLabel(row.status)).toBe('At partner')
  })
})

describe('swap prices', () => {
  it('normalises the CoinGecko payload and ignores missing assets', () => {
    const prices = normaliseSwapPrices({
      hive: { usd: 0.3 },
      hive_dollar: { usd: 1 },
      bitcoin: { usd: 60000 },
      ethereum: { usd: 3000 },
      tether: { usd: 1 }
    })
    expect(prices.hive.usd).toBe(0.3)
    expect(prices.hbd.usd).toBe(1)
    expect(prices.sol.usd).toBeNull()
  })

  it('reads one cached multi-asset price call', async () => {
    const fetchMock = vi.fn(async () => response({
      hive: { usd: 0.3 },
      hive_dollar: { usd: 1 },
      bitcoin: { usd: 60000 },
      ethereum: { usd: 3000 },
      tether: { usd: 1 },
      solana: { usd: 150 },
      litecoin: { usd: 80 },
      dogecoin: { usd: 0.1 },
      monero: { usd: 160 }
    }))
    const prices = await getSwapPrices({ fetchImpl: fetchMock })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(prices.source).toBe('coingecko')
    expect(prices.btc.usd).toBe(60000)
    expect(prices.xmr.usd).toBe(160)
  })
})

describe('swap formatting', () => {
  it('never prints a fake amount', () => {
    expect(formatSwapAmount(0)).toBe('—')
    expect(formatSwapAmount(null)).toBe('—')
    expect(formatSwapAmount(0.000000001)).toBe('< 0.00000001')
    expect(formatSwapAmount(0.00005)).toBe('0.00005')
  })

  it('labels every quote state', () => {
    expect(swapStatusLabel('live')).toBe('Live quote')
    expect(swapStatusLabel('link-only')).toBe('At partner')
    expect(swapStatusLabel('pair-unavailable')).toBe('Pair offline')
    expect(swapStatusLabel('no-key')).toBe('Estimate')
  })
})

describe('SwapSpace bridge widget', () => {
  it('uses the Banksia referral link and attributed widget URL', () => {
    expect(SWAPSPACE.referralUrl).toBe('https://swapspace.co?ref=banksia')
    const url = new URL(buildSwapSpaceWidgetUrl({ from: 'hive', to: 'btc' }))
    expect(url.searchParams.get('key')).toBe('zj2xJSB4iVel6ey')
    expect(url.searchParams.get('hideSupport')).toBe('1')
  })

  it('maps Hive and Tether TRC20 to SwapSpace coin and network slugs', () => {
    const url = new URL(buildSwapSpaceWidgetUrl({ from: 'hive', to: 'usdt' }))
    expect(url.origin + url.pathname).toBe(SWAPSPACE.widgetUrl)
    expect(url.searchParams.get('key')).toBe('zj2xJSB4iVel6ey')
    expect(url.searchParams.get('direction')).toBe('direct')
    expect(url.searchParams.get('from')).toBe('hive')
    expect(url.searchParams.get('fromNetwork')).toBe('HIVE')
    expect(url.searchParams.get('to')).toBe('usdt')
    expect(url.searchParams.get('toNetwork')).toBe('TRX')
    expect(url.searchParams.has('amount')).toBe(false)
  })

  it('supports swapping from another chain back to Hive', () => {
    const url = new URL(buildSwapSpaceWidgetUrl({ from: 'btc', to: 'hive' }))
    expect(url.searchParams.get('from')).toBe('btc')
    expect(url.searchParams.get('fromNetwork')).toBe('BTC')
    expect(url.searchParams.get('to')).toBe('hive')
    expect(url.searchParams.get('toNetwork')).toBe('HIVE')
  })

  it('falls back to HIVE to BTC for HBD, unknown and identical pairs', () => {
    for (const pair of [{ from: 'hbd', to: 'btc' }, { from: 'nope', to: 'eth' }, { from: 'eth', to: 'eth' }]) {
      const url = new URL(buildSwapSpaceWidgetUrl(pair))
      expect(url.searchParams.get('from')).toBe('hive')
      expect(url.searchParams.get('to')).toBe('btc')
    }
    expect(swapSpaceAsset('hive')).toEqual({ coin: 'hive', network: 'HIVE' })
    expect(swapSpaceAsset('hbd')).toBeNull()
  })

  it('builds an encoded order-tracking URL and rejects empty ids', () => {
    expect(buildSwapSpaceTrackUrl(' AB/12 ')).toBe('https://swapspace.co/exchange/AB%2F12')
    expect(buildSwapSpaceTrackUrl('   ')).toBe('')
    expect(buildSwapSpaceTrackUrl(null)).toBe('')
  })
})
