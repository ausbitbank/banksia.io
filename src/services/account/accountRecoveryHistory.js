// Account recovery timeline, authority and window helpers.

import { makeBitMaskFilter, operations } from '../hive/hiveOperations'
import { normalizeAuthority } from '../authority'
import { t } from '../../i18n'

export const DAY_MS = 24 * 60 * 60 * 1000
export const HOUR_MS = 60 * 60 * 1000
export const OWNER_RECOVERY_WINDOW_DAYS = 30
export const RECOVERY_REQUEST_WINDOW_HOURS = 24
export const RECOVERY_WINDOW_MS = OWNER_RECOVERY_WINDOW_DAYS * DAY_MS
export const RECOVERY_REQUEST_MS = RECOVERY_REQUEST_WINDOW_HOURS * HOUR_MS

export const AUTHORITY_FIELDS = ['owner', 'active', 'posting']

/**
 * Operations the recovery audit asks the history API for. Virtual operations
 * are included where they make an authority change easier to explain.
 */
export const RECOVERY_OPERATION_IDS = [
  operations.account_update,
  operations.witness_update,
  operations.request_account_recovery,
  operations.recover_account,
  operations.change_recovery_account,
  operations.decline_voting_rights,
  operations.set_withdraw_vesting_route,
  operations.account_update2,
  operations.changed_recovery_account,
  operations.account_created,
  operations.declined_voting_rights
]

export const RECOVERY_HISTORY_FILTER = makeBitMaskFilter(RECOVERY_OPERATION_IDS)

export const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 }
const PERMISSION_LABEL = {
  get owner () { return t('accountRecoveryHistory.permission.owner') },
  get active () { return t('accountRecoveryHistory.permission.active') },
  get posting () { return t('accountRecoveryHistory.permission.posting') }
}

export function normalizeAccountName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

/** Parse a Hive timestamp. The epoch sentinel means "never". */
export function parseChainTime (value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null
  let text = String(value).trim()
  if (!text) return null
  if (!/[zZ]|[+-]\d\d:?\d\d$/.test(text)) text += 'Z'
  const parsed = Date.parse(text)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

export function authorityMembers (authority) {
  const normalized = normalizeAuthority(authority)
  return normalized.keys.length + normalized.accounts.length
}

export function describeAuthority (authority) {
  const normalized = normalizeAuthority(authority)
  if (!normalized.keys.length && !normalized.accounts.length) {
    return {
      summary: t('accountRecoveryHistory.describe.empty'),
      details: [],
      normalized
    }
  }
  const details = [
    ...normalized.keys.map(entry => t('accountRecoveryHistory.describe.keyDetail', {
      key: shortKey(entry.key),
      weight: entry.weight
    })),
    ...normalized.accounts.map(entry => t('accountRecoveryHistory.describe.accountDetail', {
      account: entry.account,
      weight: entry.weight
    }))
  ]
  const summary = t('accountRecoveryHistory.describe.summary', {
    keys: t('accountRecoveryHistory.describe.keys', { count: normalized.keys.length }),
    accounts: t('accountRecoveryHistory.describe.accounts', { count: normalized.accounts.length }),
    threshold: normalized.weight_threshold
  })
  return { summary, details, normalized }
}

export function shortKey (key, head = 10, tail = 6) {
  const value = String(key || '')
  if (value.length <= head + tail + 3) return value
  return value.slice(0, head) + '…' + value.slice(-tail)
}

export function normalizeHistoryRows (rows) {
  const list = Array.isArray(rows) ? rows : []
  return list
    .filter(row => Array.isArray(row) && row[1] && Array.isArray(row[1].op))
    .map(row => ({
      index: Number(row[0]),
      timestamp: row[1].timestamp || '',
      timestampMs: parseChainTime(row[1].timestamp),
      trxId: row[1].trx_id || '',
      op: row[1].op,
      name: String(row[1].op[0] || ''),
      data: row[1].op[1] && typeof row[1].op[1] === 'object' ? row[1].op[1] : {},
      virtual: Boolean(row[1].virtual_op)
    }))
}

function authorityFieldDetails (field, authority) {
  const described = describeAuthority(authority)
  return described.details.map(line => t('accountRecoveryHistory.permissionLine', {
    permission: PERMISSION_LABEL[field],
    line
  }))
}

function authorityEvent (row, account) {
  const name = row.name
  const data = row.data
  const nameMatches = value => normalizeAccountName(value) === account

  if (name === 'account_update' || name === 'account_update2') {
    const fields = AUTHORITY_FIELDS.filter(field => data[field] && typeof data[field] === 'object')
    const memoChanged = typeof data.memo_key === 'string' && data.memo_key.trim() !== ''
    if (!fields.length && !memoChanged) return null
    const labels = fields.map(field => PERMISSION_LABEL[field])
    if (memoChanged) labels.push(t('accountRecoveryHistory.authority.memoKey'))
    const details = fields.flatMap(field => authorityFieldDetails(field, data[field]))
    if (memoChanged) {
      details.push(t('accountRecoveryHistory.authority.memoKeyDetail', {
        key: shortKey(data.memo_key)
      }))
    }
    const authority = fields.includes('owner') ? data.owner : null
    return {
      kind: 'authority',
      fields: memoChanged ? [...fields, 'memo_key'] : fields,
      summary: t('accountRecoveryHistory.authority.changed', {
        labels: labels.join(t('accountRecoveryHistory.listAnd'))
      }),
      details,
      authority
    }
  }

  if (name === 'change_recovery_account' && (nameMatches(data.account_to_recover) || nameMatches(data.new_recovery_account))) {
    return {
      kind: 'recovery-account-change',
      fields: [],
      summary: t('accountRecoveryHistory.recoveryChange.requested'),
      details: [t('accountRecoveryHistory.recoveryChange.newAccount', {
        account: normalizeAccountName(data.new_recovery_account)
      })]
    }
  }

  if (name === 'changed_recovery_account' && (nameMatches(data.account) || nameMatches(data.account_to_recover))) {
    const next = data.new_recovery_account || data.recovery_account || ''
    return {
      kind: 'recovery-account',
      fields: [],
      summary: t('accountRecoveryHistory.recoveryChange.changed'),
      details: next
        ? [t('accountRecoveryHistory.recoveryChange.effective', {
          account: normalizeAccountName(next)
        })]
        : []
    }
  }

  if (name === 'request_account_recovery' && (nameMatches(data.account_to_recover) || nameMatches(data.recovery_account))) {
    return {
      kind: 'recovery-request',
      fields: [],
      summary: nameMatches(data.account_to_recover)
        ? t('accountRecoveryHistory.recoveryRequest.by', {
          account: normalizeAccountName(data.recovery_account)
        })
        : t('accountRecoveryHistory.recoveryRequest.for', {
          account: normalizeAccountName(data.account_to_recover)
        }),
      details: [t('accountRecoveryHistory.newOwnerAuthority', {
        summary: describeAuthority(data.new_owner_authority).summary
      })]
    }
  }

  if (name === 'recover_account' && nameMatches(data.account_to_recover)) {
    return {
      kind: 'recovered',
      fields: [],
      summary: t('accountRecoveryHistory.recovered'),
      details: [t('accountRecoveryHistory.newOwnerAuthority', {
        summary: describeAuthority(data.new_owner_authority).summary
      })]
    }
  }

  if (name === 'set_withdraw_vesting_route' && nameMatches(data.from_account)) {
    const percent = Math.max(0, Number(data.percent) || 0)
    const destination = normalizeAccountName(data.to_account)
    return {
      kind: percent > 0 ? 'withdraw-route' : 'withdraw-route-removed',
      fields: [],
      summary: percent > 0
        ? t('accountRecoveryHistory.withdrawRoute.changed')
        : t('accountRecoveryHistory.withdrawRoute.removed'),
      details: [
        percent > 0
          ? (data.auto_vest
            ? t('accountRecoveryHistory.withdrawRoute.segmentVest', {
              percent: percent / 100,
              account: destination
            })
            : t('accountRecoveryHistory.withdrawRoute.segment', {
              percent: percent / 100,
              account: destination
            }))
          : t('accountRecoveryHistory.withdrawRoute.removedDetail', { account: destination })
      ]
    }
  }

  if (name === 'account_created' && nameMatches(data.new_account_name)) {
    return {
      kind: 'created',
      fields: [],
      summary: t('claimStatus.statusCreated'),
      details: data.creator
        ? [t('accountRecoveryHistory.createdBy', {
          account: normalizeAccountName(data.creator)
        })]
        : []
    }
  }

  if (name === 'witness_update' && nameMatches(data.owner)) {
    return {
      kind: 'witness',
      fields: [],
      summary: t('accountRecoveryHistory.witness.updated'),
      details: [t('accountRecoveryHistory.witness.newKey', {
        key: shortKey(data.block_signing_key)
      })],
      signingKey: String(data.block_signing_key || '')
    }
  }

  if (name === 'decline_voting_rights' && nameMatches(data.account)) {
    return {
      kind: 'voting-rights',
      fields: [],
      summary: t('accountRecoveryHistory.votingRights.requested'),
      details: [t('accountRecoveryHistory.votingRights.irreversible')]
    }
  }

  if (name === 'declined_voting_rights' && nameMatches(data.account)) {
    return {
      kind: 'voting-rights',
      fields: [],
      summary: t('accountRecoveryHistory.votingRights.declined'),
      details: []
    }
  }

  return null
}

/**
 * Build a human-readable authority timeline from `get_account_history` rows.
 * Newest events are first. Rows with no authority or recovery meaning return
 * null so metadata-only account updates never look like a key change.
 */
export function summariseAuthorityHistory (rows, { account = '', now = Date.now(), limit = 50 } = {}) {
  const name = normalizeAccountName(account)
  if (!name) return []
  const cutoff = Number(now) || Date.now()
  const events = []
  for (const row of normalizeHistoryRows(rows)) {
    if (!row.timestampMs || row.timestampMs > cutoff + 5 * 60 * 1000) continue
    const event = authorityEvent(row, name)
    if (!event) continue
    events.push({
      id: (row.trxId || String(row.index)) + ':' + row.index,
      txId: row.trxId,
      index: row.index,
      timestamp: row.timestamp,
      timestampMs: row.timestampMs,
      virtual: row.virtual,
      ...event
    })
  }

  // Consecutive witness updates often republish properties or the price feed
  // with the same signing key. Collapse those, then cap the witness events so a
  // busy witness does not bury account-authority and recovery changes.
  const ascending = [...events].sort((a, b) => a.timestampMs - b.timestampMs || a.index - b.index)
  const deduped = []
  let lastWitnessKey = null
  for (const event of ascending) {
    if (event.kind === 'witness') {
      const key = String(event.signingKey || '')
      if (key && key === lastWitnessKey) continue
      lastWitnessKey = key
    }
    deduped.push(event)
  }

  const newestFirst = deduped.sort((a, b) => b.timestampMs - a.timestampMs || b.index - a.index)
  const witnessEvents = newestFirst.filter(event => event.kind === 'witness').slice(0, 6)
  const otherEvents = newestFirst.filter(event => event.kind !== 'witness')
  return [...otherEvents, ...witnessEvents]
    .sort((a, b) => b.timestampMs - a.timestampMs || b.index - a.index)
    .slice(0, Math.max(0, Number(limit) || 50))
}

export function normalizeOwnerHistory (ownerHistory) {
  const rows = Array.isArray(ownerHistory) ? ownerHistory : []
  return rows
    .map(row => {
      const lastValidMs = parseChainTime(row?.last_valid_time)
      if (!lastValidMs) return null
      return {
        id: row.id || (normalizeAccountName(row.account) + ':' + lastValidMs),
        account: normalizeAccountName(row.account),
        previousOwnerAuthority: row.previous_owner_authority || null,
        lastValidTime: row.last_valid_time,
        lastValidMs,
        expiresAt: lastValidMs + RECOVERY_WINDOW_MS,
        daysLeft: Math.max(0, (lastValidMs + RECOVERY_WINDOW_MS - Date.now()) / DAY_MS),
        eligible: Date.now() < lastValidMs + RECOVERY_WINDOW_MS
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.lastValidMs - a.lastValidMs)
}

/**
 * Describe the current recovery window.
 *
 * Hive keeps a previous owner authority for 30 days after it is replaced. The
 * window is useful only when the account still has that authority in
 * `get_owner_history`; a recent `last_owner_update` without an entry means the
 * chain, or the node, cannot offer a recent owner key.
 */
export function recoveryWindow ({ account = null, ownerHistory = [], now = Date.now() } = {}) {
  const at = Number(now) || Date.now()
  const entries = normalizeOwnerHistory(ownerHistory).map(entry => ({
    ...entry,
    daysLeft: Math.max(0, (entry.lastValidMs + RECOVERY_WINDOW_MS - at) / DAY_MS),
    eligible: at < entry.lastValidMs + RECOVERY_WINDOW_MS
  }))
  const ownerUpdateMs = parseChainTime(account?.last_owner_update)
  const previousOwnerUpdateMs = parseChainTime(account?.previous_owner_update)
  const changedRecently = ownerUpdateMs !== null && at - ownerUpdateMs <= RECOVERY_WINDOW_MS
  const eligible = entries.filter(entry => entry.eligible)
  const newest = eligible[0] || entries[0] || null
  const windowClosesAt = newest ? newest.lastValidMs + RECOVERY_WINDOW_MS : null
  const daysLeft = windowClosesAt === null ? null : Math.max(0, (windowClosesAt - at) / DAY_MS)

  let status = 'no-owner-change'
  if (changedRecently && eligible.length) status = 'window-open'
  else if (changedRecently) status = 'window-missing'
  else if (entries.length) status = 'history-available'

  return {
    entries,
    eligible,
    newest,
    ownerUpdateMs,
    previousOwnerUpdateMs,
    changedRecently,
    windowClosesAt,
    daysLeft,
    status
  }
}

export function normalizeRecoveryRequest (request, { now = Date.now() } = {}) {
  if (!request || typeof request !== 'object') return null
  const expiresMs = parseChainTime(request.expires)
  const at = Number(now) || Date.now()
  return {
    id: request.id || '',
    account: normalizeAccountName(request.account_to_recover),
    newOwnerAuthority: request.new_owner_authority || null,
    expires: request.expires || '',
    expiresMs,
    hoursLeft: expiresMs === null ? null : Math.max(0, (expiresMs - at) / HOUR_MS),
    expired: expiresMs !== null && expiresMs <= at
  }
}

export function normalizePendingRecoveryChange (response, { now = Date.now() } = {}) {
  const request = Array.isArray(response?.requests) ? response.requests[0] : null
  if (!request) return null
  const effectiveMs = parseChainTime(request.effective_on)
  const at = Number(now) || Date.now()
  return {
    account: normalizeAccountName(request.account_to_recover),
    recoveryAccount: normalizeAccountName(request.recovery_account || request.new_recovery_account),
    effectiveOn: request.effective_on || '',
    effectiveMs,
    daysLeft: effectiveMs === null ? null : Math.max(0, (effectiveMs - at) / DAY_MS),
    pending: effectiveMs !== null && effectiveMs > at
  }
}

export function recoveryAccountHealth (recoveryAccount, { now = Date.now() } = {}) {
  if (!recoveryAccount) {
    return {
      account: '',
      present: false,
      lastActiveMs: null,
      daysSinceActive: null,
      activeRecently: null,
      label: t('accountRecoveryHistory.health.noAccount')
    }
  }
  const activity = [
    parseChainTime(recoveryAccount.last_account_update),
    parseChainTime(recoveryAccount.last_post),
    parseChainTime(recoveryAccount.last_vote_time)
  ].filter(value => value !== null)
  const lastActiveMs = activity.length ? Math.max(...activity) : parseChainTime(recoveryAccount.created)
  const daysSinceActive = lastActiveMs === null ? null : Math.max(0, (Number(now) - lastActiveMs) / DAY_MS)
  return {
    account: normalizeAccountName(recoveryAccount.name),
    present: true,
    createdMs: parseChainTime(recoveryAccount.created),
    lastActiveMs,
    daysSinceActive,
    activeRecently: daysSinceActive !== null ? daysSinceActive <= 180 : null,
    label: daysSinceActive === null
      ? t('accountRecoveryHistory.health.unknown')
      : daysSinceActive <= 30
        ? t('accountRecoveryHistory.health.recent')
        : daysSinceActive <= 180
          ? t('accountRecoveryHistory.health.thisYear')
          : t('accountRecoveryHistory.health.mayBeInactive')
  }
}

/** Human-readable "time since" label used by findings and checklists. */
export function relativeDays (ms, now) {
  if (!ms) return t('accountRecoveryHistory.relative.unknown')
  const days = Math.max(0, (Number(now) - Number(ms)) / DAY_MS)
  if (days < 1 / 24) return t('accountRecoveryHistory.relative.lessThanHour')
  if (days < 1) {
    return t('accountRecoveryHistory.relative.hours', { count: Math.max(1, Math.round(days * 24)) })
  }
  if (days < 60) {
    return t('accountRecoveryHistory.relative.days', { count: Math.round(days) })
  }
  if (days < 730) {
    return t('accountRecoveryHistory.relative.months', { count: Math.round(days / 30) })
  }
  return t('accountRecoveryHistory.relative.years', {
    count: (Math.round(days / 36.5) / 10).toFixed(1)
  })
}
