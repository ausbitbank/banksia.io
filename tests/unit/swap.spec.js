import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  SWAPSPACE,
  SWAP_FROM_ASSETS,
  SWAP_PROVIDERS,
  SWAP_TO_ASSETS,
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
  fetchProviderQuote,
  formatSwapAmount,
  quoteProvider,
  swapStatusLabel
} from '../../src/services/swap'

function response (data, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: async () => data
  }
}

const SIMPLESWAP = getProvider('simpleswap')
const SWAPZONE = getProvider('swapzone')
const CHANGELLY = getProvider('changelly')

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('swap asset and partner registry', () => {
  it('offers only HIVE outbound and keeps HBD on the internal market', () => {
    expect(SWAP_FROM_ASSETS.map(asset => asset.id)).toEqual(['hive'])
    expect(SWAP_FROM_ASSETS[0]).toMatchObject({ symbol: 'HIVE', network: 'Hive' })
    for (const provider of SWAP_PROVIDERS) {
      expect(provider.from).toEqual(['hive'])
      expect(providerSupportsPair(provider, 'hive', 'btc')).toBe(true)
      expect(providerSupportsPair(provider, 'hbd', 'btc')).toBe(false)
    }
  })

  it('curates XNO with network metadata and at least two partners', () => {
    const xno = SWAP_TO_ASSETS.find(asset => asset.id === 'xno')
    expect(xno).toMatchObject({ symbol: 'XNO', label: 'Nano', network: 'Nano' })
    const partners = SWAP_PROVIDERS.filter(provider => providerSupportsPair(provider, 'hive', 'xno'))
    expect(partners.map(provider => provider.id).sort()).toEqual(['simpleswap', 'swapzone'])
    expect(providerSupportsPair(CHANGELLY, 'hive', 'xno')).toBe(false)
  })

  it('gives every curated asset a network and at least two verified partners', () => {
    expect(new Set(SWAP_TO_ASSETS.map(asset => asset.id)).size).toBe(SWAP_TO_ASSETS.length)
    for (const asset of SWAP_TO_ASSETS) {
      expect(asset.symbol).toBeTruthy()
      expect(asset.network).toBeTruthy()
      const partners = SWAP_PROVIDERS.filter(provider => providerSupportsPair(provider, 'hive', asset.id))
      expect(partners.length, asset.symbol + ' partner count').toBeGreaterThanOrEqual(2)
    }
    const usdt = SWAP_TO_ASSETS.find(asset => asset.id === 'usdt')
    expect(usdt).toMatchObject({ symbol: 'USDT', label: 'Tether (TRC20)', network: 'Tron (TRC20)' })
  })

  it('removes ChangeNOW and only declares curated receive assets', () => {
    expect(getProvider('changenow')).toBeNull()
    const curated = new Set(SWAP_TO_ASSETS.map(asset => asset.id))
    for (const provider of SWAP_PROVIDERS) {
      for (const id of provider.to) expect(curated.has(id), provider.id + ' lists ' + id).toBe(true)
    }
  })
})

describe('swap partner fees and links', () => {
  it('reads operator fee overrides and never invents an aggregator fee', () => {
    expect(providerFeePct(SIMPLESWAP)).toBe(0.4)
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_FEE_PCT', '0.75')
    expect(providerFeePct(SIMPLESWAP)).toBe(0.75)
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_FEE_PCT', 'not-a-number')
    expect(providerFeePct(SIMPLESWAP)).toBe(0.4)

    expect(providerFeePct(SWAPZONE)).toBeNull()
    vi.stubEnv('VITE_SWAP_SWAPZONE_FEE_PCT', '1.2')
    expect(providerFeePct(SWAPZONE)).toBe(1.2)
  })

  it('builds the same SimpleSwap request the app and contract check use', () => {
    const simpleSwap = buildQuoteRequest(SIMPLESWAP, { from: 'hive', to: 'btc', amount: 10, key: 'secret' })
    expect(simpleSwap.url).toContain('api_key=secret')
    expect(simpleSwap.url).toContain('currency_from=hive')
    expect(simpleSwap.url).toContain('currency_to=btc')
    expect(simpleSwap.url).toContain('amount=10')
    expect(simpleSwap.headers.accept).toBe('application/json')
    expect(buildQuoteRequest(CHANGELLY, { from: 'hive', to: 'btc', amount: 10 })).toBeNull()
    expect(buildQuoteRequest(SWAPZONE, { from: 'hive', to: 'btc', amount: 10 })).toBeNull()
  })

  it('uses the recovered referral ids and lets the operator override them', () => {
    expect(SIMPLESWAP.link({ from: 'hive', to: 'btc' })).toBe(
      'https://simpleswap.io/crypto-to-crypto/hive-btc?ref=95c23a08220b'
    )
    expect(SIMPLESWAP.link({ from: 'hive', to: 'xno' })).toBe(
      'https://simpleswap.io/crypto-to-crypto/hive-xno?ref=95c23a08220b'
    )
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_REF', 'banksia')
    expect(SIMPLESWAP.link({ from: 'hive', to: 'btc' })).toContain('ref=banksia')

    expect(SWAPZONE.link({ from: 'hive', to: 'xno' })).toBe(
      'https://swapzone.io/exchange/hive/xno?refId=HQhLzavlXg'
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
    await expect(fetchProviderQuote(SIMPLESWAP, { from: 'hive', to: 'btc', amount: 10 }))
      .resolves.toMatchObject({ status: 'no-key' })
    expect(fetchMock).not.toHaveBeenCalled()

    const row = await quoteProvider({ provider: SIMPLESWAP, from: 'hive', to: 'btc', amount: 10 })
    expect(row.status).toBe('no-key')
    expect(row.amountOut).toBeUndefined()
    expect(row.estimate).toBeUndefined()
    expect(swapStatusLabel(row.status)).toBe('Check at partner')
  })

  it('parses a SimpleSwap live quote with its fee and limits', async () => {
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_KEY', 'key')
    const fetchMock = vi.fn(async () => response({ estimated_amount: '0.000051', min_amount: '0.5', max_amount: '1000' }))
    const quote = await fetchProviderQuote(SIMPLESWAP, { from: 'hive', to: 'btc', amount: 10, fetchImpl: fetchMock })
    expect(quote).toMatchObject({
      status: 'live',
      provider: 'simpleswap',
      amountOut: 0.000051,
      minAmount: 0.5,
      maxAmount: 1000,
      feePct: 0.4
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain('currency_from=hive')
  })

  it('maps partner HTTP failures to stable statuses', async () => {
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_KEY', 'key')

    await expect(fetchProviderQuote(SIMPLESWAP, {
      from: 'hive', to: 'btc', amount: 10,
      fetchImpl: async () => response({ message: 'nope' }, { ok: false, status: 401 })
    })).rejects.toMatchObject({ name: 'SwapQuoteError', status: 'unauthorized' })

    await expect(fetchProviderQuote(SIMPLESWAP, {
      from: 'hive', to: 'btc', amount: 10,
      fetchImpl: async () => response({ message: 'offline pair' }, { ok: false, status: 422 })
    })).rejects.toMatchObject({ status: 'pair-unavailable' })

    await expect(fetchProviderQuote(SIMPLESWAP, {
      from: 'hive', to: 'btc', amount: 10,
      fetchImpl: async () => response({ message: 'slow down' }, { ok: false, status: 429 })
    })).rejects.toMatchObject({ status: 'rate-limit' })
  })

  it('treats a transport failure as unreachable', async () => {
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_KEY', 'key')
    const error = await fetchProviderQuote(SIMPLESWAP, {
      from: 'hive', to: 'btc', amount: 10,
      fetchImpl: async () => { throw new TypeError('Failed to fetch') }
    }).catch(err => err)
    expect(error).toBeInstanceOf(SwapQuoteError)
    expect(error.status).toBe('unreachable')
  })

  it('degrades a failed live quote without inventing an estimate', async () => {
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_KEY', 'key')
    const row = await quoteProvider({
      provider: SIMPLESWAP,
      from: 'hive',
      to: 'btc',
      amount: 10,
      fetchImpl: async () => response({ message: 'offline' }, { ok: false, status: 422 })
    })
    expect(row.status).toBe('pair-unavailable')
    expect(row.amountOut).toBeUndefined()
    expect(row.estimate).toBeUndefined()
  })

  it('rejects a pair a provider does not list before calling the API', async () => {
    const fetchMock = vi.fn()
    const row = await quoteProvider({
      provider: CHANGELLY,
      from: 'hive',
      to: 'xno',
      amount: 10,
      fetchImpl: fetchMock
    })
    expect(row.status).toBe('unsupported')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('asks for a valid amount before calling the API', async () => {
    vi.stubEnv('VITE_SWAP_SIMPLESWAP_KEY', 'key')
    const fetchMock = vi.fn()
    const row = await quoteProvider({
      provider: SIMPLESWAP,
      from: 'hive',
      to: 'btc',
      amount: 0,
      fetchImpl: fetchMock
    })
    expect(row.status).toBe('invalid-amount')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps an aggregator as a link-out with no invented output', async () => {
    const row = await quoteProvider({
      provider: SWAPZONE,
      from: 'hive',
      to: 'xno',
      amount: 10
    })
    expect(row.status).toBe('link-only')
    expect(row.feeNote).toBe('Rate shown at SwapZone')
    expect(row.amountOut).toBeUndefined()
    expect(swapStatusLabel(row.status)).toBe('At partner')
  })
})

describe('swap formatting and labels', () => {
  it('never prints a fake amount', () => {
    expect(formatSwapAmount(0)).toBe('—')
    expect(formatSwapAmount(null)).toBe('—')
    expect(formatSwapAmount(0.000000001)).toBe('< 0.00000001')
    expect(formatSwapAmount(0.00005)).toBe('0.00005')
  })

  it('labels every quote state without calling anything an estimate', () => {
    expect(swapStatusLabel('live')).toBe('Live quote')
    expect(swapStatusLabel('link-only')).toBe('At partner')
    expect(swapStatusLabel('pair-unavailable')).toBe('Pair offline')
    expect(swapStatusLabel('no-key')).toBe('Check at partner')
    expect(swapStatusLabel('invalid-amount')).toBe('Enter amount')
  })
})

describe('SwapSpace bridge widget', () => {
  it('uses the Banksia referral link and attributed widget URL', () => {
    expect(SWAPSPACE.referralUrl).toBe('https://swapspace.co?ref=banksia')
    const url = new URL(buildSwapSpaceWidgetUrl({ from: 'hive', to: 'btc' }))
    expect(url.searchParams.get('key')).toBe('zj2xJSB4iVel6ey')
    expect(url.searchParams.get('hideSupport')).toBe('1')
  })

  it('maps curated assets without a SwapSpace pair back to HIVE and BTC', () => {
    const url = new URL(buildSwapSpaceWidgetUrl({ from: 'hive', to: 'xno' }))
    expect(url.searchParams.get('from')).toBe('hive')
    expect(url.searchParams.get('to')).toBe('btc')
    expect(swapSpaceAsset('xno')).toBeNull()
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
