// Pure action builders for dashboard widgets.
//
// A widget never signs and never touches key material. It builds one of these
// descriptors, shows the authority and the exact operation in a confirmation
// dialog, and only then pushes the operation onto the normal signing queue.
//
// Everything here is deterministic so the operation shape can be unit tested
// without a node or a wallet. The builders mirror the wallet page exactly:
// claiming HBD interest is still the same transfer/cancel pair the wallet uses.

import { keyRequirement } from './queue/queue'
import { parseAmount } from './witness/witnesses'
import { t } from '../i18n'

const ACCOUNT_NAME = /^[a-z0-9][a-z0-9.-]{1,15}$/

function accountName (value) {
  const name = String(value || '').trim().replace(/^@/, '').toLowerCase()
  return ACCOUNT_NAME.test(name) ? name : ''
}

function authority (key) {
  const requirement = keyRequirement(key === 'active' ? 'active' : 'posting')
  return {
    key,
    label: requirement.label,
    shortLabel: requirement.shortLabel,
    color: requirement.color,
    icon: requirement.icon,
    detail: requirement.detail
  }
}

function action ({
  id,
  label,
  icon,
  key,
  operations,
  summary,
  details = []
}) {
  if (!Array.isArray(operations) || operations.length === 0) return null
  return {
    id,
    label,
    icon,
    authority: authority(key),
    operations,
    summary,
    details: details.filter(Boolean)
  }
}

/**
 * Claim pending author/curation rewards with posting authority.
 * Returns null when there is nothing to claim so the UI cannot queue a no-op.
 */
export function claimRewardsAction (account, record) {
  const name = accountName(account)
  if (!name || !record) return null
  const hive = parseAmount(record.reward_hive_balance)
  const hbd = parseAmount(record.reward_hbd_balance)
  const vests = String(record.reward_vesting_balance || '0.000000 VESTS')
  if (hive <= 0 && hbd <= 0 && parseFloat(vests) <= 0) return null

  return action({
    id: 'claimRewards',
    get label () { return t('widgetActions.claimRewards.label') },
    icon: 'redeem',
    key: 'posting',
    operations: [['claim_reward_balance', {
      account: name,
      reward_hive: record.reward_hive_balance || '0.000 HIVE',
      reward_hbd: record.reward_hbd_balance || '0.000 HBD',
      reward_vests: vests
    }]],
    summary: t('widgetActions.claimRewards.summary', { name }),
    details: [
      hive > 0 ? hive.toFixed(3) + ' HIVE' : null,
      hbd > 0 ? hbd.toFixed(3) + ' HBD' : null,
      parseFloat(vests) > 0 ? vests + ' (Hive Power)' : null
    ]
  })
}

/**
 * Claim HBD savings interest with active authority.
 *
 * Hive pays savings interest when the savings balance is touched, so the
 * wallet claims it with a 0.001 HBD transfer to self followed by a cancel. The
 * pair must stay together; the queue signs both.
 */
export function claimInterestAction (account) {
  const name = accountName(account)
  if (!name) return null
  const requestId = 42069420
  return action({
    id: 'claimInterest',
    get label () { return t('widgetActions.claimInterest.label') },
    icon: 'trending_up',
    key: 'active',
    operations: [
      ['transfer_from_savings', {
        from: name,
        to: name,
        request_id: requestId,
        amount: '0.001 HBD',
        memo: 'Claiming HBD interest'
      }],
      ['cancel_transfer_from_savings', { from: name, request_id: requestId }]
    ],
    summary: t('widgetActions.claimInterest.summary'),
    details: [t('widgetActions.claimInterest.detail')]
  })
}

/** Cancel the active power-down with active authority. */
export function cancelPowerdownAction (account) {
  const name = accountName(account)
  if (!name) return null
  return action({
    id: 'cancelPowerdown',
    get label () { return t('widgetActions.cancelPowerdown.label') },
    icon: 'cancel',
    key: 'active',
    operations: [['withdraw_vesting', { account: name, vesting_shares: '0.000000 VESTS' }]],
    summary: t('widgetActions.cancelPowerdown.summary', { name }),
    details: [t('widgetActions.cancelPowerdown.detail')]
  })
}

function actionId (value) {
  if (value === null || value === undefined || value === '') return null
  const id = Number(value)
  return Number.isInteger(id) && id >= 0 ? id : null
}

/** Cancel one pending savings withdrawal with active authority. */
export function cancelSavingsWithdrawalAction (account, requestId) {
  const name = accountName(account)
  const id = actionId(requestId)
  if (!name || id === null) return null
  return action({
    id: 'cancelSavings-' + id,
    get label () { return t('common.cancel') },
    icon: 'cancel',
    key: 'active',
    operations: [['cancel_transfer_from_savings', { from: name, request_id: id }]],
    summary: t('widgetActions.cancelSavings.summary', { id }),
    details: [t('widgetActions.cancelSavings.detail')]
  })
}

/** Cancel one open market order with active authority. */
export function cancelOrderAction (account, orderId) {
  const name = accountName(account)
  const id = actionId(orderId)
  if (!name || id === null) return null
  return action({
    id: 'cancelOrder-' + id,
    get label () { return t('common.cancel') },
    icon: 'cancel',
    key: 'active',
    operations: [['limit_order_cancel', { owner: name, orderid: id }]],
    summary: t('widgetActions.cancelOrder.summary', { id }),
    details: [t('widgetActions.cancelOrder.detail')]
  })
}

/** Human-readable operation name for the confirmation dialog. */
export function operationLabel (operation) {
  const name = Array.isArray(operation) ? String(operation[0] || '') : ''
  return name ? name.replace(/_/g, ' ') : t('widgetActions.operation')
}
