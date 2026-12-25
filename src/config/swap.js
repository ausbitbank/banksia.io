// Cross-chain swap partner configuration.
//
// Pure data plus small helpers so the browser app and
// scripts/swap-contract-check.mjs can share one source of truth. Nothing here
// performs I/O.
//
// Partner API keys are attribution and rate-limit keys, not signing secrets:
// they never authorise a transfer and cannot move funds. Set them at build time
// with the VITE_SWAP_* variables below. Without a key the page still links out
// and shows a labelled estimate instead of a live partner quote.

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

// Assets the site can send. HBD stays in the picker so the page can explain
// the internal-market leg, but none of the instant exchangers in this phase
// list HBD (verified 2026-12-06), so it is marked unsupported below.
export const SWAP_FROM_ASSETS = Object.freeze([
  { id: 'hive', symbol: 'HIVE', label: 'HIVE', coingecko: 'hive', swapspace: { coin: 'hive', network: 'HIVE' } },
  { id: 'hbd', symbol: 'HBD', label: 'HBD', coingecko: 'hive_dollar' }
])

// Assets the site can receive. `changenow` is the URL slug ChangeNOW uses for
// its pair pages; SimpleSwap and Changelly use the ticker.
export const SWAP_TO_ASSETS = Object.freeze([
  { id: 'btc', symbol: 'BTC', label: 'Bitcoin', coingecko: 'bitcoin', changenow: 'bitcoin', swapspace: { coin: 'btc', network: 'BTC' } },
  { id: 'eth', symbol: 'ETH', label: 'Ethereum', coingecko: 'ethereum', changenow: 'ethereum', swapspace: { coin: 'eth', network: 'ETH' } },
  { id: 'usdt', symbol: 'USDT', label: 'Tether (TRC20)', coingecko: 'tether', changenow: 'tether-trc20', swapspace: { coin: 'usdt', network: 'TRX' } },
  { id: 'sol', symbol: 'SOL', label: 'Solana', coingecko: 'solana', changenow: 'solana', swapspace: { coin: 'sol', network: 'SOL' } },
  { id: 'ltc', symbol: 'LTC', label: 'Litecoin', coingecko: 'litecoin', changenow: 'litecoin', swapspace: { coin: 'ltc', network: 'LTC' } },
  { id: 'doge', symbol: 'DOGE', label: 'Dogecoin', coingecko: 'dogecoin', changenow: 'dogecoin', swapspace: { coin: 'doge', network: 'DOGE' } },
  { id: 'xmr', symbol: 'XMR', label: 'Monero', coingecko: 'monero', changenow: 'monero', swapspace: { coin: 'xmr', network: 'XMR' } }
])

const ALL_TO = SWAP_TO_ASSETS.map(asset => asset.id)

// SwapSpace hosts the embedded bridge widget and order tracking. The widget
// key is public (it appears in client HTML) and attributes completed swaps to
// the Banksia affiliate account.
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

// Per-provider defaults. The commission figures are the published partner
// defaults on 2026-12-06 (ChangeNOW 0.4%, SimpleSwap 0.4%, Changelly 50% of
// their revenue which is presented as a ~0.5% all-in estimate). Operators can
// override a rate with VITE_SWAP_<ID>_FEE_PCT once their partner account is
// confirmed.
export const SWAP_PROVIDERS = Object.freeze([
  {
    id: 'changenow',
    label: 'ChangeNOW',
    site: 'https://changenow.io',
    termsUrl: 'https://changenow.io/terms-of-use',
    blurb: 'Instant exchange with crypto and card funding; broad asset coverage.',
    from: ['hive'],
    to: ALL_TO,
    defaultFeePct: 0.4,
    feeEnv: 'VITE_SWAP_CHANGENOW_FEE_PCT',
    quote: {
      kind: 'changenow',
      url: 'https://api.changenow.io/v2/exchange/estimated-amount',
      keyHeader: 'x-changenow-api-key',
      keyEnv: 'VITE_SWAP_CHANGENOW_KEY'
    },
    link: ({ from, to }) => {
      const asset = SWAP_TO_ASSETS.find(entry => entry.id === to)
      const url = new URL('https://changenow.io/currencies/' + from + '/' + (asset?.changenow || to))
      const linkId = swapEnv('VITE_SWAP_CHANGENOW_LINK_ID')
      if (linkId) url.searchParams.set('link_id', linkId)
      return url.toString()
    }
  },
  {
    id: 'simpleswap',
    label: 'SimpleSwap',
    site: 'https://simpleswap.io',
    termsUrl: 'https://simpleswap.io/terms-of-use',
    blurb: 'No-signup instant swaps with a straightforward flow.',
    from: ['hive'],
    to: ALL_TO,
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
    to: ALL_TO,
    // An aggregator's cut is inside each offer and varies, so no estimate is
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
    to: ALL_TO,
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
 * Build the estimate URL and headers for a partner. Shared by the browser
 * client and scripts/swap-contract-check.mjs so the contract is tested against
 * exactly the request the app makes.
 */
export function buildQuoteRequest (provider, { from, to, amount, key = '' }) {
  const api = provider?.quote
  if (!api) return null
  const url = new URL(api.url)
  if (api.kind === 'changenow') {
    url.searchParams.set('fromCurrency', from)
    url.searchParams.set('toCurrency', to)
    url.searchParams.set('fromAmount', String(amount))
    url.searchParams.set('flow', 'standard')
  } else if (api.kind === 'simpleswap') {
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
