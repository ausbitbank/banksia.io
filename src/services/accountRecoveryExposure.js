// Recovery exposure and key-reference summaries.

import { normalizeAccountName, parseChainTime } from './accountRecoveryHistory'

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


/**
 * Recovery-specific findings. General authority-risk findings stay in
 * `authorityRisk`; this function adds the time-sensitive recovery context.
 */
