// Pure helpers for the saved-account portfolio on the Accounts page.
//
// The Accounts page only knows usernames from local storage. This module turns
// public account rows and global properties into per-account portfolios and
// combined totals, keeping the network and presentation layers separate.

import { buildPortfolio, toNumber } from './wallet'

function accountFor (accountData, username) {
  if (!accountData) return null
  const wanted = String(username).toLowerCase()
  if (Array.isArray(accountData)) {
    return accountData.find(account => String(account?.name || '').toLowerCase() === wanted) || null
  }
  if (typeof accountData.get === 'function') {
    const direct = accountData.get(username)
    if (direct) return direct
    for (const [key, value] of accountData.entries()) {
      if (String(key).toLowerCase() === wanted) return value
    }
    return null
  }
  if (accountData[username]) return accountData[username]
  for (const key of Object.keys(accountData)) {
    if (key.toLowerCase() === wanted) return accountData[key]
  }
  return null
}

/**
 * Aggregate public balances for saved accounts.
 *
 * `accountData` may be a plain object keyed by username or a Map. Missing or
 * failed accounts stay in `rows` with `status: 'failed'` and are excluded from
 * totals, so callers can show a partial result without inventing zero balances.
 */
export function aggregateSavedPortfolios ({
  accounts = [],
  accountData = {},
  globalProps = null,
  hivePriceUsd = 0,
  hbdPriceUsd = 0,
  hiveChange = null,
  hbdChange = null
} = {}) {
  const hivePrice = toNumber(hivePriceUsd)
  const hbdPrice = toNumber(hbdPriceUsd)
  const rows = []
  const totals = {
    liquidHive: 0,
    liquidHbd: 0,
    hp: 0,
    savingsHive: 0,
    savingsHbd: 0,
    totalUsd: 0
  }

  for (const record of Array.isArray(accounts) ? accounts : []) {
    const username = typeof record === 'string' ? record : record?.username
    if (!username) continue
    const account = accountFor(accountData, username)
    if (!account) {
      rows.push({
        username,
        status: 'failed',
        error: 'Public account data unavailable.'
      })
      continue
    }
    const portfolio = buildPortfolio({
      account,
      globalProps,
      hivePriceUsd: hivePrice,
      hbdPriceUsd: hbdPrice,
      hiveChange,
      hbdChange
    })
    rows.push({ username, status: 'ready', portfolio })
    totals.liquidHive += portfolio.liquidHive
    totals.liquidHbd += portfolio.liquidHbd
    totals.hp += portfolio.stakedHive
    totals.savingsHive += portfolio.savingsHive
    totals.savingsHbd += portfolio.savingsHbd
    totals.totalUsd += portfolio.totalUsd
  }

  const readyCount = rows.filter(row => row.status === 'ready').length
  return {
    rows,
    totals,
    readyCount,
    failedCount: rows.length - readyCount,
    hasPrices: hivePrice > 0 && hbdPrice > 0,
    hivePriceUsd: hivePrice,
    hbdPriceUsd: hbdPrice
  }
}
