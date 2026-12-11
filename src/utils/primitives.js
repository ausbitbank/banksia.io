// Small, pure value helpers shared across services.
//
// These used to be copy-pasted into a dozen feature modules. Keeping one
// implementation makes edge cases (null-prototype objects, UTC-suffixed Hive
// timestamps, UTF-8 byte counts) behave the same everywhere.

/**
 * True for object literals, including null-prototype and cross-realm objects
 * (for example WebCrypto JWKs exported by Node's webcrypto implementation).
 * Class instances and arrays are rejected.
 */
export function isPlainObject (value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (Object.prototype.toString.call(value) !== '[object Object]') return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || Object.getPrototypeOf(proto) === null
}

/** Canonical Hive account name: trimmed, leading @ removed, lower-cased. */
export function normalizeAccountName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

/** UTF-8 byte length of a string, or of the JSON encoding of any other value. */
export function byteLength (value) {
  try {
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    if (typeof text !== 'string') return 0
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length
    return text.length
  } catch {
    return 0
  }
}

/** Hive timestamps omit the timezone; treat them as UTC and return 0 on invalid input. */
export function parseTimestampMs (value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

/** Round a numeric-looking value, returning 0 for non-finite input. */
export function roundTo (value, digits = 6) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = Math.pow(10, digits)
  return Math.round(number * factor) / factor
}

/** Parse asset amounts (numbers, comma-grouped strings, currency suffixes) to a finite number. */
export function numberFrom (value) {
  if (value === null || value === undefined) return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = parseFloat(String(value).replace(/,/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}
