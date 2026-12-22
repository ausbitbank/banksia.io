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
        operation: { available: false, count: 0, items: [], reason: 'Not signed in.' }
      },
      proposals: {
        available: false,
        votedIds: [],
        activeIds: [],
        dormantIds: [],
        operation: { available: false, count: 0, item: null, ids: [], reason: 'Not signed in.' },
        reason: 'Not signed in'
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
    ? { available: false, count: witnessNames.length, items: [], reason: 'Votes are controlled by proxy @' + proxy + '.' }
    : witnessNames.length
      ? { available: true, count: witnessItems.length, items: witnessItems, reason: '' }
      : { available: false, count: 0, items: [], reason: 'No witness votes to renew.' }

  let proposalOperation
  if (proxy) {
    proposalOperation = { available: false, count: activeIds.length, item: null, ids: activeIds, reason: 'Votes are controlled by proxy @' + proxy + '.' }
  } else if (!proposalsAvailable) {
    proposalOperation = { available: false, count: 0, item: null, ids: [], reason: 'Proposal ballots are still loading or unavailable.' }
  } else if (!activeIds.length) {
    proposalOperation = { available: false, count: 0, item: null, ids: [], reason: 'No active proposal votes to renew.' }
  } else {
    proposalOperation = { available: true, count: activeIds.length, item: proposalItem, ids: activeIds, reason: '' }
  }

  const warnings = []
  if (state === 'expired') {
    warnings.push({
      id: 'expired',
      severity: 'critical',
      message: 'Your governance votes have expired. Hive clears witness and proposal votes after a year without a governance action; renew each ballot you still want active.'
    })
  } else if (state === 'expiring') {
    warnings.push({
      id: 'expiring',
      severity: daysLeft !== null && daysLeft <= 7 ? 'warning' : 'info',
      message: 'Your governance votes expire in ' + daysLeft + (daysLeft === 1 ? ' day' : ' days') + '. Renew before ' + (expiresAt ? new Date(expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : 'expiry') + ' to avoid losing them.'
    })
  }
  if (proxy) {
    warnings.push({
      id: 'proxy',
      severity: 'info',
      message: 'Proxy @' + proxy + ' controls your witness and proposal votes. Direct ballot renewals are disabled until you clear the proxy; renew through your proxy.'
    })
  }
  if (dormantIds.length > 0) {
    warnings.push({
      id: 'dormant-proposals',
      severity: 'info',
      message: dormantIds.length + ' of your proposal votes are on expired or missing proposals; they cannot be refreshed.'
    })
  }
  if (!proposalsAvailable && votedIds.length > 0) {
    warnings.push({
      id: 'proposals-unavailable',
      severity: 'info',
      message: 'Proposal ballots are not loaded yet, so proposal renewal availability is unknown.'
    })
  }

  const copy = {
    title: state === 'expired'
      ? 'Renew your governance votes'
      : state === 'expiring'
        ? 'Governance votes expire in ' + daysLeft + (daysLeft === 1 ? ' day' : ' days')
        : expiresAt && expiry.available
          ? 'Governance votes tracked'
          : 'Governance renewal',
    proxyNotice: proxy
      ? 'Proxy @' + proxy + ' votes on your behalf. Clear the proxy on the witness directory before renewing direct ballots.'
      : '',
    witnessSummary: proxy
      ? 'Witness ballot is managed by proxy @' + proxy + '.'
      : witnessNames.length
        ? witnessNames.length + ' witness vote' + (witnessNames.length === 1 ? '' : 's') + ' recorded for this account.'
        : 'No witness votes are recorded for this account.',
    proposalSummary: !proposalsAvailable
      ? 'Proposal ballot unavailable.'
      : proxy
        ? 'Proposal ballot is managed by proxy @' + proxy + '.'
        : activeIds.length
          ? activeIds.length + ' active proposal vote' + (activeIds.length === 1 ? '' : 's') + ' can be refreshed in one operation.'
          : 'No active proposal votes are recorded for this account.'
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
    'SUMMARY:' + icsEscape('Hive governance votes expire for @' + name),
    'DESCRIPTION:' + icsEscape('Hive clears witness and proposal votes after a year without a governance action. Renew before this time: /witnesses and /proposals.'),
    'BEGIN:VALARM',
    'TRIGGER:-P' + Math.max(1, Math.round(reminderMs / DAY_MS)) + 'D',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + icsEscape('Renew Hive governance votes for @' + name),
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
      'SUMMARY:' + icsEscape('Renew Hive governance votes for @' + name + ' soon'),
      'DESCRIPTION:' + icsEscape('Your Hive governance votes expire on ' + new Date(expiresAt).toISOString() + '. Review witness and DHF proposal ballots locally; nothing is broadcast automatically.'),
      'END:VEVENT'
    )
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
