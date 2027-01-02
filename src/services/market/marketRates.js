// Savings, peg and conversion rate helpers.

import { t } from '../../i18n'
import { formatPrice, numberOrNull } from './marketFormat'

export function savingsApr (globalProps) {
  const rate = numberOrNull(globalProps?.hbd_interest_rate)
  if (rate === null) return null
  return rate / 100
}

export function savingsProjection ({ apr, balance } = {}) {
  const rate = numberOrNull(apr)
  const principal = numberOrNull(balance) || 0
  if (rate === null) return { annual: null, monthly: null }
  const annual = principal * (rate / 100)
  return { annual, monthly: annual / 12 }
}

export const SAVINGS_PLANNER_SCENARIOS = [100, 1000, 5000, 10000]
export const SAVINGS_ILLUSTRATIVE_BALANCE = 1000

/**
 * Resolve which HBD balance the savings planner should project:
 * - an explicit hypothetical amount when the user typed one,
 * - otherwise the signed-in account's real savings balance when available,
 * - otherwise the clearly-labelled illustrative default.
 */
export function savingsPlanner ({ apr, ownedBalance, signedIn = false, hypothetical } = {}) {
  const owned = numberOrNull(ownedBalance)
  const hasOwned = Boolean(signedIn) && owned !== null && owned >= 0
  const entered = numberOrNull(hypothetical)
  const hasHypothetical = entered !== null && entered >= 0
  const balance = hasHypothetical
    ? entered
    : hasOwned
      ? owned
      : SAVINGS_ILLUSTRATIVE_BALANCE
  const mode = hasHypothetical ? 'custom' : hasOwned ? 'account' : 'illustrative'
  return {
    apr: numberOrNull(apr),
    balance,
    mode,
    ownedBalance: hasOwned ? owned : null,
    projection: savingsProjection({ apr, balance })
  }
}

function pegState (price) {
  const value = numberOrNull(price)
  if (value === null || value <= 0) return null
  const premium = (value - 1) * 100
  const abs = Math.abs(premium)
  if (abs < 0.25) return { price: value, premium, label: t('marketRates.atPeg'), color: 'green' }
  if (abs < 2) return { price: value, premium, label: premium > 0 ? t('marketRates.smallPremium') : t('marketRates.smallDiscount'), color: 'orange' }
  return { price: value, premium, label: premium > 0 ? t('marketRates.premium') : t('marketRates.discount'), color: 'red' }
}

/**
 * HBD peg information from three angles: the external HBD quote, the implied
 * HBD price on the internal market and the implied price at the chain median.
 */
export function hbdPeg ({ hbdUsd, hiveUsd, internalHivePrice, medianHivePrice } = {}) {
  const hive = numberOrNull(hiveUsd)
  const internal = numberOrNull(internalHivePrice)
  const median = numberOrNull(medianHivePrice)
  const external = pegState(hbdUsd)
  const internalPeg = hive && internal ? pegState(hive / internal) : null
  const medianPeg = hive && median ? pegState(hive / median) : null

  return {
    external,
    internal: internalPeg,
    median: medianPeg,
    primary: external || internalPeg || medianPeg
  }
}

/** Estimate a HIVE/HBD conversion at the selected price source. */
export function conversionQuote ({ amount, direction, price } = {}) {
  const input = Math.max(0, numberOrNull(amount) || 0)
  const rate = numberOrNull(price)
  if (rate === null || rate <= 0) {
    return { input, output: 0, rate: 0, inverse: 0, valid: false }
  }

  const output = direction === 'hbd-to-hive' ? input / rate : input * rate
  return {
    input,
    output,
    rate,
    inverse: 1 / rate,
    valid: input > 0
  }
}

export function formatConversionRate (direction, rate) {
  const value = numberOrNull(rate)
  if (value === null || value <= 0) return '—'
  if (direction === 'hbd-to-hive') {
    return t('marketRates.hbdToHiveRate', { price: formatPrice(1 / value) })
  }
  return t('marketRates.hiveToHbdRate', { price: formatPrice(value) })
}

// --- Trading ticket --------------------------------------------------------
//
// Hive has no market-order operation. Every trade is a limit order, so the
// ticket expresses intent as two bounds the chain understands: how much of the
// spend asset leaves the account, and the least it may receive back. "Get it
// now" walks the book for those bounds; "get a good price" leaves an order
// resting at a chosen price.
