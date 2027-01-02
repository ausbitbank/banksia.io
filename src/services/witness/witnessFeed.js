// Price-feed reads, validation and queue builders for the witness console.
//
// Hive stores the witness feed as a price pair where the base is HBD and the
// quote is HIVE. A feed of `0.034 HBD per 1.000 HIVE` means one HIVE is worth
// 0.034 HBD. The chain accepts three decimal places for HBD and HIVE.

import { t } from '../../i18n'
import { relativeTime, ageHours } from './witnesses'

export const FEED_BASE_RE = /^\d+(\.\d{1,3})? HBD$/
export const FEED_QUOTE_RE = /^\d+(\.\d{1,3})? HIVE$/
export const FEED_STALE_HOURS = 24
export const FEED_DEVIATION_WARN_PERCENT = 5

function finitePositive (value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

/** Parse `{ base: "0.034 HBD", quote: "1.000 HIVE" }` into HBD per HIVE. */
export function hbdPerHive (rate) {
  const base = parseFloat(String(rate?.base || '').split(' ')[0])
  const quote = parseFloat(String(rate?.quote || '').split(' ')[0])
  if (!Number.isFinite(base) || !Number.isFinite(quote) || base <= 0 || quote <= 0) return 0
  return base / quote
}

/** Parse the chain median history price into HBD per HIVE. */
export function medianHbdPerHive (medianHistory) {
  const price = medianHistory?.current_median_history || medianHistory
  return hbdPerHive(price)
}

export function witnessFeedRate (witness) {
  return hbdPerHive(witness?.hbd_exchange_rate)
}

export function formatFeedBase (value) {
  return Number(value).toFixed(3) + ' HBD'
}

export function feedRateLabel (value) {
  const number = finitePositive(value)
  return number ? t('witnessFeed.ratePerHive', { rate: formatFeedBase(number) }) : '—'
}

/** Percentage deviation from the median. Positive means above the median. */
export function feedDeviationPercent (feed, median) {
  const rate = finitePositive(feed)
  const reference = finitePositive(median)
  if (!rate || !reference) return null
  return ((rate - reference) / reference) * 100
}

export function validateFeedHbdPerHive (value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) {
    return { valid: false, value: 0, error: t('witnessFeed.errorPositive') }
  }
  if (number < 0.001 || number > 1000) {
    return { valid: false, value: number, error: t('witnessFeed.errorRange') }
  }
  // HBD is stored with three decimals. Reject a value that cannot be represented
  // exactly enough to avoid silently changing what the user typed.
  if (Math.abs(number * 1000 - Math.round(number * 1000)) > 1e-6) {
    return { valid: false, value: number, error: t('witnessFeed.errorDecimals') }
  }
  return { valid: true, value: number, error: '' }
}

export function buildFeedPublish ({ publisher, hbdPerHive: value } = {}) {
  const validation = validateFeedHbdPerHive(value)
  if (!publisher || !validation.valid) return null
  return ['feed_publish', {
    publisher,
    exchange_rate: {
      base: formatFeedBase(validation.value),
      quote: '1.000 HIVE'
    }
  }]
}

export function feedPublishQueueItem (publisher, value) {
  const operation = buildFeedPublish({ publisher, hbdPerHive: value })
  if (!operation) return null
  return [publisher, 'active', operation]
}

/** cli_wallet command for the same feed. `publish_feed` is the wallet wrapper. */
export function feedPublishCliCommand (publisher, value) {
  const validation = validateFeedHbdPerHive(value)
  if (!publisher || !validation.valid) return ''
  const rate = JSON.stringify({
    base: formatFeedBase(validation.value),
    quote: '1.000 HIVE'
  })
  return 'publish_feed "' + publisher + '" ' + rate + ' true'
}

/**
 * Describe feed freshness, deviation and whether the feed counts toward the
 * consensus median. `rank` is the active witness rank (1-based); the top 21
 * witnesses are in the round and their feeds are used for the median.
 */
export function feedStatus ({
  witness = null,
  median = 0,
  now = Date.now(),
  staleHours = FEED_STALE_HOURS,
  rank = null
} = {}) {
  const rate = witnessFeedRate(witness)
  const updatedAt = witness?.last_hbd_exchange_update || ''
  const age = rate ? ageHours(updatedAt, now) : Infinity
  const deviation = rate && median ? feedDeviationPercent(rate, median) : null
  const stale = rate > 0 && age > staleHours
  const missing = rate <= 0
  const countsForMedian = Number(rank) > 0 && Number(rank) <= 21

  let label = t('witnessFeed.noFeed')
  let color = 'grey'
  if (rate > 0) {
    if (missing) {
      label = t('witnessFeed.noFeed')
    } else if (stale) {
      label = t('healthPage.stale')
      color = 'orange'
    } else if (Math.abs(deviation || 0) > FEED_DEVIATION_WARN_PERCENT) {
      label = t('witnessFeed.offMedian')
      color = 'orange'
    } else {
      label = t('witnessFeed.fresh')
      color = 'green'
    }
  }

  return {
    available: rate > 0,
    missing,
    stale,
    rate,
    base: witness?.hbd_exchange_rate?.base || '',
    quote: witness?.hbd_exchange_rate?.quote || '',
    updatedAt,
    ageHours: Number.isFinite(age) ? age : null,
    ageLabel: relativeTime(updatedAt, now),
    deviationPercent: deviation,
    deviationLabel: deviation === null ? '—' : (deviation >= 0 ? '+' : '') + deviation.toFixed(2) + '%',
    countsForMedian,
    label,
    color,
    targetHours: staleHours
  }
}
