// Cross-chain swap partner configuration.
//
// Pure data plus small helpers so the browser app and
// scripts/swap-contract-check.mjs can share one source of truth. Nothing here
// performs I/O.
//
// Banksia keeps a small, internally curated list of HIVE-out routes. Every
// curated asset must be verified with at least two independent partners and
// each partner declares its own supported pairs; there is no global "all
// assets" fallback. Long-tail assets are handled by the SwapSpace widget on
// /swap when SwapSpace supports them.
//
// Partner API keys are attribution and rate-limit keys, not signing secrets:
// they never authorise a transfer and cannot move funds. Set them at build time
// with the VITE_SWAP_* variables below. Without a key the page still links out
// and shows "Rate at partner" instead of a fabricated quote.

import { ignoreError } from '../utils/bestEffort.js'

export function swapEnv (name) {
  try {
    const value = import.meta.env?.[name]
    if (value !== undefined && value !== null && value !== '') return String(value)
  } catch {
    // import.meta.env is absent outside a Vite build (for example a Node script).
    ignoreError()
  }
  try {
    if (typeof process !== 'undefined' && process.env?.[name]) return String(process.env[name])
  } catch {
    // No process global in the browser.
    ignoreError()
  }
  return ''
}

// The only asset the curated direct routes send. HBD is intentionally not in
// the picker: no instant exchanger in this phase lists HBD, so the page shows a
// fixed note linking to the internal market instead.
export const SWAP_FROM_ASSETS = Object.freeze([
  {
    id: 'hive',
    symbol: 'HIVE',
    label: 'HIVE',
    network: 'Hive',
    coingecko: 'hive',
    swapspace: { coin: 'hive', network: 'HIVE' }
  }
])

// Curated receive assets. `network` is part of the asset identity: a chain
// token with multiple networks (for example USDT) gets a separate entry per
// network rather than hiding the network in a ticker. `coingecko` feeds the
// spot USD display only; it is never used to invent a partner output.
// XNO was accepted into the curated list on 2026-12-30 after SimpleSwap and
// SwapZone both exposed a public HIVE/XNO pair.
export const SWAP_TO_ASSETS = Object.freeze([
  {
    id: 'btc',
    symbol: 'BTC',
    label: 'Bitcoin',
    network: 'Bitcoin',
    coingecko: 'bitcoin',
    swapspace: { coin: 'btc', network: 'BTC' }
  },
  {
    id: 'eth',
    symbol: 'ETH',
    label: 'Ethereum',
    network: 'Ethereum',
    coingecko: 'ethereum',
    swapspace: { coin: 'eth', network: 'ETH' }
  },
  {
    id: 'usdt',
    symbol: 'USDT',
    label: 'Tether (TRC20)',
    network: 'Tron (TRC20)',
    coingecko: 'tether',
    swapspace: { coin: 'usdt', network: 'TRX' }
  },
  {
    id: 'sol',
    symbol: 'SOL',
    label: 'Solana',
    network: 'Solana',
    coingecko: 'solana',
    swapspace: { coin: 'sol', network: 'SOL' }
  },
  {
    id: 'ltc',
    symbol: 'LTC',
    label: 'Litecoin',
    network: 'Litecoin',
    coingecko: 'litecoin',
    swapspace: { coin: 'ltc', network: 'LTC' }
  },
  {
    id: 'doge',
    symbol: 'DOGE',
    label: 'Dogecoin',
    network: 'Dogecoin',
    coingecko: 'dogecoin',
    swapspace: { coin: 'doge', network: 'DOGE' }
  },
  {
    id: 'xmr',
    symbol: 'XMR',
    label: 'Monero',
    network: 'Monero',
    coingecko: 'monero',
    swapspace: { coin: 'xmr', network: 'XMR' }
  },
  {
    id: 'xno',
    symbol: 'XNO',
    label: 'Nano',
    network: 'Nano',
    coingecko: 'nano'
  }
])

// SwapSpace hosts the embedded swap widget and order tracking. The widget key
// is public (it appears in client HTML) and attributes completed swaps to the
// Banksia affiliate account. The widget is loaded on demand on /swap.
export const SWAPSPACE = Object.freeze({
  site: 'https://swapspace.co',
  referralUrl: 'https://swapspace.co?ref=banksia',
  widgetUrl: 'https://swapspace.co/widget',
  widgetKey: 'zj2xJSB4iVel6ey',
  contactsUrl: 'https://swapspace.co/contacts',
  faqUrl: 'https://swapspace.co/faq',
  termsUrl: 'https://swapspace.co/terms',
  privacyUrl: 'https://swapspace.co/privacy-policy',
  exchangeUrl: 'https://swapspace.co/exchange/'
})

const SWAPSPACE_ASSETS = Object.fromEntries(
  [...SWAP_FROM_ASSETS, ...SWAP_TO_ASSETS]
    .filter(asset => asset.swapspace)
    .map(asset => [asset.id, asset.swapspace])
)

// Per-provider defaults. Each partner declares the exact pairs it is verified
// to support. The commission figures are the published partner defaults on
// 2026-12-06 (SimpleSwap 0.4%, Changelly 50% of their revenue presented as a
// ~0.5% all-in estimate). Operators can override a rate with
// VITE_SWAP_<ID>_FEE_PCT once their partner account is confirmed.
//
// ChangeNOW was removed on 2026-12-30: its public v2 currency list no longer
// included HIVE, so it could not back a curated HIVE-out route.
export const SWAP_PROVIDERS = Object.freeze([
  {
    id: 'simpleswap',
    label: 'SimpleSwap',
    site: 'https://simpleswap.io',
    termsUrl: 'https://simpleswap.io/terms-of-use',
    blurb: 'No-signup instant swaps with a straightforward flow.',
    from: ['hive'],
    to: ['btc', 'eth', 'usdt', 'sol', 'ltc', 'doge', 'xmr', 'xno'],
    defaultFeePct: 0.4,
    feeEnv: 'VITE_SWAP_SIMPLESWAP_FEE_PCT',
    quote: {
      kind: 'simpleswap',
      url: 'https://api.simpleswap.io/get_estimated',
      keyParam: 'api_key',
      keyEnv: 'VITE_SWAP_SIMPLESWAP_KEY'
    },
    link: ({ from, to }) => {
      const url = new URL('https://simpleswap.io/crypto-to-crypto/' + from + '-' + to)
      // The affiliate ref was already public in the old navigation drawer
      // (removed in d9886edd). It is a referral id, not a credential.
      const ref = swapEnv('VITE_SWAP_SIMPLESWAP_REF') || '95c23a08220b'
      url.searchParams.set('ref', ref)
      return url.toString()
    }
  },
  {
    id: 'swapzone',
    label: 'SwapZone',
    site: 'https://swapzone.io',
    termsUrl: 'https://swapzone.io/terms',
    blurb: 'Compares rates across many exchanges, then sends you to the best offer.',
    from: ['hive'],
    to: ['btc', 'eth', 'usdt', 'sol', 'ltc', 'doge', 'xmr', 'xno'],
    // An aggregator's cut is inside each offer and varies, so no fee is
    // claimed: the card links out and says the rate is shown at SwapZone.
    defaultFeePct: null,
    feeNote: 'Rate shown at SwapZone',
    feeEnv: 'VITE_SWAP_SWAPZONE_FEE_PCT',
    quote: null,
    link: ({ from, to }) => {
      const url = new URL('https://swapzone.io/exchange/' + from + '/' + to)
      // Recovered from the old navigation drawer (removed in d9886edd).
      const ref = swapEnv('VITE_SWAP_SWAPZONE_REF') || 'HQhLzavlXg'
      if (ref) url.searchParams.set('refId', ref)
      return url.toString()
    }
  },
  {
    id: 'changelly',
    label: 'Changelly',
    site: 'https://changelly.com',
    termsUrl: 'https://changelly.com/terms-of-use',
    blurb: 'Wide asset and fiat coverage with a direct changelly.com checkout.',
    from: ['hive'],
    // XNO is not offered here until Changelly's HIVE/XNO pair is verified.
    to: ['btc', 'eth', 'usdt', 'sol', 'ltc', 'doge', 'xmr'],
    defaultFeePct: 0.5,
    feeEnv: 'VITE_SWAP_CHANGELLY_FEE_PCT',
    quote: null,
    link: ({ from, to, amount }) => {
      const url = new URL('https://changelly.com/exchange/' + from + '/' + to)
      if (Number(amount) > 0) url.searchParams.set('amount', String(amount))
      const ref = swapEnv('VITE_SWAP_CHANGELLY_REF')
      if (ref) url.searchParams.set('ref_id', ref)
      return url.toString()
    }
  }
])

export function swapSpaceAsset (id) {
  return SWAPSPACE_ASSETS[id] || null
}

export function buildSwapSpaceWidgetUrl ({ from = 'hive', to = 'btc' } = {}) {
  let fromAsset = swapSpaceAsset(from)
  let toAsset = swapSpaceAsset(to)
  if (!fromAsset || !toAsset || from === to) {
    fromAsset = swapSpaceAsset('hive')
    toAsset = swapSpaceAsset('btc')
  }
  const url = new URL(SWAPSPACE.widgetUrl)
  url.searchParams.set('key', SWAPSPACE.widgetKey)
  // SwapSpace loads FreshChat (which can open a wchat.freshchat.com popup)
  // unless hideSupport is present.
  url.searchParams.set('hideSupport', '1')
  url.searchParams.set('direction', 'direct')
  url.searchParams.set('from', fromAsset.coin)
  url.searchParams.set('fromNetwork', fromAsset.network)
  url.searchParams.set('to', toAsset.coin)
  url.searchParams.set('toNetwork', toAsset.network)
  return url.toString()
}

export function buildSwapSpaceTrackUrl (exchangeId) {
  const id = String(exchangeId || '').trim()
  return id ? SWAPSPACE.exchangeUrl + encodeURIComponent(id) : ''
}

export function providerFeePct (provider) {
  const raw = swapEnv(provider.feeEnv)
  const value = Number(raw)
  if (raw !== '' && Number.isFinite(value) && value >= 0 && value <= 10) return value
  const fallback = Number(provider.defaultFeePct)
  return provider.defaultFeePct !== null && Number.isFinite(fallback) && fallback >= 0 ? fallback : null
}

export function providerSupportsPair (provider, from, to) {
  return provider.from.includes(from) && provider.to.includes(to)
}

export function getProvider (id) {
  return SWAP_PROVIDERS.find(provider => provider.id === id) || null
}

/**
 * Build the quote URL and headers for a partner. Shared by the browser client
 * and scripts/swap-contract-check.mjs so the contract is tested against exactly
 * the request the app makes.
 */
export function buildQuoteRequest (provider, { from, to, amount, key = '' }) {
  const api = provider?.quote
  if (!api) return null
  const url = new URL(api.url)
  if (api.kind === 'simpleswap') {
    url.searchParams.set(api.keyParam || 'api_key', key)
    url.searchParams.set('currency_from', from)
    url.searchParams.set('currency_to', to)
    url.searchParams.set('amount', String(amount))
  } else {
    throw new Error('Unknown partner API shape: ' + provider.id)
  }
  const headers = { accept: 'application/json' }
  if (api.keyHeader && key) headers[api.keyHeader] = key
  return { url: url.toString(), headers }
}
