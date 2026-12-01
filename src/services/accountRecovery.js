// Account recovery state, authority timeline and compromise signals.
//
// Everything here is deterministic and reads only public chain data. The page
// composes these functions with API reads; no function signs, stores a key or
// claims that an account is compromised.

import { makeBitMaskFilter, operations } from './hiveOperations'
import { normalizeAuthority } from './authority'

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

const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 }
const PERMISSION_LABEL = { owner: 'Owner', active: 'Active', posting: 'Posting' }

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
      summary: 'No keys or accounts',
      details: [],
      normalized
    }
  }
  const details = [
    ...normalized.keys.map(entry => 'Key ' + shortKey(entry.key) + ' · weight ' + entry.weight),
    ...normalized.accounts.map(entry => '@' + entry.account + ' · weight ' + entry.weight)
  ]
  const summary = normalized.keys.length + ' key' + (normalized.keys.length === 1 ? '' : 's') +
    ' · ' + normalized.accounts.length + ' account' + (normalized.accounts.length === 1 ? '' : 's') +
    ' · threshold ' + normalized.weight_threshold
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
  return described.details.map(line => PERMISSION_LABEL[field] + ': ' + line)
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
    if (memoChanged) labels.push('Memo key')
    const details = fields.flatMap(field => authorityFieldDetails(field, data[field]))
    if (memoChanged) details.push('Memo key: ' + shortKey(data.memo_key))
    const authority = fields.includes('owner') ? data.owner : null
    return {
      kind: 'authority',
      fields: memoChanged ? [...fields, 'memo_key'] : fields,
      summary: labels.join(' and ') + ' changed',
      details,
      authority
    }
  }

  if (name === 'change_recovery_account' && (nameMatches(data.account_to_recover) || nameMatches(data.new_recovery_account))) {
    return {
      kind: 'recovery-account-change',
      fields: [],
      summary: 'Recovery account change requested',
      details: ['New recovery account: @' + normalizeAccountName(data.new_recovery_account)]
    }
  }

  if (name === 'changed_recovery_account' && (nameMatches(data.account) || nameMatches(data.account_to_recover))) {
    const next = data.new_recovery_account || data.recovery_account || ''
    return {
      kind: 'recovery-account',
      fields: [],
      summary: 'Recovery account changed',
      details: next ? ['Effective recovery account: @' + normalizeAccountName(next)] : []
    }
  }

  if (name === 'request_account_recovery' && (nameMatches(data.account_to_recover) || nameMatches(data.recovery_account))) {
    return {
      kind: 'recovery-request',
      fields: [],
      summary: nameMatches(data.account_to_recover)
        ? 'Recovery request filed by @' + normalizeAccountName(data.recovery_account)
        : 'Recovery request filed for @' + normalizeAccountName(data.account_to_recover),
      details: ['New owner authority: ' + describeAuthority(data.new_owner_authority).summary]
    }
  }

  if (name === 'recover_account' && nameMatches(data.account_to_recover)) {
    return {
      kind: 'recovered',
      fields: [],
      summary: 'Account recovered',
      details: ['New owner authority: ' + describeAuthority(data.new_owner_authority).summary]
    }
  }

  if (name === 'set_withdraw_vesting_route' && nameMatches(data.from_account)) {
    const percent = Math.max(0, Number(data.percent) || 0)
    const destination = normalizeAccountName(data.to_account)
    return {
      kind: percent > 0 ? 'withdraw-route' : 'withdraw-route-removed',
      fields: [],
      summary: percent > 0 ? 'Withdrawal route changed' : 'Withdrawal route removed',
      details: [
        percent > 0
          ? (percent / 100) + '% to @' + destination + (data.auto_vest ? ' as VESTS' : '')
          : 'Removed the route to @' + destination
      ]
    }
  }

  if (name === 'account_created' && nameMatches(data.new_account_name)) {
    return {
      kind: 'created',
      fields: [],
      summary: 'Account created',
      details: data.creator ? ['Created by @' + normalizeAccountName(data.creator)] : []
    }
  }

  if (name === 'witness_update' && nameMatches(data.owner)) {
    return {
      kind: 'witness',
      fields: [],
      summary: 'Witness signing key updated',
      details: ['New signing key: ' + shortKey(data.block_signing_key)],
      signingKey: String(data.block_signing_key || '')
    }
  }

  if (name === 'decline_voting_rights' && nameMatches(data.account)) {
    return {
      kind: 'voting-rights',
      fields: [],
      summary: 'Voting rights decline requested',
      details: ['This becomes irreversible after 30 days.']
    }
  }

  if (name === 'declined_voting_rights' && nameMatches(data.account)) {
    return {
      kind: 'voting-rights',
      fields: [],
      summary: 'Voting rights declined',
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
      label: 'No recovery account'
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
      ? 'Activity unknown'
      : daysSinceActive <= 30
        ? 'Active recently'
        : daysSinceActive <= 180
          ? 'Active this year'
          : 'May be inactive'
  }
}

function amountNumber (value) {
  if (value && typeof value === 'object') return Number(value.amount) || 0
  const parsed = parseFloat(String(value || ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function orderCount (orders) {
  return Array.isArray(orders) ? orders.length : 0
}

/**
 * Summarise ways an attacker could still drain or influence the account.
 * These are public, observable state, not proof of compromise.
 */
export function exposureSummary ({
  account = null,
  recurrentTransfers = [],
  openOrders = [],
  savingsWithdrawals = null,
  withdrawRoutes = [],
  now = Date.now()
} = {}) {
  const at = Number(now) || Date.now()
  const powerDownVests = amountNumber(account?.vesting_withdraw_rate)
  const nextPowerDown = parseChainTime(account?.next_vesting_withdrawal)
  const powerDown = powerDownVests > 0 && (nextPowerDown === null ? false : nextPowerDown > at)
  const recurring = Array.isArray(recurrentTransfers) ? recurrentTransfers : []
  const orders = orderCount(openOrders)
  const savings = Array.isArray(savingsWithdrawals) ? savingsWithdrawals.length : Number(account?.savings_withdraw_requests || 0)
  const proxy = String(account?.proxy || '').trim()
  const routes = Array.isArray(withdrawRoutes) ? withdrawRoutes : []
  const accountName = normalizeAccountName(account?.name)
  const externalRoutes = routes.filter(route => {
    const destination = normalizeAccountName(route?.to_account || route?.to)
    return Number(route?.percent) > 0 && destination && destination !== accountName
  })
  const items = []

  if (powerDown) {
    items.push({
      id: 'powerdown',
      severity: 'warning',
      label: 'Power-down is active',
      detail: 'Hive Power is being converted to liquid HIVE weekly. Cancel it if this was not you.',
      action: 'cancel-powerdown',
      authority: 'active'
    })
  }
  if (recurring.length) {
    items.push({
      id: 'recurring',
      severity: 'warning',
      label: recurring.length + ' recurring transfer' + (recurring.length === 1 ? '' : 's'),
      detail: 'Open recurring transfers keep sending funds until cancelled.',
      action: 'review-recurring',
      authority: 'active'
    })
  }
  if (orders) {
    items.push({
      id: 'orders',
      severity: 'info',
      label: orders + ' open market order' + (orders === 1 ? '' : 's'),
      detail: 'Unfilled orders can be cancelled and the balance returned.',
      action: 'review-orders',
      authority: 'active'
    })
  }
  if (savings) {
    items.push({
      id: 'savings',
      severity: 'info',
      label: savings + ' savings withdrawal' + (savings === 1 ? '' : 's'),
      detail: 'A savings withdrawal can be cancelled before it completes.',
      action: 'review-savings',
      authority: 'active'
    })
  }
  if (proxy) {
    items.push({
      id: 'proxy',
      severity: 'info',
      label: 'Voting proxy is set',
      detail: '@' + proxy + ' controls witness and proposal votes. Clear it if this was not you.',
      action: 'clear-proxy',
      authority: 'active'
    })
  }
  if (externalRoutes.length) {
    items.push({
      id: 'withdraw-routes',
      severity: 'warning',
      label: 'Withdrawal routes divert Hive Power',
      detail: externalRoutes.map(route => {
        const destination = normalizeAccountName(route.to_account || route.to)
        const percent = Number(route.percent) / 100
        return percent + '% to @' + destination + (route.auto_vest ? ' as VESTS' : '')
      }).join(', ') + '. Cancel the route if this was not you.',
      action: 'review-withdraw-routes',
      authority: 'active'
    })
  }

  return {
    powerDown,
    powerDownVests,
    recurring,
    orders,
    savings,
    proxy,
    withdrawRoutes: routes,
    externalWithdrawRoutes: externalRoutes,
    items,
    count: items.length
  }
}

/** Align `get_key_references` rows with the requested keys. */
export function keyReferencesSummary (keys = [], result = null) {
  const list = (Array.isArray(keys) ? keys : [keys]).map(key => String(key || '').trim()).filter(Boolean)
  const rows = Array.isArray(result?.accounts) ? result.accounts : []
  return list.map((key, index) => {
    const accounts = (Array.isArray(rows[index]) ? rows[index] : [])
      .map(account => normalizeAccountName(Array.isArray(account) ? account[0] : account))
      .filter(Boolean)
    return {
      key,
      accounts: [...new Set(accounts)],
      reused: accounts.length > 1
    }
  })
}

function finding (id, severity, label, detail, action = '', authority = '', icon = 'info') {
  return { id, severity, label, detail, action, authority, icon }
}

/**
 * Recovery-specific findings. General authority-risk findings stay in
 * `authorityRisk`; this function adds the time-sensitive recovery context.
 */
export function recoveryFindings ({
  account = null,
  ownerHistory = [],
  recoveryRequest = null,
  pendingRecoveryChange = null,
  pendingDeclineRights = false,
  recoveryAccount = null,
  baseline = null,
  timeline = [],
  exposures = null,
  keyReferences = [],
  witness = null,
  warningList = null,
  knownChanges = [],
  now = Date.now()
} = {}) {
  if (!account) return []
  const at = Number(now) || Date.now()
  const name = normalizeAccountName(account.name)
  const findings = []
  const window = recoveryWindow({ account, ownerHistory, now: at })
  const request = normalizeRecoveryRequest(recoveryRequest, { now: at })
  const pendingChange = normalizePendingRecoveryChange(pendingRecoveryChange, { now: at })
  const health = recoveryAccountHealth(recoveryAccount, { now: at })
  const recentLimit = at - RECOVERY_WINDOW_MS

  if (window.changedRecently) {
    findings.push(finding(
      'owner-change-recent',
      'warning',
      'Owner authority changed in the last 30 days',
      'The owner authority was updated ' + relativeDays(window.ownerUpdateMs, at) + '. If this was not you, use the recovery window now.',
      'open-owner-timeline',
      'owner',
      'shield'
    ))
  }

  if (window.status === 'window-open') {
    findings.push(finding(
      'recovery-window-open',
      window.daysLeft !== null && window.daysLeft <= 7 ? 'warning' : 'info',
      'Recovery window is open',
      'A previous owner authority is still eligible for another ' + Math.max(1, Math.ceil(window.daysLeft || 0)) + ' day' + (Math.ceil(window.daysLeft || 0) === 1 ? '' : 's') + '. Keep that old owner key available if you may need to recover.',
      'open-recovery-window',
      'owner',
      'lock_clock'
    ))
  }

  if (window.status === 'window-missing' && window.changedRecently) {
    findings.push(finding(
      'recovery-window-missing',
      'critical',
      'No previous owner authority is available',
      'The owner authority changed recently, but the chain returned no eligible previous owner authority. Account recovery may not be possible from this state.',
      'explain-recovery',
      'owner',
      'gpp_bad'
    ))
  }

  if (request) {
    findings.push(finding(
      'recovery-request-active',
      request.expired ? 'warning' : 'critical',
      request.expired ? 'A recovery request just expired' : 'A recovery request is active',
      request.expired
        ? 'The 24-hour request window has closed. Ask the recovery account to file a fresh request if recovery is still needed.'
        : 'A recovery request exists for this account. It expires in about ' + Math.max(1, Math.ceil(request.hoursLeft || 0)) + ' hour' + (Math.ceil(request.hoursLeft || 0) === 1 ? '' : 's') + '. Verify it with your recovery account.',
      'review-recovery-request',
      'none',
      'support_agent'
    ))
  }

  const recoveryName = normalizeAccountName(account.recovery_account)
  if (!recoveryName) {
    findings.push(finding(
      'recovery-account-missing',
      'warning',
      'No explicit recovery account',
      'Without a listed recovery account, the top-voted witness at request time becomes the trustee. Set a trusted account you can actually contact.',
      'change-recovery-account',
      'owner',
      'person_alert'
    ))
  } else if (recoveryName === name) {
    findings.push(finding(
      'recovery-account-self',
      'critical',
      'The recovery account is this account',
      'An account cannot recover itself through the recovery flow. Set a separate trusted account.',
      'change-recovery-account',
      'owner',
      'gpp_bad'
    ))
  } else if (health.present && health.activeRecently === false) {
    findings.push(finding(
      'recovery-account-inactive',
      'warning',
      'The recovery account may be inactive',
      '@' + recoveryName + ' has no recent public activity (' + health.label.toLowerCase() + '). Confirm you can still reach its owner.',
      'change-recovery-account',
      'owner',
      'person_off'
    ))
  }

  if (pendingChange?.pending) {
    findings.push(finding(
      'recovery-account-pending',
      'warning',
      'Recovery account change is pending',
      'The recovery account is scheduled to become @' + pendingChange.recoveryAccount + ' in about ' + Math.max(1, Math.ceil(pendingChange.daysLeft || 0)) + ' days. Confirm this was you.',
      'review-recovery-account-change',
      'owner',
      'swap_horiz'
    ))
  }

  const lastRecoveryMs = parseChainTime(account.last_account_recovery)
  if (lastRecoveryMs !== null) {
    findings.push(finding(
      'account-recovered',
      'info',
      'This account was recovered before',
      'The last on-chain recovery was ' + relativeDays(lastRecoveryMs, at) + '. Review the current authorities if that was not recent.',
      'open-owner-timeline',
      'owner',
      'history'
    ))
  }

  if (pendingDeclineRights) {
    findings.push(finding(
      'voting-rights-pending',
      'warning',
      'Voting rights decline is pending',
      'Voting rights become permanently disabled after the 30-day delay. This was signed with owner authority.',
      'review-voting-rights',
      'owner',
      'how_to_vote'
    ))
  }

  const owner = normalizeAuthority(account.owner)
  if (owner.accounts.length) {
    findings.push(finding(
      'owner-account-authority',
      'critical',
      'Owner authority includes an account',
      'An account authority on owner can take full control without a key. Use a key you control offline instead.',
      'edit-owner-authority',
      'owner',
      'group'
    ))
  }
  if (normalizeAuthority(account.active).accounts.length) {
    findings.push(finding(
      'active-account-authority',
      'warning',
      'Active authority includes an account',
      'That account can move funds and change active/posting permissions.',
      'edit-active-authority',
      'active',
      'group'
    ))
  }

  for (const reference of keyReferences) {
    if (!reference?.reused) continue
    findings.push(finding(
      'key-reused-' + reference.key,
      'warning',
      'A key is shared across accounts',
      shortKey(reference.key) + ' is used by ' + reference.accounts.length + ' accounts: ' + reference.accounts.map(item => '@' + item).join(', ') + '. A leak affects every account that shares it.',
      'review-key-reuse',
      '',
      'content_copy'
    ))
  }

  if (baseline?.fingerprint && baseline?.currentFingerprint && baseline.fingerprint !== baseline.currentFingerprint) {
    findings.push(finding(
      'authority-baseline-mismatch',
      'critical',
      'Authorities do not match your trusted baseline',
      'The owner, active, posting or memo authority changed since you marked this account as trusted. Review the timeline before signing anything.',
      'open-owner-timeline',
      'owner',
      'fingerprint'
    ))
  }

  if (knownChanges.length) {
    const recentAuthority = timeline.find(event => event.kind === 'authority' && event.timestampMs >= recentLimit)
    if (recentAuthority && !knownChanges.some(row => row.txId && row.txId === recentAuthority.txId)) {
      findings.push(finding(
        'authority-outside-browser',
        'warning',
        'Authority changed outside this browser',
        'The most recent authority change is not in this browser’s local record. That can be normal if you use another tool, but verify it was you.',
        'open-owner-timeline',
        'owner',
        'travel_explore'
      ))
    }
  }

  for (const item of exposures?.items || []) {
    findings.push(finding(
      'exposure-' + item.id,
      item.severity,
      item.label,
      item.detail,
      item.action,
      item.authority,
      'warning_amber'
    ))
  }

  if (witness) {
    if (witness.signing_key === 'STM1111111111111111111111111111111114T1Anm') {
      findings.push(finding(
        'witness-signing-disabled',
        'critical',
        'Witness signing is disabled',
        'The null signing key is published, so this witness cannot sign blocks.',
        'witness-settings',
        'active',
        'key_off'
      ))
    }
    const witnessReuse = keyReferences.find(reference => reference.key === witness.signing_key && reference.reused)
    if (witnessReuse) {
      findings.push(finding(
        'witness-signing-reused',
        'critical',
        'The witness signing key is shared',
        'The block signing key is also used by another account authority. Rotate it and separate the keys.',
        'witness-settings',
        'active',
        'content_copy'
      ))
    }
  }

  if (warningList?.hasWarnings) {
    findings.push(finding(
      'warning-list-match',
      'info',
      'This account appears on a public warning list',
      warningList.matches.map(match => match.title).join(', ') + '. A warning is informational, not proof of compromise.',
      'open-safety',
      '',
      'flag'
    ))
  }

  return findings.sort((a, b) => {
    const severity = (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
    return severity || String(a.label).localeCompare(String(b.label))
  })
}

function relativeDays (ms, now) {
  if (!ms) return 'unknown'
  const days = Math.max(0, (Number(now) - Number(ms)) / DAY_MS)
  if (days < 1 / 24) return 'less than an hour ago'
  if (days < 1) return Math.max(1, Math.round(days * 24)) + ' hours ago'
  if (days < 60) return Math.round(days) + ' days ago'
  if (days < 730) return Math.round(days / 30) + ' months ago'
  return (Math.round(days / 36.5) / 10).toFixed(1) + ' years ago'
}

export function recoveryLevel (findings = []) {
  const list = Array.isArray(findings) ? findings : []
  if (list.some(item => item.severity === 'critical')) return 'urgent'
  if (list.some(item => item.severity === 'warning')) return 'review'
  return 'low'
}

export function recoveryLevelLabel (level) {
  if (level === 'urgent') return 'Urgent signals'
  if (level === 'review') return 'Review suggested'
  if (level === 'unknown') return 'Could not check'
  return 'No recovery warnings'
}

function checklistItem (id, status, label, detail, action = '') {
  return { id, status, label, detail, action }
}

/**
 * A readiness checklist. The result is deliberately modest: it describes what
 * is observable, not whether the owner still has a private key.
 */
export function recoveryChecklist ({
  account = null,
  ownerHistory = [],
  recoveryRequest = null,
  pendingRecoveryChange = null,
  recoveryAccount = null,
  baseline = null,
  ownerVerification = null,
  exposures = null,
  keyReferences = [],
  withdrawRoutes = null,
  witness = null,
  now = Date.now()
} = {}) {
  if (!account) return { items: [], ok: 0, warn: 0, bad: 0, unknown: 0, total: 0, label: 'Not checked' }
  const at = Number(now) || Date.now()
  const items = []
  const owner = normalizeAuthority(account.owner)
  const active = normalizeAuthority(account.active)
  const posting = normalizeAuthority(account.posting)
  const ownerKeys = new Set(owner.keys.map(row => row.key))
  const activeKeys = new Set(active.keys.map(row => row.key))
  const postingKeys = new Set(posting.keys.map(row => row.key))
  const window = recoveryWindow({ account, ownerHistory, now: at })
  const health = recoveryAccountHealth(recoveryAccount, { now: at })
  const request = normalizeRecoveryRequest(recoveryRequest, { now: at })
  const pending = normalizePendingRecoveryChange(pendingRecoveryChange, { now: at })
  const recoveryName = normalizeAccountName(account.recovery_account)

  items.push(checklistItem(
    'owner-present',
    owner.keys.length || owner.accounts.length ? 'ok' : 'bad',
    'Owner authority exists',
    owner.keys.length || owner.accounts.length
      ? describeAuthority(account.owner).summary
      : 'No owner key or account is set. Authority changes may be impossible.'
  ))

  const shared = [...ownerKeys].filter(key => activeKeys.has(key) || postingKeys.has(key))
  items.push(checklistItem(
    'owner-separate',
    shared.length ? 'warn' : 'ok',
    'Owner key is separate',
    shared.length ? 'A key is reused across owner and another permission.' : 'Owner uses a distinct key.'
  ))

  items.push(checklistItem(
    'recovery-account',
    !recoveryName ? 'warn' : recoveryName === normalizeAccountName(account.name) ? 'bad' : 'ok',
    'Recovery account is set',
    !recoveryName
      ? 'No explicit trustee. The top witness at request time becomes the fallback.'
      : recoveryName === normalizeAccountName(account.name)
        ? 'The account is its own recovery account, which disables the recovery flow.'
        : '@' + recoveryName + ' is the listed trustee.'
  ))

  items.push(checklistItem(
    'recovery-account-active',
    health.activeRecently === null ? 'unknown' : health.activeRecently ? 'ok' : 'warn',
    'Recovery account looks reachable',
    health.present ? health.label + (health.daysSinceActive === null ? '' : ' · ' + Math.round(health.daysSinceActive) + ' days since public activity') : 'Recovery account data was not loaded.'
  ))

  items.push(checklistItem(
    'recovery-request',
    request && !request.expired ? 'warn' : 'ok',
    'No unexpected recovery request',
    request && !request.expired
      ? 'A request expires in about ' + Math.max(1, Math.ceil(request.hoursLeft || 0)) + ' hours.'
      : 'No active recovery request.'
  ))

  items.push(checklistItem(
    'recovery-change',
    pending?.pending ? 'warn' : 'ok',
    'No pending recovery account change',
    pending?.pending
      ? 'Scheduled to change to @' + pending.recoveryAccount + ' in about ' + Math.ceil(pending.daysLeft || 0) + ' days.'
      : 'No pending recovery account change.'
  ))

  items.push(checklistItem(
    'owner-window',
    window.status === 'window-missing' ? 'bad' : window.status === 'window-open' ? 'warn' : 'ok',
    'Previous owner authority is available',
    window.status === 'window-open'
      ? 'An old owner authority remains eligible for another ' + Math.max(1, Math.ceil(window.daysLeft || 0)) + ' days.'
      : window.status === 'window-missing'
        ? 'No previous owner authority was returned. Recovery may not be possible.'
        : 'No recent owner change needs a recovery window.'
  ))

  items.push(checklistItem(
    'baseline',
    baseline?.fingerprint ? 'ok' : 'warn',
    'Authority baseline saved',
    baseline?.fingerprint
      ? 'A trusted public authority fingerprint is stored in this browser.'
      : 'Mark the current authorities as trusted after reviewing them.'
  ))

  items.push(checklistItem(
    'owner-drill',
    ownerVerification?.at ? 'ok' : 'unknown',
    'Owner key possession proven',
    ownerVerification?.at
      ? 'A signed challenge was verified on this device. It proves the key was held at that time, not that it is still held now.'
      : 'Run the recovery drill to prove you still hold an owner key without revealing it.'
  ))

  const reused = keyReferences.filter(reference => reference.reused)
  items.push(checklistItem(
    'key-reuse',
    keyReferences.length === 0 ? 'unknown' : reused.length ? 'warn' : 'ok',
    'Keys are not shared across accounts',
    keyReferences.length === 0
      ? 'Key reuse was not checked.'
      : reused.length
        ? reused.length + ' key' + (reused.length === 1 ? ' is' : 's are') + ' shared with another account.'
        : 'No key reuse was found across the checked keys.'
  ))

  items.push(checklistItem(
    'draining',
    exposures?.checked === false ? 'unknown' : exposures?.count ? 'warn' : 'ok',
    'No obvious draining mechanism',
    exposures?.checked === false
      ? 'At least one exposure check failed, so open orders, recurring transfers or savings withdrawals cannot be ruled out.'
      : exposures?.count
        ? exposures.count + ' open mechanism' + (exposures.count === 1 ? '' : 's') + ' could still move or influence funds.'
        : 'No power-down, open recurring transfer, order or savings withdrawal was found.'
  ))

  const ownerName = normalizeAccountName(account.name)
  const routes = Array.isArray(withdrawRoutes) ? withdrawRoutes : null
  const externalRoutes = routes
    ? routes.filter(route => Number(route?.percent) > 0 && normalizeAccountName(route?.to_account || route?.to) !== ownerName)
    : []
  items.push(checklistItem(
    'withdraw-routes',
    routes === null ? 'unknown' : externalRoutes.length ? 'warn' : 'ok',
    'Withdrawal routes point to you',
    routes === null
      ? 'Withdrawal routes were not read.'
      : externalRoutes.length
        ? externalRoutes.map(route => (Number(route.percent) / 100) + '% to @' + normalizeAccountName(route.to_account || route.to)).join(', ') + ' would receive the Hive Power withdrawal.'
        : 'No withdrawal route sends Hive Power to another account.'
  ))

  if (witness) {
    const disabled = witness.signing_key === 'STM1111111111111111111111111111111114T1Anm'
    items.push(checklistItem(
      'witness-signing',
      disabled ? 'bad' : 'ok',
      'Witness signing key is healthy',
      disabled ? 'The null signing key is published.' : 'A block signing key is configured.'
    ))
  }

  const summary = items.reduce((acc, item) => {
    acc[item.status] += 1
    return acc
  }, { ok: 0, warn: 0, bad: 0, unknown: 0 })

  return {
    items,
    ...summary,
    total: items.length,
    label: summary.bad
      ? 'Action needed'
      : summary.warn
        ? 'Review suggested'
        : summary.unknown
          ? 'Partly checked'
          : 'Checklist clear'
  }
}
