// Pure read model for the HBD peg and the 30% haircut rule.
//
// `current_median_history` is the price the chain actually uses for conversions.
// Once the witness median falls below the hard-limit cutoff, `update_median_feed`
// overwrites it with that cutoff price, so recomputing the debt ratio from it
// always lands at roughly 30% and cannot tell whether the haircut is active.
// `market_median_history` is the uncorrected witness median and is the real
// signal: compare it with the cutoff, or check whether the chain median was
// moved upward.

import { t } from '../i18n'
import { hbdDebtRatio, HBD_HARD_LIMIT_PERCENT, HBD_SOFT_LIMIT_PERCENT, parseAsset } from './network'

const PAR_BAND_PERCENT = 0.25
const HAIRCUT_EPSILON = 1e-6

function positiveNumber (value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

function priceFrom (price) {
  if (!price || price.base === undefined || price.quote === undefined) return null
  const base = parseAsset(price.base)
  const quote = parseAsset(price.quote)
  return base > 0 && quote > 0 ? base / quote : null
}

function priceLabel (value) {
  return value === null ? '—' : '$' + Number(value).toFixed(4)
}

function medianHivePrice (median) {
  if (!median) return null
  return priceFrom(median.current_median_history || median)
}

function premiumState (premiumPercent) {
  if (premiumPercent === null) {
    return { direction: 'unknown', label: '—' }
  }
  if (Math.abs(premiumPercent) < PAR_BAND_PERCENT) {
    return { direction: 'par', label: t('hbdPeg.atPar') }
  }
  const magnitude = Math.abs(premiumPercent).toFixed(2) + '%'
  if (premiumPercent > 0) {
    return { direction: 'premium', label: t('hbdPeg.premium', { magnitude }) }
  }
  return { direction: 'discount', label: t('hbdPeg.discount', { magnitude }) }
}

/**
 * Resolve the HBD debt condition from the feed history.
 *
 * `feed` should be the result of `condenser_api.get_feed_history`. `median` is
 * accepted as a legacy fallback (the corrected current median); without a feed
 * the haircut state is reported as `unknown` rather than assuming normal
 * conditions.
 */
export function hbdCondition ({
  feed = null,
  median = null,
  globalProps = null,
  treasuryHbd = 0,
  externalHiveUsd = null,
  externalHbdUsd = null,
  now = Date.now()
} = {}) {
  const feedAvailable = Boolean(feed?.market_median_history && feed?.current_median_history)
  const fallbackMedian = medianHivePrice(median)
  const witnessMedian = feedAvailable ? priceFrom(feed.market_median_history) : fallbackMedian
  const chainMedian = feedAvailable ? priceFrom(feed.current_median_history) : fallbackMedian

  const totalHbd = Math.max(0, parseAsset(globalProps?.current_hbd_supply))
  const treasury = Math.max(0, parseAsset(treasuryHbd))
  const debtHbd = Math.max(0, totalHbd - treasury)
  const hiveSupply = Math.max(0, parseAsset(globalProps?.current_supply))

  const witnessDebt = hbdDebtRatio({
    hbdSupply: totalHbd,
    hiveSupply,
    hiveUsd: witnessMedian || 0,
    treasuryHbd: treasury
  })
  const chainDebt = hbdDebtRatio({
    hbdSupply: totalHbd,
    hiveSupply,
    hiveUsd: chainMedian || 0,
    treasuryHbd: treasury
  })

  const softLimit = HBD_SOFT_LIMIT_PERCENT
  const hardLimit = HBD_HARD_LIMIT_PERCENT
  const cutoffPrice = hiveSupply > 0 && debtHbd > 0
    ? (debtHbd * (1 - hardLimit / 100)) / ((hardLimit / 100) * hiveSupply)
    : null

  // The correction signal is exact: the chain only moves the median when the
  // witness median is below the cutoff. The ratio comparison is kept as a
  // fallback for the block where the supply moved before the feed update.
  const corrected = witnessMedian !== null && chainMedian !== null &&
    chainMedian > witnessMedian * (1 + HAIRCUT_EPSILON)
  const belowCutoff = witnessMedian !== null && cutoffPrice !== null &&
    witnessMedian <= cutoffPrice * (1 + HAIRCUT_EPSILON)
  const haircutActive = Boolean(feedAvailable && (corrected || belowCutoff))

  const printRateValue = Number(globalProps?.hbd_print_rate)
  const printRate = Number.isFinite(printRateValue) ? printRateValue / 100 : null
  const printRateLabel = printRate === null ? '—' : printRate.toFixed(2) + '%'
  const printHalted = printRate !== null && printRate <= 0
  const overSoft = witnessDebt.ratio !== null && witnessDebt.ratio >= softLimit

  let state
  if (!feedAvailable || witnessDebt.ratio === null) {
    state = { key: 'unknown', label: t('lightningInvoiceCard.statusUnavailable'), color: 'grey' }
  } else if (haircutActive) {
    state = { key: 'haircut', label: t('healthPage.haircutActive'), color: 'negative' }
  } else if (printHalted || (printRate === null && overSoft)) {
    state = { key: 'printing-halted', label: t('hbdPeg.printingHalted'), color: 'orange' }
  } else if (printRate !== null && printRate < 100) {
    state = { key: 'printing-reduced', label: t('hbdPeg.printingReduced'), color: 'orange' }
  } else {
    state = { key: 'normal', label: t('hbdPeg.haircutInactive'), color: 'green' }
  }

  const effectivePrice = haircutActive && cutoffPrice !== null
    ? Math.max(witnessMedian ?? 0, cutoffPrice)
    : (witnessMedian ?? chainMedian)
  const hivePerHbd = effectivePrice && effectivePrice > 0 ? 1 / effectivePrice : null
  const haircutPercent = witnessMedian && effectivePrice
    ? Math.max(0, (1 - witnessMedian / effectivePrice) * 100)
    : null
  const valueUsd = hivePerHbd && positiveNumber(externalHiveUsd)
    ? hivePerHbd * Number(externalHiveUsd)
    : null
  const discountPercent = valueUsd !== null ? (1 - valueUsd) * 100 : null

  return {
    feedAvailable,
    state,
    haircutActive,
    witnessMedian,
    witnessMedianLabel: priceLabel(witnessMedian),
    chainMedian,
    chainMedianLabel: priceLabel(chainMedian),
    cutoffPrice,
    cutoffLabel: priceLabel(cutoffPrice),
    correctionPercent: witnessMedian !== null && chainMedian !== null
      ? (chainMedian / witnessMedian - 1) * 100
      : null,
    printRate,
    printRateLabel,
    printHalted,
    debt: {
      totalHbd,
      treasuryHbd: treasury,
      debtHbd,
      hiveSupply,
      hiveAsHbdAtWitness: witnessDebt.hiveAsHbd,
      hiveAsHbdAtChain: chainDebt.hiveAsHbd,
      marketRatio: witnessDebt.ratio,
      chainRatio: chainDebt.ratio,
      marketStatus: witnessDebt.status,
      chainStatus: chainDebt.status,
      softLimit,
      hardLimit,
      distanceToSoft: witnessDebt.ratio === null ? null : Math.max(0, softLimit - witnessDebt.ratio),
      distanceToHard: witnessDebt.ratio === null ? null : Math.max(0, hardLimit - witnessDebt.ratio)
    },
    redemption: {
      effectivePrice,
      hivePerHbd,
      haircutPercent,
      valueUsd,
      discountPercent,
      externalHiveUsd: positiveNumber(externalHiveUsd),
      externalHbdUsd: positiveNumber(externalHbdUsd)
    },
    computedAt: Number.isFinite(Number(now)) ? Number(now) : Date.now()
  }
}

/**
 * Summarise the internal-market peg, savings yield, debt ratio and print rate.
 *
 * `amount` is the HBD savings balance used for the projection; a zero amount is
 * valid (it produces zero earnings) while missing global properties leave the
 * APR and projection unavailable rather than assuming a rate.
 *
 * Prefer `feed` over `median`. `median` is the legacy corrected current median
 * and cannot prove that a haircut is active, so the condition state is
 * `unknown` when only that value is supplied.
 */
export function hbdPegSummary ({
  ticker,
  median,
  feed,
  globalProps,
  amount = 1000,
  treasuryHbd = 0,
  externalHiveUsd = null,
  externalHbdUsd = null,
  now = Date.now()
} = {}) {
  const condition = hbdCondition({
    feed,
    median,
    globalProps,
    treasuryHbd,
    externalHiveUsd,
    externalHbdUsd,
    now
  })

  const internalHiveUsd = positiveNumber(ticker?.latest)
  const medianHiveUsd = condition.witnessMedian

  const hbdPriceUsd = internalHiveUsd && medianHiveUsd
    ? medianHiveUsd / internalHiveUsd
    : null
  const premiumPercent = hbdPriceUsd !== null
    ? (hbdPriceUsd - 1) * 100
    : null
  const premium = premiumState(premiumPercent)

  const interestRate = Number(globalProps?.hbd_interest_rate)
  const savingsApr = Number.isFinite(interestRate) ? interestRate / 100 : null

  const ratio = condition.debt.marketRatio

  const principalValue = Number(amount)
  const principal = Number.isFinite(principalValue) ? Math.max(0, principalValue) : 0
  const annualHbd = savingsApr === null ? null : principal * (savingsApr / 100)
  const monthlyHbd = annualHbd === null ? null : annualHbd / 12

  return {
    internalHiveUsd,
    internalLabel: priceLabel(internalHiveUsd),
    medianHiveUsd,
    medianLabel: priceLabel(medianHiveUsd),
    chainMedianHiveUsd: condition.chainMedian,
    chainMedianLabel: condition.chainMedianLabel,
    premiumPercent,
    premiumDirection: premium.direction,
    premiumLabel: premium.label,
    hbdPriceUsd,
    hbdLabel: priceLabel(hbdPriceUsd),
    savingsApr,
    debt: {
      ratio,
      label: ratio === null ? '—' : ratio.toFixed(2) + '%',
      status: condition.debt.marketStatus,
      softLimit: condition.debt.softLimit,
      hardLimit: condition.debt.hardLimit,
      distanceToSoft: condition.debt.distanceToSoft,
      distanceToHard: condition.debt.distanceToHard,
      chainRatio: condition.debt.chainRatio,
      totalHbd: condition.debt.totalHbd,
      debtHbd: condition.debt.debtHbd,
      treasuryHbd: condition.debt.treasuryHbd
    },
    condition,
    printRate: condition.printRate,
    printRateLabel: condition.printRateLabel,
    projection: {
      amount: principal,
      annualHbd,
      monthlyHbd,
      apr: savingsApr
    },
    hasData: internalHiveUsd !== null ||
      medianHiveUsd !== null ||
      savingsApr !== null ||
      condition.printRate !== null ||
      ratio !== null,
    computedAt: condition.computedAt
  }
}
