// Owner-console read models for a Hive witness.
//
// Everything here is pure so the page can render rank, parameter, production,
// safety and alert state without mounting Vue or touching the network. Reads
// stay in `chainData.js`; queue builders stay beside the operation they create.

import { t } from '../../i18n'
import {
  CONSENSUS_WITNESSES,
  DISABLED_SIGNING_KEY,
  SCHEDULED_WITNESSES,
  ageHours,
  parseAmount,
  relativeTime,
  vestsToHp,
  versionMatches,
  witnessVotesHp
} from './witnesses'
import { producerRewardEvents } from './witnessEarnings'
import { feedDeviationPercent, witnessFeedRate } from './witnessFeed'

export const ELECTED_WITNESSES = 20
export const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 }

export function isActiveWitness (witness) {
  return Boolean(witness?.owner) && witness.signing_key !== DISABLED_SIGNING_KEY
}

export function activeWitnesses (witnesses) {
  return (Array.isArray(witnesses) ? witnesses : []).filter(isActiveWitness)
}

function rankRow (witness, index, globalProps) {
  return {
    owner: witness.owner,
    rank: index + 1,
    hp: witnessVotesHp(witness.votes, globalProps),
    votes: parseAmount(witness.votes)
  }
}

/**
 * Raw rank vs active rank. Disabled witnesses stay in `get_witnesses_by_vote`
 * but are not in the signing schedule, so using the raw index can inflate a
 * backup witness's rank and mislabel the consensus cutoff.
 */
export function witnessRankInfo (witnesses, owner, globalProps) {
  const name = String(owner || '').replace(/^@/, '').trim().toLowerCase()
  const raw = (Array.isArray(witnesses) ? witnesses : []).filter(witness => witness?.owner)
  const active = raw.filter(isActiveWitness)
  const rawIndex = raw.findIndex(witness => String(witness.owner).toLowerCase() === name)
  const activeIndex = active.findIndex(witness => String(witness.owner).toLowerCase() === name)
  const current = activeIndex >= 0 ? active[activeIndex] : (rawIndex >= 0 ? raw[rawIndex] : null)
  const approvalHp = current ? witnessVotesHp(current.votes, globalProps) : 0
  const cutoff = active[ELECTED_WITNESSES - 1] || null
  const cutoffHp = cutoff ? witnessVotesHp(cutoff.votes, globalProps) : 0
  const above = activeIndex > 0 ? active[activeIndex - 1] : null
  const below = activeIndex >= 0 && activeIndex < active.length - 1 ? active[activeIndex + 1] : null

  return {
    found: Boolean(current),
    owner: current?.owner || name,
    rawRank: rawIndex >= 0 ? rawIndex + 1 : null,
    activeRank: activeIndex >= 0 ? activeIndex + 1 : null,
    totalRaw: raw.length,
    totalActive: active.length,
    approvalHp,
    cutoffHp,
    cutoffOwner: cutoff?.owner || '',
    bufferHp: approvalHp - cutoffHp,
    gapHp: Math.max(0, cutoffHp - approvalHp),
    inTopTwenty: activeIndex >= 0 && activeIndex < ELECTED_WITNESSES,
    inConsensus: activeIndex >= 0 && activeIndex < CONSENSUS_WITNESSES,
    progress: cutoffHp > 0 ? Math.min(1, Math.max(0, approvalHp / cutoffHp)) : 0,
    above: above ? rankRow(above, activeIndex - 1, globalProps) : null,
    below: below ? rankRow(below, activeIndex + 1, globalProps) : null
  }
}

function numberOr (value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function feeValue (value) {
  const parsed = parseFloat(String(value || '').split(' ')[0])
  return Number.isFinite(parsed) ? parsed : 0
}

function propsStatus (left, right) {
  if (left === right) return 'match'
  return left > right ? 'above' : 'below'
}

/**
 * Compare a witness's chain parameters with the current median witness props.
 * The median props are the chain's working consensus values, not a target that
 * every witness must match, but they make drift easy to see.
 */
export function witnessPropsComparison (witnessProps, medianProps) {
  const props = witnessProps || {}
  const median = medianProps || {}
  const rows = []

  const fee = feeValue(props.account_creation_fee)
  const medianFee = feeValue(median.account_creation_fee)
  rows.push({
    key: 'account_creation_fee',
    label: t('witnessControl.accountCreationFee'),
    value: props.account_creation_fee || '—',
    median: median.account_creation_fee || '—',
    status: propsStatus(fee, medianFee),
    detail: fee === medianFee ? t('witnessControl.aligned') : t('witnessControl.differsMedian')
  })

  const blockSize = numberOr(props.maximum_block_size)
  const medianBlockSize = numberOr(median.maximum_block_size)
  rows.push({
    key: 'maximum_block_size',
    label: t('witnessControl.maximumBlockSize'),
    value: blockSize.toLocaleString('en-US') + ' B',
    median: medianBlockSize.toLocaleString('en-US') + ' B',
    status: propsStatus(blockSize, medianBlockSize),
    detail: blockSize === medianBlockSize ? t('witnessControl.aligned') : t('witnessControl.differsMedian')
  })

  const interest = numberOr(props.hbd_interest_rate)
  const medianInterest = numberOr(median.hbd_interest_rate)
  rows.push({
    key: 'hbd_interest_rate',
    label: t('witnessControl.hbdSavingsInterest'),
    value: (interest / 100).toFixed(2) + '%',
    median: (medianInterest / 100).toFixed(2) + '%',
    status: propsStatus(interest, medianInterest),
    detail: interest === medianInterest ? t('witnessControl.aligned') : t('witnessControl.differsMedian')
  })

  const budget = numberOr(props.account_subsidy_budget)
  const medianBudget = numberOr(median.account_subsidy_budget)
  rows.push({
    key: 'account_subsidy_budget',
    label: t('witnessControl.accountSubsidyBudget'),
    value: budget.toLocaleString('en-US'),
    median: medianBudget.toLocaleString('en-US'),
    status: propsStatus(budget, medianBudget),
    detail: budget === medianBudget ? t('witnessControl.aligned') : t('witnessControl.differsMedian')
  })

  const decay = numberOr(props.account_subsidy_decay)
  const medianDecay = numberOr(median.account_subsidy_decay)
  rows.push({
    key: 'account_subsidy_decay',
    label: t('witnessControl.accountSubsidyDecay'),
    value: decay.toLocaleString('en-US'),
    median: medianDecay.toLocaleString('en-US'),
    status: propsStatus(decay, medianDecay),
    detail: decay === medianDecay ? t('witnessControl.aligned') : t('witnessControl.differsMedian')
  })

  return {
    rows,
    allMatch: rows.every(row => row.status === 'match'),
    mismatchCount: rows.filter(row => row.status !== 'match').length
  }
}

/** Form fields from `get_witness_schedule.median_props`. */
export function formFromMedianProps (medianProps) {
  const props = medianProps || {}
  return {
    accountCreationFee: props.account_creation_fee || '3.000 HIVE',
    maximumBlockSize: numberOr(props.maximum_block_size, 65536),
    hbdInterestPercent: numberOr(props.hbd_interest_rate) / 100,
    subsidyBudget: numberOr(props.account_subsidy_budget),
    subsidyDecay: numberOr(props.account_subsidy_decay)
  }
}

function shortKey (key) {
  const value = String(key || '')
  return value.length > 18 ? value.slice(0, 8) + '…' + value.slice(-6) : value
}

function formatFormValue (key, value) {
  if (key === 'signingKey') return shortKey(value)
  if (key === 'maximumBlockSize') return Number(value).toLocaleString('en-US') + ' B'
  if (key === 'hbdInterestPercent') return Number(value).toFixed(2) + '%'
  if (key === 'subsidyBudget' || key === 'subsidyDecay') return Number(value).toLocaleString('en-US')
  return String(value ?? '')
}

const FORM_LABELS = {
  get url () { return t('witnessPublic.witnessUrl') },
  get signingKey () { return t('witnessSigningKeyDialog.publicKeyLabel') },
  get accountCreationFee () { return t('witnessControl.accountCreationFee') },
  get maximumBlockSize () { return t('witnessControl.maximumBlockSize') },
  get hbdInterestPercent () { return t('witnessControl.hbdSavingsInterest') },
  get subsidyBudget () { return t('witnessControl.accountSubsidyBudget') },
  get subsidyDecay () { return t('witnessControl.accountSubsidyDecay') }
}

/** Only the fields that will actually change, for the preview card. */
export function witnessFormDiff (form, initialForm) {
  const left = form || {}
  const right = initialForm || {}
  return Object.keys(FORM_LABELS)
    .filter(key => JSON.stringify(left[key]) !== JSON.stringify(right[key]))
    .map(key => ({
      key,
      label: FORM_LABELS[key],
      from: formatFormValue(key, right[key]),
      to: formatFormValue(key, left[key])
    }))
}

/** Public keys used by owner/active/posting/memo. */
export function accountPublicKeys (account) {
  const keys = []
  for (const permission of ['owner', 'active', 'posting']) {
    const authority = account?.[permission]
    const entries = Array.isArray(authority?.key_auths) ? authority.key_auths : []
    for (const entry of entries) {
      const key = Array.isArray(entry) ? entry[0] : entry?.key
      if (typeof key === 'string' && key && !keys.includes(key)) keys.push(key)
    }
  }
  const memo = String(account?.memo_key || '').trim()
  if (memo && !keys.includes(memo)) keys.push(memo)
  return keys
}

/** Other witnesses that publish the same block-signing key. */
export function signingKeyReuse (witnesses, key, owner) {
  const target = String(key || '').trim()
  const self = String(owner || '').trim().toLowerCase()
  if (!target || target === DISABLED_SIGNING_KEY) return []
  return (Array.isArray(witnesses) ? witnesses : [])
    .filter(witness => witness?.owner && witness.signing_key === target && String(witness.owner).toLowerCase() !== self)
    .map(witness => witness.owner)
}

/**
 * Descriptive key findings. These are signals, not proof of compromise.
 */
export function signingKeySafety ({ witness, account, witnesses } = {}) {
  const key = String(witness?.signing_key || '').trim()
  const findings = []
  if (!key || key === DISABLED_SIGNING_KEY) {
    findings.push({
      id: 'signing-disabled',
      severity: 'critical',
      label: t('witnessPublic.statusSigningDisabled'),
      detail: t('witnessControl.signingDisabledDetail'),
      icon: 'key_off'
    })
    return findings
  }

  const accountKeys = accountPublicKeys(account)
  if (accountKeys.includes(key)) {
    findings.push({
      id: 'account-key-reuse',
      severity: 'critical',
      label: t('witnessControl.signingKeyReused'),
      detail: t('witnessControl.signingKeyReusedDetail'),
      icon: 'no_encryption'
    })
  }

  const reusedBy = signingKeyReuse(witnesses, key, witness?.owner)
  if (reusedBy.length) {
    findings.push({
      id: 'witness-key-reuse',
      severity: 'critical',
      label: t('witnessControl.sharedWitnessKey'),
      detail: t('witnessControl.sharedWitnessKeyDetail', {
        accounts: reusedBy.map(name => '@' + name).join(', ')
      }),
      icon: 'warning'
    })
  }

  return findings
}

export function governanceExpiry (account, now = Date.now()) {
  const raw = account?.governance_vote_expiration_ts
  const parsed = Date.parse(String(raw || ''))
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return {
      available: false,
      expiresAt: null,
      daysLeft: null,
      expiring: false,
      label: t('witnessControl.noExpiryReported')
    }
  }
  const daysLeft = (parsed - Number(now)) / (24 * 60 * 60 * 1000)
  const expiring = daysLeft <= 30
  const days = Math.ceil(daysLeft)
  let label = t('witnessControl.expiresInDays', { count: days })
  if (daysLeft <= 0) label = t('blogVault.expired')
  return { available: true, expiresAt: parsed, daysLeft, expiring, label }
}

/**
 * Version state across running software, the schedule's majority version and
 * the hardfork version vote. A major/minor match is treated as aligned, the
 * same rule the witness directory uses.
 */
export function witnessVersionStatus ({ runningVersion, majorityVersion, hardforkVersion } = {}) {
  const consensus = majorityVersion || hardforkVersion || ''
  const aligned = versionMatches(runningVersion, consensus)
  const hardforkAligned = versionMatches(runningVersion, hardforkVersion)
  return {
    runningVersion: runningVersion || '',
    majorityVersion: majorityVersion || '',
    hardforkVersion: hardforkVersion || '',
    consensusVersion: consensus,
    aligned,
    hardforkAligned,
    label: aligned ? t('witnessControl.aligned') : t('witnessControl.versionBehind'),
    color: aligned ? 'green' : 'orange',
    detail: aligned
      ? t('witnessControl.versionMatchesDetail', {
          running: runningVersion || '?',
          consensus: consensus || '?'
        })
      : t('witnessControl.versionBehindDetail', {
          running: runningVersion || '?',
          consensus: consensus || '?'
        })
  }
}

function hourlyBuckets (events, now, hours = 24) {
  const buckets = []
  const end = Math.ceil(Number(now) / (60 * 60 * 1000))
  for (let index = hours - 1; index >= 0; index -= 1) {
    const hourStart = (end - index - 1) * 60 * 60 * 1000
    buckets.push({
      at: hourStart,
      count: 0,
      vests: 0
    })
  }
  const first = buckets[0]?.at || 0
  for (const event of events) {
    const index = Math.floor((event.at - first) / (60 * 60 * 1000))
    if (index >= 0 && index < buckets.length) {
      buckets[index].count += 1
      buckets[index].vests += event.vests
    }
  }
  return buckets
}

/**
 * Live signing state plus recent producer rewards and schedule position.
 *
 * `scheduled` should be true only when the witness is in the active signing
 * set. A backup witness can have an old `last_confirmed_block_num` without
 * having missed a slot.
 */
export function witnessProductionSummary ({
  witness = null,
  globalProps = null,
  schedule = null,
  rewards = [],
  now = Date.now(),
  scheduled = null
} = {}) {
  const head = parseAmount(globalProps?.head_block_number)
  const lastConfirmed = Number(witness?.last_confirmed_block_num) || 0
  const gap = head > 0 && lastConfirmed > 0 ? Math.max(0, head - lastConfirmed) : 0
  const disabled = witness?.signing_key === DISABLED_SIGNING_KEY
  const isScheduled = scheduled === null
    ? (witness?.signing_key && witness.signing_key !== DISABLED_SIGNING_KEY)
    : Boolean(scheduled)

  const events = producerRewardEvents(rewards)
  const dayAgo = Number(now) - 24 * 60 * 60 * 1000
  const recentEvents = events.filter(event => event.at >= dayAgo)
  const observedHours = Math.max(1, Math.min(24, (Number(now) - (recentEvents[0]?.at || Number(now) - 60 * 60 * 1000)) / (60 * 60 * 1000)))
  const recentVests = recentEvents.reduce((sum, event) => sum + event.vests, 0)
  const recentHp = vestsToHp(recentVests, globalProps)
  const lastReward = events[events.length - 1] || null

  const shuffled = (Array.isArray(schedule?.current_shuffled_witnesses)
    ? schedule.current_shuffled_witnesses
    : []).map(name => String(name || '').trim())
  const owner = String(witness?.owner || '').trim().toLowerCase()
  const scheduleIndex = shuffled.findIndex(name => name.toLowerCase() === owner)
  const nextShuffle = Number(schedule?.next_shuffle_block_num) || 0
  const roundSize = Number(schedule?.num_scheduled_witnesses) || 21

  let status = { key: 'signing', label: t('witnessPublic.signing'), color: 'green' }
  if (disabled) status = { key: 'disabled', label: t('witnessPublic.signingDisabled'), color: 'negative' }
  else if (isScheduled === false) status = { key: 'standby', label: t('witnessControl.notScheduled'), color: 'grey' }
  else if (gap > 60) status = { key: 'missed', label: t('witnessControl.missedSlot'), color: 'orange' }

  return {
    head,
    lastConfirmed,
    lastConfirmedLabel: lastConfirmed ? lastConfirmed.toLocaleString('en-US') : '—',
    gap,
    gapLabel: gap
      ? t('witnessControl.blocksBehindHead', { count: gap, gap: gap.toLocaleString('en-US') })
      : t('witnessControl.atHead'),
    disabled,
    scheduled: isScheduled,
    status,
    currentProducer: String(globalProps?.current_witness || ''),
    nextShuffleIn: nextShuffle > head && head > 0 ? nextShuffle - head : 0,
    roundSize,
    roundProgress: roundSize > 0 && head > 0 ? (head % roundSize) / roundSize : 0,
    schedulePosition: scheduleIndex >= 0 ? scheduleIndex + 1 : null,
    inSchedule: scheduleIndex >= 0,
    scheduleSize: shuffled.length,
    rewardCount24h: recentEvents.length,
    rewardHp24h: recentHp,
    rewardsPerHour: recentEvents.length / observedHours,
    hpPerHour: recentHp / observedHours,
    lastRewardAt: lastReward?.at || 0,
    lastRewardLabel: lastReward ? relativeTime(lastReward.at, now) : t('recipesPage.never'),
    recentSignings: events.slice(-8).reverse().map(event => ({
      ...event,
      label: event.timestamp ? relativeTime(event.timestamp, now) : ''
    })),
    hourly: hourlyBuckets(events, now, 24),
    updatedAt: Number(now)
  }
}

/**
 * Actionable alerts, highest severity first. Each alert carries an optional
 * `action` keyword the page can map to a button.
 */
export function witnessAlerts ({
  witness = null,
  schedule = null,
  rankInfo = null,
  rankAvailable = true,
  feed = null,
  rc = null,
  keyFindings = [],
  governance = null,
  production = null,
  hardforkVersion = '',
  now = Date.now(),
  feedTargetHours = 24
} = {}) {
  if (!witness) return []
  const alerts = []
  const add = (alert) => alerts.push(alert)

  for (const finding of Array.isArray(keyFindings) ? keyFindings : []) {
    add({
      id: finding.id,
      severity: finding.severity || 'warning',
      label: finding.label,
      detail: finding.detail,
      icon: finding.icon || 'warning',
      action: 'security'
    })
  }

  const feedRate = feed?.rate || witnessFeedRate(witness)
  if (!feedRate) {
    add({
      id: 'feed-missing',
      severity: 'warning',
      label: t('witnessControl.noPriceFeed'),
      detail: t('witnessControl.noPriceFeedDetail'),
      icon: 'price_change',
      action: 'feed'
    })
  } else if (feed?.ageHours !== null && feed?.ageHours !== undefined && feed.ageHours > feedTargetHours) {
    add({
      id: 'feed-due',
      severity: feed.ageHours > 48 ? 'critical' : 'warning',
      label: t('witnessControl.priceFeedDue'),
      detail: t('witnessControl.priceFeedDueDetail', {
        count: feedTargetHours,
        when: relativeTime(feed.updatedAt, now),
        hours: feedTargetHours
      }),
      icon: 'schedule',
      action: 'feed'
    })
  }

  if (feed?.deviationPercent !== null && feed?.deviationPercent !== undefined && Math.abs(feed.deviationPercent) > 5) {
    add({
      id: 'feed-deviation',
      severity: 'warning',
      label: t('witnessControl.feedOffMedian'),
      detail: t('witnessControl.feedOffMedianDetail', { deviation: feed.deviationLabel }),
      icon: 'price_change',
      action: 'feed'
    })
  }

  if (production?.status?.key === 'missed') {
    add({
      id: 'missed-slot',
      severity: 'warning',
      label: t('witnessControl.missedSigningSlot'),
      detail: t('witnessControl.missedSigningSlotDetail', {
        count: production.gap,
        gap: production.gap.toLocaleString('en-US')
      }),
      icon: 'block',
      action: 'production'
    })
  }

  const version = witnessVersionStatus({
    runningVersion: witness.running_version,
    majorityVersion: schedule?.majority_version || hardforkVersion,
    hardforkVersion
  })
  if (!version.aligned) {
    add({
      id: 'version-mismatch',
      severity: 'warning',
      label: t('witnessControl.versionBehind'),
      detail: version.detail,
      icon: 'system_update',
      action: 'operations'
    })
  }

  if (rankAvailable === false) {
    add({
      id: 'rank-unavailable',
      severity: 'info',
      label: t('witnessControl.rankUnavailable'),
      detail: t('witnessControl.rankUnavailableDetail'),
      icon: 'leaderboard',
      action: 'rank'
    })
  }

  if (rankInfo?.found) {
    if (!rankInfo.inTopTwenty) {
      add({
        id: 'outside-top-20',
        severity: 'warning',
        label: t('witnessControl.outsideElectedSet'),
        detail: rankInfo.gapHp > 0
          ? t('witnessControl.outsideElectedDetail', {
              gap: Math.round(rankInfo.gapHp).toLocaleString('en-US')
            })
          : t('witnessControl.outsideElectedNoGap'),
        icon: 'trending_up',
        action: 'rank'
      })
    } else if (rankInfo.bufferHp < 1000000) {
      add({
        id: 'thin-rank-buffer',
        severity: 'info',
        label: t('witnessControl.thinRankBuffer'),
        detail: t('witnessControl.thinRankBufferDetail', {
          buffer: Math.round(rankInfo.bufferHp).toLocaleString('en-US')
        }),
        icon: 'trending_down',
        action: 'rank'
      })
    }
  }

  if (governance?.expiring) {
    add({
      id: 'governance-expiry',
      severity: governance.daysLeft <= 0 ? 'warning' : 'info',
      label: t('witnessControl.governanceVotesExpiring'),
      detail: t('witnessControl.governanceVotesExpiringDetail', { status: governance.label }),
      icon: 'how_to_vote',
      action: 'governance'
    })
  }

  if (rc && rc.feedAffordable !== null && rc.feedAffordable < 1) {
    add({
      id: 'low-rc',
      severity: 'warning',
      label: t('witnessControl.lowResourceCredits'),
      detail: t('witnessControl.lowResourceCreditsDetail'),
      icon: 'bolt',
      action: 'security'
    })
  }

  const seen = new Set()
  return alerts
    .filter(alert => {
      if (seen.has(alert.id)) return false
      seen.add(alert.id)
      return true
    })
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9))
}

export { feedDeviationPercent, ageHours, SCHEDULED_WITNESSES }
