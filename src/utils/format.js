// Presentation formatters shared by pages, widgets and exports.
//
// Locale is pinned to en-US so numbers render identically in tests, CSV
// exports and screenshots. These are pure and dependency-free.

/** Compact numbers: 103627812 → 103.6M, 1234 → 1.2K. */
export function formatCompactNumber (value, digits = 1) {
  if (value === null || value === undefined) return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const abs = Math.abs(number)
  const units = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K']
  ]
  for (const [size, suffix] of units) {
    if (abs >= Number(size)) {
      const scaled = number / Number(size)
      const rounded = Number(scaled.toFixed(digits))
      return rounded.toString() + suffix
    }
  }
  return number.toLocaleString('en-US', { maximumFractionDigits: digits })
}

/** Format a price with sensible precision for large and sub-unit values. */
export function formatMoney (value, symbol = '$') {
  if (value === null || value === undefined) return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const abs = Math.abs(number)

  const prefix = symbol + (number < 0 && abs > 0 ? '-' : '')
  const absolute = Math.abs(number)

  if (absolute >= 10000) {
    return prefix + absolute.toLocaleString('en-US', { maximumFractionDigits: 0 })
  }
  if (absolute >= 1) {
    return prefix + absolute.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  if (absolute >= 0.01) {
    return prefix + absolute.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  }
  return prefix + absolute.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })
}

/** Adaptive USD price, e.g. $90,123 / $1.11 / $0.000123. */
export function formatPriceUsd (value) {
  return formatMoney(value, '$')
}

/**
 * Fixed-decimal USD amount.
 *
 * `digits` caps the fraction (2 by default). `approximate` prefixes "≈" and
 * `zeroAsDash` renders non-positive values as "—" for impact columns where a
 * zero means "no measurable value" rather than $0.00.
 */
export function formatUsd (value, { digits = 2, approximate = false, zeroAsDash = false } = {}) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  if (zeroAsDash && number <= 0) return '—'
  const money = '$' + number.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits
  })
  return approximate ? '≈ ' + money : money
}

/** Percentage label; `signed` adds "+" for positive changes. */
export function formatPercent (value, { digits = 1, signed = false } = {}) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const sign = signed && number > 0 ? '+' : ''
  return sign + number.toFixed(digits) + '%'
}