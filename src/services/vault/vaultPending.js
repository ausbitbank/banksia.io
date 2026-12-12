// Read-only pending-grant detector for the account menu.
//
// This does not issue anything. It gives the creator a visible badge on any
// Banksia page ("N subscribers need a grant") and links to the dashboard, where
// the existing manual/auto-issue flow does the signing. Relay-authored bulletins
// are included so a delegated grant is never reported as pending. Results are
// cached briefly so opening the menu repeatedly does not hammer Hive.

import { normalizeAccountName } from 'src/utils/primitives'

import { fetchAccount, fetchAccountHistoryFiltered, fetchPostContent } from '../chain/chainData'
import { collectAccountHistory, VAULT_HISTORY_FILTER, vaultHistorySince } from '../account/accountHistory'
import { readVaultSettings, vaultIsConfigured } from './vaultSettings'
import { deriveVaultPlan, parseVaultProduct } from './vaultProduct'
import { parseProductRef } from '../shop/shopOrders'
import { subscriberRows } from './vaultBulletin'
import { loadBulletinEntries, resolveBulletin, verifyBulletin } from './vaultUnlock'
import { readerKeyThumbprint } from './vaultCrypto'
import { ignoreError } from 'src/utils/bestEffort'

const CACHE_MS = 60 * 1000
const STALE_MS = 10 * 60 * 1000
const PENDING_WINDOW_MS = 24 * 60 * 60 * 1000
const cache = new Map()

function remember (name, count, now) {
  cache.set(name, { at: now, count })
  return count
}

/**
 * Keep showing the last good count while a read is failing, so a flaky Hive
 * node does not make the badge blink between "N pending" and nothing. The
 * fallback expires so a genuinely stale badge cannot live forever.
 */
function lastKnown (name, now) {
  const cached = cache.get(name)
  return cached && now - cached.at < STALE_MS ? cached.count : 0
}

/**
 * Count active subscribers whose current grant is missing or expires within a
 * day. Returns 0 for blogs without Vault or on any read failure; a notification
 * badge must never break the account menu.
 */
export async function getPendingGrantCount (account, { force = false, now = Date.now() } = {}) {
  const name = normalizeAccountName(account)
  if (!name) return 0
  const cached = cache.get(name)
  if (!force && cached && now - cached.at < CACHE_MS) return cached.count
  try {
    const full = await fetchAccount(name, { force: true })
    if (!full) return remember(name, 0, now)
    const vault = readVaultSettings(full)
    if (!vaultIsConfigured(vault.settings)) return remember(name, 0, now)
    const ref = parseProductRef(vault.settings.product)
    if (!ref) return remember(name, 0, now)
    const productPost = await fetchPostContent(ref.author, ref.permlink, { force: true })
    const product = parseVaultProduct(productPost)
    if (!product || product.status !== 1 || product.author !== name) return remember(name, 0, now)
    const plan = deriveVaultPlan(productPost, {
      fallback: {
        executions: vault.settings.executions,
        container: vault.settings.container,
        archive: vault.settings.archive
      }
    })
    if (!plan) return remember(name, 0, now)

    const history = await collectAccountHistory({
      account: name,
      fetchPage: (accountName, options) => fetchAccountHistoryFiltered(accountName, {
        ...options,
        ...VAULT_HISTORY_FILTER
      }),
      pages: 10,
      since: vaultHistorySince(now, 400)
    })
    const rows = subscriberRows(history.rows, plan, { now })
    if (!rows.length) {
      cache.set(name, { at: now, count: 0 })
      return 0
    }
    const rkts = []
    for (const row of rows) {
      try {
        rkts.push(await readerKeyThumbprint(row.readerKey))
      } catch {
        // A malformed key is counted as pending by the loop below.
        ignoreError()
      }
    }

    const resolved = await resolveBulletin({ blog: name, settings: vault.settings, force: true, allowRelay: true })
    if (!resolved) return lastKnown(name, now)
    const verified = await verifyBulletin({ bulletin: resolved.bulletin, allowDelegation: true })
    if (!verified.ok) return lastKnown(name, now)
    const merged = await loadBulletinEntries({ bulletin: resolved.bulletin, readerRkts: rkts })
    if (!merged) return lastKnown(name, now)
    const entries = Array.isArray(merged.entries) ? merged.entries : []
    const wantedTier = String(plan.tier || 'member').trim() || 'member'

    let count = 0
    for (const row of rows) {
      if (row.active === false) continue
      let rkt = ''
      try {
        rkt = await readerKeyThumbprint(row.readerKey)
      } catch {
        continue
      }
      const entry = entries.find(item => item.rkt === rkt &&
        (String(item.tier || '').trim() || 'member') === wantedTier)
      const expiry = entry ? Date.parse(entry.expires) : 0
      if (!entry || !Number.isFinite(expiry) || expiry <= now + PENDING_WINDOW_MS) count++
    }
    cache.set(name, { at: now, count })
    return count
  } catch {
    return lastKnown(name, now)
  }
}

export function clearPendingGrantCache (account = null) {
  const name = normalizeAccountName(account)
  if (name) cache.delete(name)
  else cache.clear()
}
