// Market asset formatting and trading-pair helpers.
//
// Pure functions only: no network, storage or Vue. The market facade re-exports
// these so components keep importing from src/services/market.



// Pure helpers for the market pages and the Hive internal market.
//
// The internal market always quotes HIVE in HBD: `real_price` and the ticker
// values are HBD per 1 HIVE. Order-book and open-order payloads are converted
// into one shape here so components never have to parse chain strings.

import { t } from '../../i18n'

export const MARKET_ASSET = 'HIVE'
export const MARKET_QUOTE = 'HBD'
export const MARKET_FEE_PERCENT = 0
export const ORDER_EXPIRY_DAYS = 27

export const TRADING_PAIRS = [
  { value: 'BINANCE:HIVEUSDT', get label () { return t('marketFormat.pairHiveUsdt') }, venue: 'Binance' },
  { value: 'BINANCE:HIVEBTC', get label () { return t('marketFormat.pairHiveBtc') }, venue: 'Binance' },
  { value: 'UPBIT:HIVEBTC', get label () { return t('marketFormat.pairHiveBtc') }, venue: 'Upbit' },
  { value: 'BITHUMB:HIVEKRW', get label () { return t('marketFormat.pairHiveKrw') }, venue: 'Bithumb' }
]

export const CHART_INTERVALS = [
  { value: '60', get label () { return t('marketFormat.interval1h') } },
  { value: '240', get label () { return t('marketFormat.interval4h') } },
  { value: 'D', get label () { return t('marketFormat.interval1d') } },
  { value: 'W', get label () { return t('marketFormat.interval1w') } }
]

export const DEFAULT_TRADING_PAIR = TRADING_PAIRS[0].value
export const DEFAULT_CHART_INTERVAL = '240'

export const CONVERSION_DIRECTIONS = [
  { value: 'hive-to-hbd', get label () { return t('marketFormat.hiveToHbd') } },
  { value: 'hbd-to-hive', get label () { return t('marketFormat.hbdToHive') } }
]

export const CONVERSION_SOURCES = [
  { value: 'market', get label () { return t('hbdConversionCalculator.internalMarketPrice') } },
  { value: 'median', get label () { return t('hbdConversionCalculator.blockchainMedianPrice') } }
]

export function numberOrNull (value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export function parseAssetAmount (value) {
  const amount = parseFloat(String(value ?? ''))
  return Number.isFinite(amount) ? amount : 0
}

export function assetSymbol (value) {
  const parts = String(value ?? '').trim().split(/\s+/)
  return (parts[parts.length - 1] || '').toUpperCase()
}

/** Keep a decimal field to digits and a single dot while typing. */
export function sanitizeDecimal (value) {
  const text = String(value ?? '').replace(/[^0-9.]/g, '')
  const parts = text.split('.')
  return parts.length > 1 ? parts[0] + '.' + parts.slice(1).join('') : parts[0]
}

export function roundAmount (value, digits = 3) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Number(number.toFixed(digits))
}

/** Round down for on-chain amounts so a max value cannot exceed a balance. */
export function floorAmount (value, digits = 3) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = 10 ** digits
  return Math.floor(number * factor + 1e-9) / factor
}

/** Round up for minimum-receive values so a price limit is never relaxed. */
export function ceilAmount (value, digits = 3) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = 10 ** digits
  return Math.ceil(number * factor - 1e-9) / factor
}

let orderIdCounter = 0

export function nextOrderId (now = Date.now()) {
  orderIdCounter = (orderIdCounter + 1) % 1000
  const base = Math.floor(Number(now) / 1000) % 1_000_000
  return base * 1000 + orderIdCounter || 1
}

export function formatAmount (value, digits = 3) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  return number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

export function formatPrice (value) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const abs = Math.abs(number)
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6
  return number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

export function formatSignedPercent (value, digits = 2) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const sign = number > 0 ? '+' : ''
  return sign + number.toFixed(digits) + '%'
}

export function formatVolume (value) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  return number.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

export function resolveTradingPair (value) {
  const match = TRADING_PAIRS.find(pair => pair.value === value)
  return match ? match.value : DEFAULT_TRADING_PAIR
}

export function resolveChartInterval (value) {
  const match = CHART_INTERVALS.find(interval => interval.value === String(value))
  return match ? match.value : DEFAULT_CHART_INTERVAL
}

export function tradingPair (value) {
  const resolved = resolveTradingPair(value)
  return TRADING_PAIRS.find(pair => pair.value === resolved)
}

export function tradingViewChartUrl (symbol) {
  return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(symbol || DEFAULT_TRADING_PAIR)
}
