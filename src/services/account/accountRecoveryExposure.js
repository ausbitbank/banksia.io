// Recovery exposure and key-reference summaries.

import { normalizeAccountName, parseChainTime } from './accountRecoveryHistory'
import { t } from '../../i18n'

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
      label: t('panicActionsCard.powerDownActive'),
      detail: t('accountRecoveryExposure.powerDown.detail'),
      action: 'cancel-powerdown',
      authority: 'active'
    })
  }
  if (recurring.length) {
    items.push({
      id: 'recurring',
      severity: 'warning',
      label: t('accountRecoveryExposure.recurring.label', { count: recurring.length }),
      detail: t('accountRecoveryExposure.recurring.detail'),
      action: 'review-recurring',
      authority: 'active'
    })
  }
  if (orders) {
    items.push({
      id: 'orders',
      severity: 'info',
      label: t('accountRecoveryExposure.orders.label', { count: orders }),
      detail: t('accountRecoveryExposure.orders.detail'),
      action: 'review-orders',
      authority: 'active'
    })
  }
  if (savings) {
    items.push({
      id: 'savings',
      severity: 'info',
      label: t('accountRecoveryExposure.savings.label', { count: savings }),
      detail: t('accountRecoveryExposure.savings.detail'),
      action: 'review-savings',
      authority: 'active'
    })
  }
  if (proxy) {
    items.push({
      id: 'proxy',
      severity: 'info',
      label: t('panicActionsCard.votingProxySet'),
      detail: t('accountRecoveryExposure.proxy.detail', { proxy }),
      action: 'clear-proxy',
      authority: 'active'
    })
  }
  if (externalRoutes.length) {
    items.push({
      id: 'withdraw-routes',
      severity: 'warning',
      label: t('accountRecoveryExposure.withdrawRoutes.label'),
      detail: t('accountRecoveryExposure.withdrawRoutes.detail', {
        routes: externalRoutes.map(route => {
          const destination = normalizeAccountName(route.to_account || route.to)
          const percent = Number(route.percent) / 100
          return route.auto_vest
            ? t('accountRecoveryExposure.withdrawRoutes.segmentVest', { percent, account: destination })
            : t('accountRecoveryExposure.withdrawRoutes.segment', { percent, account: destination })
        }).join(', ')
      }),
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


/**
 * Recovery-specific findings. General authority-risk findings stay in
 * `authorityRisk`; this function adds the time-sensitive recovery context.
 */
