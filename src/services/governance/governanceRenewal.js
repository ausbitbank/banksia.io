// Renewal read model for witness and DHF proposal governance ballots.
//
// Hive clears governance votes after a year without a governance action. This
// module turns the account record and currently approved proposals into an
// explicit renewal sheet: what is expiring, what a renewal would queue, and a
// local calendar reminder. It never queues or broadcasts anything itself.

import { governanceVoteExpiry } from './governance'
import { governanceVoteReminder, GOVERNANCE_VOTE_REMINDER_DAYS } from './governanceVoteReminder'
import { proposalPhase, proposalVotesRefreshQueueItem } from '../proposals'
import { witnessVoteQueueItem } from '../witness/witnesses'
import { t } from '../../i18n'

const DAY_MS = 24 * 60 * 60 * 1000

function accountName (account) {
  const name = typeof account === 'string' ? account : account?.name
  return String(name || '').trim().replace(/^@/, '').toLowerCase()
}

function normalizeNames (list) {
  const seen = new Set()
  const result = []
  for (const item of Array.isArray(list) ? list : []) {
    const name = String(item || '').trim().toLowerCase()
    if (!name || seen.has(name)) continue
    seen.add(name)
    result.push(name)
  }
  return result
}

function normalizeIds (ids) {
  const source = ids instanceof Set ? [...ids] : (Array.isArray(ids) ? ids : [])
  return [...new Set(source.map(Number).filter(Number.isInteger))]
}

function utcStamp (timestamp) {
  const date = new Date(timestamp)
  const pad = value => String(value).padStart(2, '0')
  return date.getUTCFullYear() + pad(date.getUTCMonth() + 1) + pad(date.getUTCDate()) +
    'T' + pad(date.getUTCHours()) + pad(date.getUTCMinutes()) + pad(date.getUTCSeconds()) + 'Z'
}

function icsEscape (value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

/**
 * Summarise both ballots and the explicit operations that would renew them.
 *
 * When `proposals` is null (not loaded yet) the proposal side is reported as
 * unavailable rather than assumed empty. A proxy owns the account's votes, so
 * direct renewal operations are disabled with an explanation.
 */
export function renewalStatus ({
  account = null,
  proposals = null,
  votedProposalIds = null,
  now = Date.now(),
  storage = null
} = {}) {
  const name = accountName(account)
  const time = Number(now)
  const currentTime = Number.isFinite(time) ? time : Date.now()
  if (!name) {
    return {
      account: '',
      available: false,
      state: 'none',
      daysLeft: null,
      expiresAt: null,
      expiryKnown: false,
      proxy: '',
      witness: {
        names: [],
        count: 0,
        operation: { available: false, count: 0, items: [], reason: t('governanceRenewal.notSignedIn') }
      },
      proposals: {
        available: false,
        votedIds: [],
        activeIds: [],
        dormantIds: [],
        operation: { available: false, count: 0, item: null, ids: [], reason: t('governanceRenewal.notSignedIn') },
        reason: t('governanceRenewal.notSignedInPlain')
      },
      warnings: [],
      copy: null,
      hasBallots: false
    }
  }

  const proxy = String(account?.proxy || '').trim().toLowerCase()
  const reminder = governanceVoteReminder(account, { now: currentTime, storage })
  const expiry = governanceVoteExpiry(account, currentTime)
  const expiresAt = reminder.expiresAt ?? expiry.expiresAt ?? null
  const state = reminder.state || 'none'
  const daysLeft = state === 'none' ? null : reminder.daysLeft
  const witnessNames = normalizeNames(account?.witness_votes)
  const votedIds = normalizeIds(votedProposalIds)
  const proposalList = Array.isArray(proposals) ? proposals : null
  const proposalsAvailable = proposalList !== null
  const byId = new Map((proposalList || []).map(proposal => [Number(proposal?.id), proposal]))
  const activeIds = []
  const dormantIds = []
  for (const id of votedIds) {
    const proposal = byId.get(id)
    if (!proposal) {
      dormantIds.push(id)
      continue
    }
    if (proposalPhase(proposal, new Date(currentTime)) === 'active') activeIds.push(id)
    else dormantIds.push(id)
  }

  const witnessItems = proxy
    ? []
    : witnessNames.map(owner => witnessVoteQueueItem(name, owner, true))
  const proposalItem = proxy ? null : proposalVotesRefreshQueueItem(name, activeIds)

  const witnessOperation = proxy
    ? { available: false, count: witnessNames.length, items: [], reason: t('governanceRenewal.proxyControlled', { proxy }) }
    : witnessNames.length
      ? { available: true, count: witnessItems.length, items: witnessItems, reason: '' }
      : { available: false, count: 0, items: [], reason: t('governanceRenewal.noWitnessVotes') }

  let proposalOperation
  if (proxy) {
    proposalOperation = { available: false, count: activeIds.length, item: null, ids: activeIds, reason: t('governanceRenewal.proxyControlled', { proxy }) }
  } else if (!proposalsAvailable) {
    proposalOperation = { available: false, count: 0, item: null, ids: [], reason: t('governanceRenewal.proposalsUnavailable') }
  } else if (!activeIds.length) {
    proposalOperation = { available: false, count: 0, item: null, ids: [], reason: t('governanceRenewal.noActiveProposalVotes') }
  } else {
    proposalOperation = { available: true, count: activeIds.length, item: proposalItem, ids: activeIds, reason: '' }
  }

  const warnings = []
  if (state === 'expired') {
    warnings.push({
      id: 'expired',
      severity: 'critical',
      message: t('governanceRenewal.warning.expired')
    })
  } else if (state === 'expiring') {
    warnings.push({
      id: 'expiring',
      severity: daysLeft !== null && daysLeft <= 7 ? 'warning' : 'info',
      message: t('governanceRenewal.warning.expiring', {
        count: daysLeft,
        date: expiresAt
          ? new Date(expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
          : t('governanceRenewal.expiryFallback')
      })
    })
  }
  if (proxy) {
    warnings.push({
      id: 'proxy',
      severity: 'info',
      message: t('governanceRenewal.warning.proxy', { proxy })
    })
  }
  if (dormantIds.length > 0) {
    warnings.push({
      id: 'dormant-proposals',
      severity: 'info',
      message: t('governanceRenewal.warning.dormant', { count: dormantIds.length })
    })
  }
  if (!proposalsAvailable && votedIds.length > 0) {
    warnings.push({
      id: 'proposals-unavailable',
      severity: 'info',
      message: t('governanceRenewal.warning.proposalsUnavailable')
    })
  }

  const copy = {
    title: state === 'expired'
      ? t('governanceRenewal.copy.titleExpired')
      : state === 'expiring'
        ? t('governanceRenewal.copy.titleExpiring', { count: daysLeft })
        : expiresAt && expiry.available
          ? t('governanceRenewal.copy.titleTracked')
          : t('governanceRenewal.copy.titleDefault'),
    proxyNotice: proxy
      ? t('governanceRenewal.copy.proxyNotice', { proxy })
      : '',
    witnessSummary: proxy
      ? t('governanceRenewal.copy.witnessProxy', { proxy })
      : witnessNames.length
        ? t('governanceRenewal.copy.witnessCount', { count: witnessNames.length })
        : t('governanceRenewal.copy.witnessNone'),
    proposalSummary: !proposalsAvailable
      ? t('governanceRenewal.copy.proposalUnavailable')
      : proxy
        ? t('governanceRenewal.copy.proposalProxy', { proxy })
        : activeIds.length
          ? t('governanceRenewal.copy.proposalCount', { count: activeIds.length })
          : t('governanceRenewal.copy.proposalNone')
  }

  return {
    account: name,
    available: true,
    state,
    daysLeft,
    expiresAt,
    expiryKnown: expiresAt !== null,
    proxy,
    witness: { names: witnessNames, count: witnessNames.length, operation: witnessOperation },
    proposals: {
      available: proposalsAvailable,
      votedIds,
      activeIds,
      dormantIds,
      operation: proposalOperation,
      reason: proposalOperation.reason
    },
    warnings,
    copy,
    hasBallots: Boolean(proxy || witnessNames.length || activeIds.length)
  }
}

export function renewalIcsFileName (account) {
  const name = accountName(account) || 'account'
  return 'hive-governance-renewal-' + name + '.ics'
}

/**
 * Build a local calendar file for the account's governance expiry and an early
 * warning. Returns an empty string when no real expiry is known.
 */
export function buildRenewalIcs (status, { now = Date.now(), reminderDays = GOVERNANCE_VOTE_REMINDER_DAYS } = {}) {
  const expiresAt = Number(status?.expiresAt)
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) return ''
  const name = accountName(status?.account) || 'account'
  const stamp = utcStamp(Number.isFinite(Number(now)) ? Number(now) : Date.now())
  const reminderMs = Math.max(1, Number(reminderDays) || GOVERNANCE_VOTE_REMINDER_DAYS) * DAY_MS
  const remindAt = expiresAt - reminderMs
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Banksia//Hive Governance Renewal//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:governance-expiry-' + name + '-' + expiresAt + '@banksia.io',
    'DTSTAMP:' + stamp,
    'DTSTART:' + utcStamp(expiresAt),
    'DTEND:' + utcStamp(expiresAt + 60 * 60 * 1000),
    'SUMMARY:' + icsEscape(t('governanceRenewal.ics.summaryExpiry', { account: name })),
    'DESCRIPTION:' + icsEscape(t('governanceRenewal.ics.descriptionExpiry')),
    'BEGIN:VALARM',
    'TRIGGER:-P' + Math.max(1, Math.round(reminderMs / DAY_MS)) + 'D',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + icsEscape(t('governanceRenewal.ics.summaryReminder', { account: name })),
    'END:VALARM',
    'END:VEVENT'
  ]
  if (remindAt > 0) {
    lines.push(
      'BEGIN:VEVENT',
      'UID:governance-reminder-' + name + '-' + remindAt + '@banksia.io',
      'DTSTAMP:' + stamp,
      'DTSTART:' + utcStamp(remindAt),
      'DTEND:' + utcStamp(remindAt + 60 * 60 * 1000),
      'SUMMARY:' + icsEscape(t('governanceRenewal.ics.summarySoon', { account: name })),
      'DESCRIPTION:' + icsEscape(t('governanceRenewal.ics.descriptionReminder', {
        date: new Date(expiresAt).toISOString()
      })),
      'END:VEVENT'
    )
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
