// Shared display formatting for Hive Open Market prices and recurrence.
//
// Keeping this in one place avoids the shop, cart, checkout and orders pages
// describing the same subscription differently.

function positiveNumber (value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

/**
 * Human recurrence. Whole days are preferred, then whole hours for short
 * cadences, then a one-decimal day count for the common 730-hour monthly case.
 */
export function formatRecurrence (hours) {
  const value = positiveNumber(hours)
  if (!value) return ''
  const days = value / 24
  if (Math.abs(days - Math.round(days)) < 1e-9) {
    const whole = Math.round(days)
    return whole + (whole === 1 ? ' day' : ' days')
  }
  if (Math.abs(value - Math.round(value)) < 1e-9 && value < 48) {
    const whole = Math.round(value)
    return whole + (whole === 1 ? ' hour' : ' hours')
  }
  return days.toFixed(1) + ' days'
}

export function recurrenceLabel (hours) {
  const label = formatRecurrence(hours)
  return label ? 'every ' + label : ''
}

/** Max total commitment for a scheduled transfer, e.g. `300.000 HBD`. */
export function formatCommitment (amount, executions, ticker) {
  const total = positiveNumber(amount) * Math.max(1, Math.floor(Number(executions) || 1))
  if (!total) return ''
  return total.toFixed(3) + ' ' + String(ticker || '').toUpperCase()
}
