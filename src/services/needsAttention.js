// Pure shaping for the dashboard's "needs attention" card.
//
// The card is deliberately read-only: it lists things the user may want to act
// on, and every row links to the surface that owns the action. It never signs,
// claims or cancels anything, and it never invents an item when a source is
// missing.

import { walletActionsSummary } from './walletActions'

const MAX_ITEMS = 6

function plural (count, one, many) {
  return count + ' ' + (count === 1 ? one : many)
}

/**
 * Build the attention list.
 *
 * `wallet` inputs follow `walletActionsSummary`. Notification, draft and queue
 * counts are optional; a missing count simply omits that row.
 */
export function needsAttentionSummary ({
  account = null,
  globalProps = null,
  prices = null,
  openOrders = [],
  conversions = [],
  collateralizedConversions = [],
  savingsWithdrawals = [],
  pendingInterest = 0,
  notificationsUnread = 0,
  draftCount = 0,
  queuePending = 0,
  now = Date.now()
} = {}) {
  const name = account?.name || ''
  const walletPath = name ? '/@' + name + '/wallet#pending' : '/wallet'
  const wallet = walletActionsSummary({
    account,
    globalProps,
    prices,
    openOrders,
    conversions,
    collateralizedConversions,
    savingsWithdrawals,
    pendingInterest,
    now
  })

  const items = []
  if (wallet.rewards.has) {
    items.push({
      id: 'rewards',
      icon: 'stars',
      label: 'Claim pending rewards',
      detail: wallet.rewards.parts.join(' · ') + (wallet.rewards.usd ? ' · ' + wallet.rewards.usd : ''),
      to: walletPath,
      tone: 'positive'
    })
  }
  if (wallet.powerdown.active) {
    items.push({
      id: 'powerdown',
      icon: 'arrow_circle_down',
      label: 'Power-down in progress',
      detail: [wallet.powerdown.nextLabel, wallet.powerdown.countdown].filter(Boolean).join(' · '),
      to: walletPath,
      tone: 'neutral'
    })
  }
  if (wallet.savingsWithdrawals.length) {
    items.push({
      id: 'savings',
      icon: 'savings',
      label: plural(wallet.savingsWithdrawals.length, 'savings withdrawal', 'savings withdrawals'),
      detail: wallet.savingsWithdrawals[0].countdown || 'Check the wallet',
      to: walletPath,
      tone: 'neutral'
    })
  }
  if (wallet.orders.length) {
    items.push({
      id: 'orders',
      icon: 'store',
      label: plural(wallet.orders.length, 'open market order', 'open market orders'),
      detail: 'Review or cancel in the wallet',
      to: walletPath,
      tone: 'neutral'
    })
  }
  if (wallet.conversions.length) {
    items.push({
      id: 'conversions',
      icon: 'cached',
      label: plural(wallet.conversions.length, 'conversion pending', 'conversions pending'),
      detail: wallet.conversions[0].countdown || 'Check the wallet',
      to: walletPath,
      tone: 'neutral'
    })
  }
  if (wallet.interest.claimable) {
    items.push({
      id: 'interest',
      icon: 'trending_up',
      label: 'HBD interest is claimable',
      detail: wallet.interest.nextLabel || 'Claim in the wallet',
      to: walletPath,
      tone: 'positive'
    })
  }
  if (notificationsUnread > 0) {
    items.push({
      id: 'notifications',
      icon: 'notifications',
      label: plural(notificationsUnread, 'unread notification', 'unread notifications'),
      detail: 'Open the inbox to catch up',
      to: '',
      action: 'notifications',
      tone: 'accent'
    })
  }
  if (draftCount > 0) {
    items.push({
      id: 'drafts',
      icon: 'drafts',
      label: plural(draftCount, 'draft waiting', 'drafts waiting'),
      detail: 'Resume or publish from the composer',
      to: '/compose',
      tone: 'neutral'
    })
  }
  if (queuePending > 0) {
    items.push({
      id: 'queue',
      icon: 'playlist_add_check',
      label: plural(queuePending, 'operation waiting to sign', 'operations waiting to sign'),
      detail: 'Review the signing queue',
      to: '',
      action: 'queue',
      tone: 'warning'
    })
  }

  return {
    accountName: name,
    items: items.slice(0, MAX_ITEMS),
    total: items.length,
    hasItems: items.length > 0,
    hiddenCount: Math.max(0, items.length - MAX_ITEMS),
    wallet
  }
}

export default needsAttentionSummary
