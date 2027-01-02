// Plain-language helpers for the creator dashboard.
//
// The dashboard already knows whether the vault is unlocked, how many members
// are pending and where auto-issue stands. These pure helpers turn that state
// into one clear next action, measure how long the oldest pending payment has
// waited, and describe auto-issue honestly. Nothing here touches the chain,
// signing or the vault keys.

import { t } from '../../i18n'

/** A pending payment older than this is worth flagging to the creator. */
export const STALE_PENDING_MS = 2 * 60 * 60 * 1000

function toMs (value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const parsed = Date.parse(String(value || ''))
  return Number.isFinite(parsed) ? parsed : 0
}

/** Human duration such as "less than a minute", "3 hours" or "2 days". */
export function formatWait (ms) {
  const value = Number(ms)
  if (!Number.isFinite(value) || value <= 0) return ''
  const minutes = Math.floor(value / 60000)
  if (minutes < 1) return t('vaultDashboard.wait.lessMinute')
  if (minutes < 60) return t('vaultDashboard.wait.minutes', { count: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('vaultDashboard.wait.hours', { count: hours })
  const days = Math.floor(hours / 24)
  return t('vaultDashboard.wait.days', { count: days })
}

/**
 * How long the oldest pending payment has waited.
 *
 * Rows come from the dashboard subscriber table, which already carries
 * `pending` and `lastPayment`. Unknown or future timestamps are ignored rather
 * than invented; the count still reflects every pending row.
 */
export function pendingWaitSummary (rows, { now = Date.now() } = {}) {
  const list = Array.isArray(rows) ? rows : []
  const nowMs = toMs(now) || Date.now()
  let count = 0
  let oldestAt = 0
  let oldestAccount = ''
  for (const row of list) {
    if (!row || !row.pending) continue
    count++
    const at = toMs(row.lastPayment)
    if (!at || at > nowMs) continue
    if (!oldestAt || at < oldestAt) {
      oldestAt = at
      oldestAccount = row.account || ''
    }
  }
  const oldestMs = oldestAt ? Math.max(0, nowMs - oldestAt) : 0
  return {
    count,
    oldestAt,
    oldestAccount,
    oldestMs,
    label: formatWait(oldestMs),
    stale: Boolean(oldestMs && oldestMs >= STALE_PENDING_MS)
  }
}

/**
 * Count first-time payers in a `YYYY-MM` period.
 *
 * Only the first payment per account counts, so a renewal is not reported as a
 * new member. The dashboard labels this "new members this period"; it is a
 * useful studio number, not a promise about churn.
 */
export function newMembersThisPeriod (payments, period) {
  const wanted = String(period || '').trim()
  if (!wanted) return 0
  const first = new Map()
  for (const payment of Array.isArray(payments) ? payments : []) {
    const account = String(payment && payment.from || '').trim().replace(/^@/, '').toLowerCase()
    const time = Date.parse(String(payment && payment.timestamp || ''))
    if (!account || !Number.isFinite(time)) continue
    const existing = first.get(account)
    if (!existing || time < existing.time) first.set(account, { time })
  }
  let count = 0
  for (const entry of first.values()) {
    if (new Date(entry.time).toISOString().slice(0, 7) === wanted) count++
  }
  return count
}

/**
 * Split pending member rows into the two very different cases.
 *
 * `waiting` rows have no current grant (missing or expired): they really are
 * locked out. `expiring` rows still have a valid grant that renews inside the
 * pre-expiry window, so they are not waiting at the door even though an issue
 * should refresh them. `due` is the union used to trigger auto-issue. Blocked
 * and no-longer-active rows are ignored: they are not waiting at the door.
 */
export function memberAccessCounts (rows) {
  const list = Array.isArray(rows) ? rows : []
  let waiting = 0
  let expiring = 0
  for (const row of list) {
    if (!row || !row.pending || row.blocked || row.active === false) continue
    if (row.grantStatus === 'valid') expiring++
    else waiting++
  }
  return { waiting, expiring, due: waiting + expiring }
}

function step (id, tone, title, detail, actionLabel = '', action = '') {
  return { id, tone, title, detail, actionLabel, action }
}

/**
 * The single most useful next action for the creator.
 *
 * Order matters: a locked vault blocks everything, pending members are urgent,
 * and a blog with no payments needs sharing before anything else. The detail
 * never claims auto-issue runs in the background.
 */
export function nextStepFor ({
  configured = true,
  isOwner = false,
  hasVault = false,
  hasPlan = true,
  pendingCount = 0,
  subscriberCount = 0,
  oldestPendingMs = 0,
  autoIssue = false,
  relayActive = false,
  batchSeconds = 30
} = {}) {
  const pending = Math.max(0, Number(pendingCount) || 0)
  const waiting = formatWait(oldestPendingMs)
  const seconds = Math.max(1, Number(batchSeconds) || 30)
  const members = t('vaultDashboard.members', { count: pending })

  if (!configured) {
    return step(
      'setup',
      'warning',
      t('vaultDashboard.next.setupTitle'),
      t('vaultDashboard.next.setupDetail'),
      t('settings.blog.open'),
      'settings'
    )
  }

  if (!isOwner) {
    return step(
      'readonly',
      'info',
      t('vaultDashboard.next.readonlyTitle'),
      t('vaultDashboard.next.readonlyDetail'),
      '',
      ''
    )
  }

  if (!hasVault) {
    return step(
      'unlock',
      pending ? 'warning' : 'action',
      t('vaultDashboard.next.unlockTitle'),
      pending
        ? t('vaultDashboard.next.unlockPendingDetail', { count: pending, members })
        : t('vaultDashboard.next.unlockDetail'),
      t('vaultDashboard.next.unlockAction'),
      'unlock'
    )
  }

  if (pending > 0) {
    const autoDetail = relayActive
      ? t('vaultDashboard.next.pendingAutoRelay')
      : autoIssue
        ? t('vaultDashboard.next.pendingAutoIssue', { seconds })
        : t('vaultDashboard.next.pendingAutoOff')
    const waitDetail = waiting ? ' ' + t('vaultDashboard.next.oldestWait', { waiting }) : ''
    return step(
      'pending',
      waiting && oldestPendingMs >= STALE_PENDING_MS ? 'warning' : 'action',
      t('vaultDashboard.next.pendingTitle', { count: pending, members }),
      autoDetail + waitDetail + ' ' + t('vaultDashboard.next.giveAccessPrompt'),
      t('blogVault.giveAccessNow'),
      'issue'
    )
  }

  if (!hasPlan) {
    return step(
      'plan',
      'warning',
      t('vaultDashboard.next.planTitle'),
      t('vaultDashboard.next.planDetail'),
      '',
      ''
    )
  }

  if (!subscriberCount) {
    return step(
      'share',
      'action',
      t('vaultDashboard.next.shareTitle'),
      t('vaultDashboard.next.shareDetail'),
      t('vaultDashboard.next.shareAction'),
      'share'
    )
  }

  return step(
    'ready',
    'ok',
    t('vaultDashboard.next.readyTitle'),
    relayActive
      ? t('vaultDashboard.next.readyRelay')
      : autoIssue
        ? t('vaultDashboard.next.readyAuto')
        : t('vaultDashboard.next.readyManual'),
    '',
    ''
  )
}

/**
 * One plain-language summary of how new members get access.
 *
 * A relay is the set-and-forget path; the tab watcher is a fallback; otherwise
 * access is manual. Technical states stay in the relay card.
 */
export function deliveryStatusFor ({
  relayConfigured = false,
  relayAccount = '',
  service = null,
  health = null,
  autoIssue = false,
  hasVault = false
} = {}) {
  if (relayConfigured) {
    const state = service && service.state ? service.state : 'on'
    let tone = service && service.tone ? service.tone : 'positive'
    let label = t('vaultDashboard.delivery.relayLabel')
    let detail = t('vaultDashboard.delivery.relayDetail', { account: relayAccount || t('vaultDashboard.delivery.yourRelay') })
    if (state === 'refresh') {
      tone = 'warning'
      label = t('vaultDashboard.delivery.refreshLabel')
      detail = t('vaultDashboard.delivery.refreshDetail')
    } else if (state === 'payment') {
      label = t('vaultDashboard.delivery.paymentLabel')
      detail = service && service.detail ? service.detail : t('vaultDashboard.delivery.paymentDetail')
    } else if (state === 'fix') {
      label = t('vaultDashboard.delivery.fixLabel')
      detail = service && service.detail ? service.detail : t('vaultDashboard.delivery.fixDetail')
    } else if (state === 'self') {
      label = t('vaultDashboard.delivery.selfLabel')
      detail = t('vaultDashboard.delivery.selfDetail')
    }
    if (health && health.tone !== 'positive') {
      tone = health.tone === 'negative' ? 'negative' : 'warning'
      detail += ' ' + t('vaultDashboard.delivery.liveStatus', { status: String(health.label || '').toLowerCase() })
    }
    return { relay: true, tone, label, detail, actionLabel: t('vaultDashboard.delivery.relayAction') }
  }
  if (autoIssue) {
    return {
      relay: false,
      tone: hasVault ? 'info' : 'warning',
      label: hasVault ? t('vaultDashboard.delivery.tabLabel') : t('vaultDashboard.delivery.tabLockedLabel'),
      detail: hasVault
        ? t('vaultDashboard.delivery.tabDetail')
        : t('vaultDashboard.delivery.tabLockedDetail'),
      actionLabel: t('vaultDashboard.delivery.setupAction')
    }
  }
  return {
    relay: false,
    tone: 'neutral',
    label: t('vaultDashboard.delivery.manualLabel'),
    detail: t('vaultDashboard.delivery.manualDetail'),
    actionLabel: t('vaultDashboard.delivery.setupAction')
  }
}

/**
 * What auto-issue is doing right now, in plain words.
 *
 * `visible` is false when the browser tab is in the background; browsers
 * throttle background timers, so the dashboard says so rather than implying
 * instant access.
 */
export function autoIssueStatus ({
  enabled = false,
  isOwner = true,
  hasVault = false,
  hasPlan = true,
  pendingCount = 0,
  batchSeconds = 30,
  visible = true,
  relayActive = false
} = {}) {
  const seconds = Math.max(1, Number(batchSeconds) || 30)
  if (!isOwner) {
    return {
      running: false,
      tone: 'info',
      label: t('vaultDashboard.autoIssue.readonlyLabel'),
      detail: t('vaultDashboard.autoIssue.readonlyDetail')
    }
  }
  if (!enabled) {
    return {
      running: false,
      tone: 'off',
      label: relayActive ? t('vaultDashboard.autoIssue.offBackupLabel') : t('vaultDashboard.autoIssue.offLabel'),
      detail: relayActive
        ? t('vaultDashboard.autoIssue.offBackupDetail')
        : t('vaultDashboard.autoIssue.offDetail')
    }
  }
  if (!hasVault) {
    return {
      running: false,
      tone: 'paused',
      label: relayActive ? t('vaultDashboard.autoIssue.pausedBackupLabel') : t('vaultDashboard.autoIssue.pausedLabel'),
      detail: t('vaultDashboard.autoIssue.pausedDetail')
    }
  }
  if (!hasPlan) {
    return {
      running: false,
      tone: 'paused',
      label: t('vaultDashboard.autoIssue.planLabel'),
      detail: t('vaultDashboard.autoIssue.planDetail')
    }
  }
  if (!visible) {
    return {
      running: true,
      tone: 'on',
      label: t('vaultDashboard.autoIssue.backgroundLabel'),
      detail: t('vaultDashboard.autoIssue.backgroundDetail')
    }
  }
  if (Number(pendingCount) > 0) {
    return {
      running: true,
      tone: 'on',
      label: t('vaultDashboard.autoIssue.queueingLabel'),
      detail: t('vaultDashboard.autoIssue.queueingDetail', { seconds })
    }
  }
  return {
    running: true,
    tone: 'on',
    label: relayActive ? t('vaultDashboard.autoIssue.onBackupLabel') : t('vaultDashboard.autoIssue.onLabel'),
    detail: t('vaultDashboard.autoIssue.onDetail', { seconds })
  }
}
