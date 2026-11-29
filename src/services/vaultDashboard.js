// Plain-language helpers for the creator dashboard.
//
// The dashboard already knows whether the vault is unlocked, how many members
// are pending and where auto-issue stands. These pure helpers turn that state
// into one clear next action, measure how long the oldest pending payment has
// waited, and describe auto-issue honestly. Nothing here touches the chain,
// signing or the vault keys.

/** A pending payment older than this is worth flagging to the creator. */
export const STALE_PENDING_MS = 2 * 60 * 60 * 1000

function toMs (value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const parsed = Date.parse(String(value || ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function plural (count, one, many) {
  return count === 1 ? one : many
}

/** Human duration such as "less than a minute", "3 hours" or "2 days". */
export function formatWait (ms) {
  const value = Number(ms)
  if (!Number.isFinite(value) || value <= 0) return ''
  const minutes = Math.floor(value / 60000)
  if (minutes < 1) return 'less than a minute'
  if (minutes < 60) return minutes + ' ' + plural(minutes, 'minute', 'minutes')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours + ' ' + plural(hours, 'hour', 'hours')
  const days = Math.floor(hours / 24)
  return days + ' ' + plural(days, 'day', 'days')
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
  batchSeconds = 30
} = {}) {
  const pending = Math.max(0, Number(pendingCount) || 0)
  const waiting = formatWait(oldestPendingMs)
  const seconds = Math.max(1, Number(batchSeconds) || 30)
  const members = pending + ' ' + plural(pending, 'member', 'members')

  if (!configured) {
    return step(
      'setup',
      'warning',
      'Finish Vault setup',
      'Enable Vault and publish the membership product before readers can join.',
      'Open blog settings',
      'settings'
    )
  }

  if (!isOwner) {
    return step(
      'readonly',
      'info',
      'This dashboard is read-only',
      'Sign in as the blog account to unlock the vault and give members access.',
      '',
      ''
    )
  }

  if (!hasVault) {
    return step(
      'unlock',
      pending ? 'warning' : 'action',
      'Unlock or import your vault',
      pending
        ? members + ' ' + plural(pending, 'is', 'are') + ' already waiting for access. Unlock the vault on this device, or import your encrypted backup, to give it to them.'
        : 'The vault key lives on this device. Unlock it here, or import your encrypted backup, before you can give members access.',
      'Go to unlock',
      'unlock'
    )
  }

  if (pending > 0) {
    const autoDetail = autoIssue
      ? 'Automatic access checks every ' + seconds + ' seconds only while this tab stays open and the vault is unlocked. Closing the tab pauses it.'
      : 'Automatic access is off, so nobody will issue these grants until you do.'
    const waitDetail = waiting ? ' The oldest waiting payment has been waiting ' + waiting + '.' : ''
    return step(
      'pending',
      waiting && oldestPendingMs >= STALE_PENDING_MS ? 'warning' : 'action',
      members + ' ' + plural(pending, 'is', 'are') + ' waiting for access',
      autoDetail + waitDetail + ' You can give access now instead of waiting.',
      'Give access now',
      'issue'
    )
  }

  if (!hasPlan) {
    return step(
      'plan',
      'warning',
      'The membership plan could not be loaded',
      'Readers cannot join and grants cannot be issued until the product post loads. Refresh the dashboard or check the Vault settings.',
      '',
      ''
    )
  }

  if (!subscriberCount) {
    return step(
      'share',
      'action',
      'Share your membership page to get your first member',
      'No payments yet. Share your membership page or subscribe link so readers can join.',
      'Copy membership page link',
      'share'
    )
  }

  return step(
    'ready',
    'ok',
    'You’re up to date',
    autoIssue
      ? 'Every active member has access. Auto-issue is watching for new payments while this tab and the vault stay open.'
      : 'Every active member has access. Automatic access is off, so refresh or give access again when a new payment arrives.',
    '',
    ''
  )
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
  visible = true
} = {}) {
  const seconds = Math.max(1, Number(batchSeconds) || 30)
  if (!isOwner) {
    return {
      running: false,
      tone: 'info',
      label: 'Read-only view',
      detail: 'Sign in as the blog account to run automatic access.'
    }
  }
  if (!enabled) {
    return {
      running: false,
      tone: 'off',
      label: 'Automatic access is off',
      detail: 'New members will wait until you press Give access now. Nothing is issued in the background.'
    }
  }
  if (!hasVault) {
    return {
      running: false,
      tone: 'paused',
      label: 'On, but paused — vault locked',
      detail: 'Unlock the vault below. Automatic access resumes while this tab stays open.'
    }
  }
  if (!hasPlan) {
    return {
      running: false,
      tone: 'paused',
      label: 'On, but paused — plan unavailable',
      detail: 'The membership plan could not be loaded, so automatic access cannot issue grants.'
    }
  }
  if (!visible) {
    return {
      running: true,
      tone: 'on',
      label: 'On — running in a background tab',
      detail: 'Browsers slow background tabs, so access may take longer. Keep this tab open and visible for the fastest result.'
    }
  }
  if (Number(pendingCount) > 0) {
    return {
      running: true,
      tone: 'on',
      label: 'On — queueing access now',
      detail: 'Checking every ' + seconds + ' seconds while this tab stays open. Closing the tab stops automatic access.'
    }
  }
  return {
    running: true,
    tone: 'on',
    label: 'On — watching for new payments',
    detail: 'Checking every ' + seconds + ' seconds while this tab and the vault stay open. Closing the tab stops automatic access.'
  }
}
