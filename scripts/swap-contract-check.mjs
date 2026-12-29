#!/usr/bin/env node
// Read-only contract check for the cross-chain swap partners.
//
// This is the regression alarm for the parts of the integration that are
// outside our control:
//
//   * the curated registry still has at least two partners for every asset,
//   * each partner only declares assets that are in the curated list,
//   * the partner quote API is still reachable from the production origin (CORS),
//   * the quote endpoint still gates on a key the way we expect,
//   * a configured partner key still returns HIVE→BTC and HIVE→XNO quotes,
//   * the partner's currency listing still includes HIVE and XNO,
//   * the public pair pages we deep-link to still resolve.
//
// It never creates an order and never moves funds: only quotes and read-only
// currency listings. Partner keys are optional; without them the script still
// asserts the CORS, auth-gate and link contract, which is the part that
// silently breaks a browser integration.
//
// Run manually with:
//   SWAP_SIMPLESWAP_KEY=... node scripts/swap-contract-check.mjs
// CI runs it daily without keys.

import { BRAND } from '../src/config/brand.js'
import {
  SWAP_PROVIDERS,
  SWAP_TO_ASSETS,
  buildQuoteRequest,
  providerFeePct,
  providerSupportsPair
} from '../src/config/swap.js'
import { ignoreError } from '../src/utils/bestEffort.js'

const ORIGIN = process.env.SWAP_ORIGIN || BRAND.url
const TIMEOUT_MS = 15000
const KEY_ENVS = {
  simpleswap: ['SWAP_SIMPLESWAP_KEY', 'VITE_SWAP_SIMPLESWAP_KEY']
}

const failures = []
const warnings = []
let checks = 0

function pass (name, detail = '') {
  checks += 1
  console.log('  ok   ' + name + (detail ? ' — ' + detail : ''))
}

function fail (name, detail) {
  checks += 1
  failures.push({ name, detail })
  console.log('  FAIL ' + name + ' — ' + detail)
}

function warn (name, detail) {
  warnings.push({ name, detail })
  console.log('  warn ' + name + ' — ' + detail)
}

function assert (name, condition, detail) {
  if (condition) pass(name, typeof detail === 'string' ? detail : '')
  else fail(name, detail || 'assertion failed')
}

function apiKey (id) {
  for (const name of KEY_ENVS[id] || []) {
    if (process.env[name]) return process.env[name]
  }
  return ''
}

async function request (url, { method = 'GET', headers = {}, body } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      origin: ORIGIN,
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  const text = await response.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    // Keep the raw body for the failure message.
    ignoreError()
  }
  return { response, text, json }
}

function corsAllowed (response) {
  const allowOrigin = response.headers.get('access-control-allow-origin')
  return allowOrigin === '*' || allowOrigin === ORIGIN
}

function positive (value) {
  return Number.isFinite(Number(value)) && Number(value) > 0
}

function quoteAmount (provider, json) {
  if (provider.quote?.kind === 'simpleswap') {
    return json?.estimated_amount ?? json?.estimatedAmount ?? json?.amount
  }
  return null
}

async function checkPreflight (provider) {
  const api = provider.quote
  const headers = {
    'access-control-request-method': 'GET'
  }
  if (api.keyHeader) headers['access-control-request-headers'] = api.keyHeader
  const { response } = await request(api.url, { method: 'OPTIONS', headers })
  assert(provider.id + ': preflight status', response.status >= 200 && response.status < 300, String(response.status))
  const allowOrigin = response.headers.get('access-control-allow-origin')
  assert(provider.id + ': CORS allows ' + ORIGIN, corsAllowed(response), allowOrigin || 'no access-control-allow-origin header')
  if (api.keyHeader) {
    const allowHeaders = (response.headers.get('access-control-allow-headers') || '').toLowerCase()
    assert(provider.id + ': preflight allows ' + api.keyHeader, allowHeaders.includes(api.keyHeader.toLowerCase()), allowHeaders || 'missing')
  }
}

async function checkAuthGate (provider) {
  const requestConfig = buildQuoteRequest(provider, { from: 'hive', to: 'btc', amount: 10 })
  const { response, text, json } = await request(requestConfig.url, { headers: requestConfig.headers })
  assert(provider.id + ': quote URL answers', response.status > 0, String(response.status))
  assert(provider.id + ': CORS on quote GET', corsAllowed(response),
    response.headers.get('access-control-allow-origin') || 'no access-control-allow-origin header')

  if (response.ok) {
    const amount = quoteAmount(provider, json)
    pass(provider.id + ': keyless quote works', positive(amount) ? 'output ' + amount : 'HTTP ' + response.status)
    return
  }
  const gated = response.status === 401 || response.status === 403
  assert(provider.id + ': missing key is rejected', gated, 'HTTP ' + response.status + ' ' + text.slice(0, 120))
  if (gated) pass(provider.id + ': auth gate intact', 'HTTP ' + response.status)
}

async function checkLiveQuote (provider, key, to) {
  if (!key) {
    warn(provider.id + ': live HIVE→' + to.toUpperCase() + ' quote skipped',
      'no ' + KEY_ENVS[provider.id][0] + ' configured')
    return
  }
  if (!providerSupportsPair(provider, 'hive', to)) return
  const requestConfig = buildQuoteRequest(provider, { from: 'hive', to, amount: 10, key })
  const { response, text, json } = await request(requestConfig.url, { headers: requestConfig.headers })
  const label = provider.id + ': live HIVE→' + to.toUpperCase()
  assert(label + ' quote status', response.status === 200, 'HTTP ' + response.status + ' ' + text.slice(0, 120))
  if (response.status !== 200) return
  assert(label + ' quote is JSON', Boolean(json && typeof json === 'object'), json ? '' : 'unreadable body')
  const amount = quoteAmount(provider, json)
  assert(label + ' quote returns output', positive(amount), String(amount ?? 'missing'))
  const min = json?.minAmount ?? json?.min_amount
  const max = json?.maxAmount ?? json?.max_amount
  if (min !== undefined) assert(label + ' minimum is sane', positive(min), String(min))
  if (max !== undefined && max !== null) assert(label + ' maximum is sane', positive(max), String(max))
}

async function checkCurrencyListing (provider, key) {
  if (!key) return
  if (provider.quote.kind !== 'simpleswap') return
  const { response, json, text } = await request(
    'https://api.simpleswap.io/get_all_currencies?api_key=' + encodeURIComponent(key)
  )
  assert(provider.id + ': currency listing status', response.status === 200, 'HTTP ' + response.status + ' ' + text.slice(0, 120))
  if (response.status !== 200) return
  const tickers = Array.isArray(json)
    ? json.map(entry => String(entry?.symbol || entry?.ticker || entry?.name || '').toUpperCase())
    : []
  assert(provider.id + ': HIVE still listed', tickers.includes('HIVE'), tickers.length ? tickers.length + ' currencies' : 'unreadable list')
  assert(provider.id + ': XNO still listed', tickers.includes('XNO'), tickers.length ? tickers.length + ' currencies' : 'unreadable list')
}

async function checkLink (provider, to) {
  if (!provider.link) return
  const url = provider.link({ from: 'hive', to, amount: 10 })
  const { response } = await request(url, { headers: { accept: 'text/html' } })
  const label = provider.id + ': HIVE→' + to.toUpperCase() + ' pair page'
  if (response.status < 400) {
    pass(label + ' resolves', 'HTTP ' + response.status)
  } else if (response.status === 403) {
    // Cloudflare bot protection is common on exchange landing pages and does
    // not affect real browsers. Do not fail the contract on it.
    warn(label + ' bot-blocked', 'HTTP 403 (Cloudflare); verify in a browser')
  } else {
    fail(label + ' resolves', 'HTTP ' + response.status + ' ' + url)
  }
}

function checkRegistry () {
  for (const asset of SWAP_TO_ASSETS) {
    const partners = SWAP_PROVIDERS.filter(provider => providerSupportsPair(provider, 'hive', asset.id))
    assert('curated ' + asset.symbol + ': at least two partners', partners.length >= 2,
      partners.map(provider => provider.id).join(', ') || 'none')
  }

  for (const provider of SWAP_PROVIDERS) {
    assert(provider.id + ': lists HIVE as a sell asset', provider.from.includes('hive'),
      provider.from.join(',') || 'missing from list')
    const unknown = provider.to.filter(id => !SWAP_TO_ASSETS.some(asset => asset.id === id))
    assert(provider.id + ': receive assets are curated', unknown.length === 0,
      unknown.length ? 'unknown: ' + unknown.join(', ') : provider.to.join(', '))
    const fee = providerFeePct(provider)
    assert(provider.id + ': fee is sane', fee === null || (fee >= 0 && fee <= 10), fee === null ? 'not claimed' : fee + '%')
    if (provider.quote && !provider.quote.keyEnv) fail(provider.id + ': key env declared', 'missing keyEnv')
    for (const to of provider.to) {
      const link = provider.link({ from: 'hive', to, amount: 10 })
      assert(provider.id + ': builds HIVE→' + to.toUpperCase() + ' link',
        typeof link === 'string' && link.startsWith('https://'), link || 'missing')
    }
  }
}

async function main () {
  console.log('swap partner contract check')
  console.log('  origin  ' + ORIGIN)
  console.log('')

  checkRegistry()

  const apiProviders = SWAP_PROVIDERS.filter(provider => provider.quote)
  for (const provider of apiProviders) {
    console.log('')
    console.log(provider.label)
    try {
      await checkPreflight(provider)
      await checkAuthGate(provider)
      await checkLiveQuote(provider, apiKey(provider.id), 'btc')
      if (providerSupportsPair(provider, 'hive', 'xno')) {
        await checkLiveQuote(provider, apiKey(provider.id), 'xno')
      }
      await checkCurrencyListing(provider, apiKey(provider.id))
    } catch (error) {
      fail(provider.id + ': check crashed', error?.message || String(error))
    }
  }

  for (const provider of SWAP_PROVIDERS) {
    console.log('')
    console.log(provider.label + ' links')
    try {
      await checkLink(provider, 'btc')
      if (providerSupportsPair(provider, 'hive', 'xno')) await checkLink(provider, 'xno')
    } catch (error) {
      fail(provider.id + ': link check crashed', error?.message || String(error))
    }
  }

  console.log('')
  console.log(checks + ' checks, ' + failures.length + ' failure' + (failures.length === 1 ? '' : 's') +
    (warnings.length ? ', ' + warnings.length + ' warning' + (warnings.length === 1 ? '' : 's') : ''))
  if (failures.length) {
    console.log('')
    console.log('If the CORS checks failed, ' + ORIGIN + ' may no longer be allowed by the partner.')
    console.log('Keep the link-out fallback in place and re-check docs/integrations/cross-chain-swaps.md.')
    process.exitCode = 1
  }
}

main().catch(error => {
  console.error('')
  console.error('Contract check crashed: ' + (error?.message || error))
  process.exitCode = 1
})
