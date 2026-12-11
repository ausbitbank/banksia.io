// Exact Hive asset amount helpers.
//
// Hive prints amounts as `3.000 HBD` / `5.000 HIVE` with exactly three decimal
// places. Billing code must never round a chain amount, so these helpers either
// return the exact value or nothing.

const ASSET_RE = /^(\d+\.\d{3}) (HBD|HIVE)$/

function formatAsset (value, asset) {
  if (typeof value === 'string') {
    const match = value.trim().match(ASSET_RE)
    if (match && match[2] === asset) return match[1] + ' ' + asset
  }
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return ''
  const milli = Math.round(number * 1000)
  if (Math.abs(number * 1000 - milli) > 1e-6) return ''
  return (milli / 1000).toFixed(3) + ' ' + asset
}

function parseAsset (value, asset) {
  if (typeof value !== 'string') return null
  const match = value.trim().match(ASSET_RE)
  if (!match || match[2] !== asset) return null
  return {
    value: Number(match[1]),
    label: match[1] + ' ' + asset,
    currency: asset
  }
}

/** Format a number or `3.000 HBD` string as an exact HBD amount. */
export function formatHbdAmount (value) {
  return formatAsset(value, 'HBD')
}

/** Parse a chain HBD amount without changing its value. */
export function parseHbdAmount (value) {
  return parseAsset(value, 'HBD')
}

/** Format a number or `5.000 HIVE` string as an exact HIVE amount. */
export function formatHiveAmount (value) {
  return formatAsset(value, 'HIVE')
}

/** Parse a chain HIVE amount without changing its value. */
export function parseHiveAmount (value) {
  return parseAsset(value, 'HIVE')
}
