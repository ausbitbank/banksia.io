// Payout Studio: collaborator split presets, deterministic allocation preview
// and a local settlement ledger.
//
// Everything here is pure except the small localStorage helpers. The module
// never signs, queues or broadcasts: settlement transfers are returned as
// explicit operations that the page asks the user to review and confirm first.
//
// Money is never handled with binary floating point. HIVE/HBD have 3 decimal
// places and sats have 0; amounts are parsed to BigInt base units, allocated
// with the largest-remainder method and formatted back to fixed strings.

import { csvCell } from '../../utils/csv'
import {
  readStoredJson,
  storageRemove,
  storageSetJson
} from '../../utils/storage'
import { parseAmount, vestsToHp } from '../witness/witnesses'

export const HIVE_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
export const MAX_COLLABORATORS = 12
export const SPLIT_TOLERANCE = 0.001

export const ASSET_DECIMALS = { HBD: 3, HIVE: 3, HP: 3, SATS: 0 }
export const SETTLEMENT_ASSETS = ['HBD', 'HIVE']
export const TRANSFER_ASSETS = ['HBD', 'HIVE']

export const PRESETS_PREFIX = 'payoutStudioPresets:'
export const MAX_PRESETS = 24
export const POST_ROWS_PREFIX = 'payoutStudioRows:'
export const MAX_POST_ROWS = 100

export const SETTLEMENT_CSV_COLUMNS = [
  'asset',
  'account',
  'role',
  'percent',
  'amount',
  'from_posts'
]

export const DEFAULT_TRANSFER_MEMO = 'Payout Studio settlement'

// ---------------------------------------------------------------------------
// Accounts, splits and validation
// ---------------------------------------------------------------------------

export function normalizeAccount (value) {
  return String(value || '').trim().toLowerCase()
}

export function isHiveAccount (value) {
  return HIVE_ACCOUNT_RE.test(normalizeAccount(value))
}

function normalizePercent (value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN
  if (typeof value !== 'string') return NaN
  const text = value.trim().replace(/%$/, '').trim()
  if (!text) return NaN
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : NaN
}

function roundTotal (value) {
  return Math.round(value * 1e6) / 1e6
}

/**
 * Trim and type-normalise collaborator rows without dropping invalid ones, so
 * the editor can show them. Completely blank rows are dropped. Percentages
 * that cannot be parsed become NaN and are flagged by `validateSplits`.
 */
export function normalizeSplits (splits) {
  if (!Array.isArray(splits)) return []
  const out = []
  for (const entry of splits) {
    if (!entry || typeof entry !== 'object') continue
    const account = normalizeAccount(entry.account)
    const rawPercent = entry.percent
    const percentBlank = rawPercent === null || rawPercent === undefined || String(rawPercent).trim() === ''
    if (!account && percentBlank) continue
    const row = { account, percent: normalizePercent(rawPercent) }
    const role = String(entry.role || '').trim()
    if (role) row.role = role.slice(0, 32)
    out.push(row)
  }
  return out
}

/** Default split: the payout owner keeps 100%. */
export function defaultSplit (owner) {
  return [{ account: normalizeAccount(owner), percent: 100 }]
}

/**
 * Validate collaborator splits.
 *
 * Rules: valid Hive account names, finite percentages > 0, no duplicate
 * accounts, at most MAX_COLLABORATORS rows, and a total of 100 within
 * SPLIT_TOLERANCE (inclusive).
 */
export function validateSplits (splits, { tolerance = SPLIT_TOLERANCE } = {}) {
  const normalized = normalizeSplits(splits)
  const errors = []

  if (!normalized.length) errors.push('Add at least one collaborator.')
  if (normalized.length > MAX_COLLABORATORS) {
    errors.push('At most ' + MAX_COLLABORATORS + ' collaborators are allowed.')
  }

  const seen = new Set()
  let total = 0
  let allPercentsFinite = true

  normalized.forEach((row, index) => {
    const label = row.account ? '@' + row.account : 'Row ' + (index + 1)
    if (!isHiveAccount(row.account)) {
      errors.push(label + ': enter a valid Hive account name.')
    }
    if (!Number.isFinite(row.percent) || row.percent <= 0) {
      errors.push(label + ': percentage must be a finite number above 0.')
      allPercentsFinite = false
    } else {
      total += row.percent
    }
    if (row.account) {
      if (seen.has(row.account)) {
        errors.push('@' + row.account + ' appears more than once.')
      }
      seen.add(row.account)
    }
  })

  if (normalized.length && allPercentsFinite && Math.abs(total - 100) > tolerance + 1e-9) {
    errors.push('Total split must equal 100% (currently ' + roundTotal(total) + '%).')
  }

  return {
    valid: errors.length === 0,
    errors,
    splits: normalized,
    total: roundTotal(total),
    count: normalized.length
  }
}

// ---------------------------------------------------------------------------
// Preset storage (localStorage, per account, bounded)
// ---------------------------------------------------------------------------

function ownerKey (owner) {
  const account = normalizeAccount(owner)
  return HIVE_ACCOUNT_RE.test(account) ? account : 'guest'
}

export function presetsStorageKey (owner) {
  return PRESETS_PREFIX + ownerKey(owner)
}

export function postRowsStorageKey (owner) {
  return POST_ROWS_PREFIX + ownerKey(owner)
}

function safeTimestamp (value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function sanitizeId (value) {
  return String(value || '').trim().slice(0, 64)
}

function normalizePreset (raw, { now = Date.now() } = {}) {
  if (!raw || typeof raw !== 'object') return null
  const id = sanitizeId(raw.id)
  const name = String(raw.name || '').trim().slice(0, 60)
  if (!id || !name) return null
  const validation = validateSplits(raw.splits)
  if (!validation.valid) return null
  const createdAt = safeTimestamp(raw.createdAt, now)
  const updatedAt = safeTimestamp(raw.updatedAt, createdAt)
  return {
    id,
    name,
    splits: validation.splits.map(split => (
      split.role
        ? { account: split.account, percent: split.percent, role: split.role }
        : { account: split.account, percent: split.percent }
    )),
    createdAt,
    updatedAt
  }
}

function normalizePresetList (list, { now = Date.now() } = {}) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const raw of list) {
    const preset = normalizePreset(raw, { now })
    if (!preset || seen.has(preset.id)) continue
    seen.add(preset.id)
    out.push(preset)
    if (out.length >= MAX_PRESETS) break
  }
  return out
}

export function readPresets (storage, owner, { now = Date.now() } = {}) {
  const stored = readStoredJson(storage, presetsStorageKey(owner), null)
  const list = Array.isArray(stored)
    ? stored
    : Array.isArray(stored?.presets)
      ? stored.presets
      : []
  return normalizePresetList(list, { now })
}

export function writePresets (storage, owner, presets, { now = Date.now() } = {}) {
  const list = normalizePresetList(presets, { now })
  storageSetJson(storage, presetsStorageKey(owner), { version: 1, presets: list })
  return list
}

function uniquePresetId (existing, now) {
  const ids = new Set(existing.map(preset => preset.id))
  const base = 'preset-' + Math.max(0, Math.floor(Number(now) || Date.now())).toString(36)
  if (!ids.has(base)) return base
  let suffix = 2
  while (ids.has(base + '-' + suffix)) suffix += 1
  return base + '-' + suffix
}

/**
 * Create or update a preset for an owner account. Returns the saved preset, or
 * null when the name is blank or the splits are invalid.
 */
export function savePreset (storage, owner, preset = {}, { now = Date.now() } = {}) {
  const name = String(preset?.name || '').trim().slice(0, 60)
  if (!name) return null
  const validation = validateSplits(preset?.splits)
  if (!validation.valid) return null

  const timestamp = safeTimestamp(now, Date.now())
  const existing = readPresets(storage, owner, { now: timestamp })
  const requestedId = sanitizeId(preset?.id)
  const index = requestedId ? existing.findIndex(item => item.id === requestedId) : -1

  let saved
  let next
  if (index >= 0) {
    const previous = existing[index]
    saved = {
      id: previous.id,
      name,
      splits: validation.splits.map(split => (
        split.role
          ? { account: split.account, percent: split.percent, role: split.role }
          : { account: split.account, percent: split.percent }
      )),
      createdAt: previous.createdAt,
      updatedAt: timestamp
    }
    next = existing.slice()
    next[index] = saved
  } else {
    saved = {
      id: requestedId || uniquePresetId(existing, timestamp),
      name,
      splits: validation.splits.map(split => (
        split.role
          ? { account: split.account, percent: split.percent, role: split.role }
          : { account: split.account, percent: split.percent }
      )),
      createdAt: timestamp,
      updatedAt: timestamp
    }
    next = [saved, ...existing].slice(0, MAX_PRESETS)
  }

  writePresets(storage, owner, next, { now: timestamp })
  return saved
}

export function deletePreset (storage, owner, id) {
  const target = sanitizeId(id)
  if (!target) return readPresets(storage, owner)
  const next = readPresets(storage, owner).filter(preset => preset.id !== target)
  return writePresets(storage, owner, next)
}

// ---------------------------------------------------------------------------
// Amounts (BigInt base units)
// ---------------------------------------------------------------------------

export function normalizeAsset (asset) {
  const value = String(asset || '').trim().toUpperCase()
  if (!(value in ASSET_DECIMALS)) {
    throw new Error('Unsupported asset "' + String(asset || '') + '". Use HBD, HIVE, HP or SATS.')
  }
  return value
}

export function assetDecimals (asset) {
  return ASSET_DECIMALS[normalizeAsset(asset)]
}

function numberToPlain (value) {
  const text = String(value).trim()
  if (!/[eE]/.test(text)) return text
  const [mantissa, exponentText] = text.split(/[eE]/)
  const exponent = Number(exponentText)
  const negative = mantissa.startsWith('-')
  const unsigned = negative ? mantissa.slice(1) : mantissa
  const [intPart, fracPart = ''] = unsigned.split('.')
  const digits = intPart + fracPart
  const point = intPart.length + exponent
  let plain
  if (point <= 0) plain = '0.' + '0'.repeat(-point) + digits
  else if (point >= digits.length) plain = digits + '0'.repeat(point - digits.length)
  else plain = digits.slice(0, point) + '.' + digits.slice(point)
  return (negative ? '-' : '') + plain
}

/**
 * Parse an amount into BigInt base units for an asset.
 *
 * Accepts numbers, numeric strings and strings with a matching asset suffix
 * ("1.250 HBD"). More decimal places than the asset supports is an error, not
 * a silent round; that keeps transfer operations chain-exact.
 */
export function parseAssetAmount (value, asset, { allowNegative = false } = {}) {
  const normalizedAsset = normalizeAsset(asset)
  const decimals = ASSET_DECIMALS[normalizedAsset]

  let text
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Amount must be a finite number.')
    text = numberToPlain(value)
  } else if (typeof value === 'string') {
    text = value.trim()
  } else {
    throw new Error('Enter a ' + normalizedAsset + ' amount.')
  }
  if (!text) throw new Error('Enter a ' + normalizedAsset + ' amount.')

  const match = text.match(/^([+-]?\d+)(?:\.(\d+))?(?:\s*([A-Za-z]+))?$/)
  if (!match) throw new Error('Enter a valid ' + normalizedAsset + ' amount.')
  const suffix = match[3] ? match[3].toUpperCase() : ''
  if (suffix && suffix !== normalizedAsset) {
    throw new Error('Asset mismatch: expected ' + normalizedAsset + ', got ' + suffix + '.')
  }

  const negative = match[1].startsWith('-')
  if (negative && !allowNegative) throw new Error('Amount cannot be negative.')
  const intPart = match[1].replace(/^[+-]/, '')
  const fracPart = match[2] || ''
  if (fracPart.length > decimals) {
    throw new Error(
      decimals === 0
        ? normalizedAsset + ' amounts must be whole numbers.'
        : normalizedAsset + ' supports at most ' + decimals + ' decimal places.'
    )
  }
  const digits = intPart + fracPart.padEnd(decimals, '0')
  const units = BigInt(digits)
  return negative ? -units : units
}

export function formatBaseUnits (units, asset) {
  const normalizedAsset = normalizeAsset(asset)
  const decimals = ASSET_DECIMALS[normalizedAsset]
  const value = typeof units === 'bigint' ? units : BigInt(units)
  const negative = value < 0n
  const abs = negative ? -value : value
  if (decimals === 0) return (negative ? '-' : '') + abs.toString()
  const padded = abs.toString().padStart(decimals + 1, '0')
  const intPart = padded.slice(0, -decimals)
  const fracPart = padded.slice(-decimals)
  return (negative ? '-' : '') + intPart + '.' + fracPart
}

function percentScaled (percent) {
  const scaled = BigInt(Math.round(percent * 1e6))
  return scaled > 0n ? scaled : 1n
}

function allocateUnits (totalUnits, splits) {
  const total = typeof totalUnits === 'bigint' ? totalUnits : BigInt(totalUnits)
  const weights = splits.map(split => percentScaled(split.percent))
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0n)
  const units = []
  const remainders = []
  let allocated = 0n
  let largestRemainder = 0n

  splits.forEach((split, index) => {
    const numerator = total * weights[index]
    const base = numerator / weightSum
    const remainder = numerator % weightSum
    units.push(base)
    remainders.push(remainder)
    allocated += base
    if (remainder > largestRemainder) largestRemainder = remainder
  })

  const leftover = total - allocated
  const extra = new Set()
  if (leftover > 0n) {
    // Largest fractional remainder first; ties broken by account so the
    // result is deterministic regardless of input order.
    const order = splits
      .map((split, index) => ({ index, account: split.account, remainder: remainders[index] }))
      .sort((a, b) => {
        if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1
        return a.account < b.account ? -1 : a.account > b.account ? 1 : 0
      })
    const count = Number(leftover < BigInt(splits.length) ? leftover : BigInt(splits.length))
    for (let i = 0; i < count; i += 1) {
      const index = order[i].index
      units[index] += 1n
      extra.add(index)
    }
  }

  return {
    units,
    extra,
    remainderUnits: leftover,
    largestRemainder
  }
}

/**
 * Allocate a payout amount across splits using largest-remainder rounding.
 *
 * The returned share amounts always sum to the total exactly in base units.
 * Leftover units go to the largest fractional remainders, with ties broken by
 * account name.
 */
export function allocatePayout ({
  amount = 0,
  asset = 'HBD',
  splits = [],
  rounding = 'largest-remainder'
} = {}) {
  if (rounding !== 'largest-remainder') {
    throw new Error('Unsupported rounding mode "' + String(rounding) + '".')
  }
  const normalizedAsset = normalizeAsset(asset)
  const validation = validateSplits(splits)
  if (!validation.valid) {
    throw new Error('Invalid splits: ' + validation.errors.join(' '))
  }

  const totalUnits = parseAssetAmount(amount, normalizedAsset)
  const allocation = allocateUnits(totalUnits, validation.splits)
  const totalText = formatBaseUnits(totalUnits, normalizedAsset)
  const remainderAccounts = []

  const shares = validation.splits.map((split, index) => {
    const units = allocation.units[index]
    const amountText = formatBaseUnits(units, normalizedAsset)
    if (allocation.extra.has(index)) remainderAccounts.push(split.account)
    return {
      account: split.account,
      ...(split.role ? { role: split.role } : {}),
      percent: split.percent,
      units: units.toString(),
      amount: Number(amountText),
      amountText,
      asset: normalizedAsset
    }
  })

  return {
    asset: normalizedAsset,
    decimals: ASSET_DECIMALS[normalizedAsset],
    rounding,
    totalUnits: totalUnits.toString(),
    total: Number(totalText),
    totalText,
    remainderUnits: allocation.remainderUnits.toString(),
    remainderText: formatBaseUnits(allocation.remainderUnits, normalizedAsset),
    remainderAccounts,
    shares
  }
}

/**
 * Live preview for a pending or settled post payout.
 *
 * `payout` may be a number/string, "12.345 HBD", `{ amount, asset }` or an
 * object with HIVE/HBD/SATS fields. No price conversion is attempted.
 */
export function previewPayout ({ payout = 0, splits = [], asset = null, rounding = 'largest-remainder' } = {}) {
  let amount = payout
  let resolvedAsset = asset

  if (payout && typeof payout === 'object') {
    if (payout.asset) resolvedAsset = payout.asset
    if (payout.amount !== undefined) {
      amount = payout.amount
    } else if (resolvedAsset && payout[String(resolvedAsset).toUpperCase()] !== undefined) {
      amount = payout[String(resolvedAsset).toUpperCase()]
    } else if (payout.HBD !== undefined) {
      amount = payout.HBD
      resolvedAsset = resolvedAsset || 'HBD'
    } else if (payout.HIVE !== undefined) {
      amount = payout.HIVE
      resolvedAsset = resolvedAsset || 'HIVE'
    } else if (payout.SATS !== undefined) {
      amount = payout.SATS
      resolvedAsset = resolvedAsset || 'SATS'
    } else {
      amount = 0
    }
  } else if (typeof payout === 'string') {
    const match = payout.trim().match(/^([+-]?\d+(?:\.\d+)?)(?:\s*([A-Za-z]+))?$/)
    if (match) {
      amount = match[1]
      if (!resolvedAsset && match[2]) resolvedAsset = match[2]
    }
  }

  const finalAsset = normalizeAsset(resolvedAsset || 'HBD')
  const allocation = allocatePayout({ amount, asset: finalAsset, splits, rounding })
  return { ...allocation, payout: { amount: allocation.totalText, asset: finalAsset } }
}

// ---------------------------------------------------------------------------
// Post payout rows (local persistence + normalisation)
// ---------------------------------------------------------------------------

function bareAccount (value) {
  return normalizeAccount(value).replace(/^@/, '')
}

/**
 * True for top-level posts authored by `owner`. Bridge blog feeds include
 * reblogs (author is someone else, reblogged_by includes the owner) and can
 * include comments; neither belongs in the owner's payout ledger.
 */
export function isAuthoredPost (post, owner) {
  const account = bareAccount(owner)
  if (!account || !post || typeof post !== 'object') return false
  if (bareAccount(post.author) !== account) return false
  if (String(post.parent_author || '').trim()) return false
  const depth = Number(post.depth)
  return !(Number.isFinite(depth) && depth > 0)
}

/** HBD per HIVE from a condenser median history price `{ base, quote }`. */
export function hivePriceFromMedian (median) {
  const base = parseAmount(median?.base)
  const quote = parseAmount(median?.quote)
  if (!(base > 0) || !(quote > 0)) return 0
  return base / quote
}

/**
 * Index `author_reward` account-history rows by `author/permlink`.
 * Returns a Map of exact chain payouts: `{ HIVE, HBD, VESTS }`.
 */
export function indexAuthorRewards (rows) {
  const rewards = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    const tx = Array.isArray(row) ? row[1] : row
    const op = Array.isArray(tx?.op) ? tx.op : Array.isArray(tx) ? tx : null
    if (!op || op[0] !== 'author_reward') continue
    const data = op[1] || {}
    const author = bareAccount(data.author)
    const permlink = String(data.permlink || '').trim()
    if (!author || !permlink) continue
    rewards.set(author + '/' + permlink, {
      HIVE: parseAmount(data.hive_payout),
      HBD: parseAmount(data.hbd_payout),
      VESTS: parseAmount(data.vesting_payout)
    })
  }
  return rewards
}

function estimateAuthorPayoutHbd (post) {
  const beneficiaryWeight = (Array.isArray(post?.beneficiaries) ? post.beneficiaries : [])
    .reduce((sum, item) => sum + parseAmount(item?.weight), 0)
  const beneficiaryShare = Math.min(1, Math.max(0, beneficiaryWeight / 10000))
  // Half of the post payout goes to curators; beneficiaries come out of the author half.
  // Bridge's author_payout_value already includes the author half before beneficiaries.
  const authorPaid = parseAmount(post?.author_payout_value)
  if (authorPaid > 0) return authorPaid * (1 - beneficiaryShare)
  if (post?.is_paidout === true) return 0
  const pending = parseAmount(post?.pending_payout_value) || parseAmount(post?.payout)
  if (!(pending > 0)) return 0
  return pending * 0.5 * (1 - beneficiaryShare)
}

/**
 * Resolve a post's author reward into HIVE (liquid), HBD and HP.
 *
 * Paid posts use the exact `author_reward` operation when available. A paid
 * post without that operation is reported as `status: 'unknown'`: its current
 * `percent_hbd`, `hdb_print_rate` and price do not describe the historical
 * split, so no HIVE/HBD/HP amounts are inferred for it.
 *
 * Pending posts are estimated from the post's HBD-denominated pending payout,
 * `percent_hbd` (where 20000 = 100% of the liquid half; the other half is
 * always HP), `hbd_print_rate` (the HBD share of the liquid half; the rest is
 * paid as liquid HIVE) and the current HBD-per-HIVE median price, and returned
 * with `status: 'estimate'`.
 *
 * Returns null when a pending estimate is needed but no valid price was
 * supplied.
 */
export function resolvePostRewardBreakdown (post, {
  authorReward = null,
  globalProps = null,
  price = 0
} = {}) {
  if (authorReward) {
    return {
      status: 'exact',
      HIVE: Math.max(0, parseAmount(authorReward.HIVE)),
      HBD: Math.max(0, parseAmount(authorReward.HBD)),
      HP: Math.max(0, vestsToHp(authorReward.VESTS, globalProps))
    }
  }

  const postIsPaid = post?.is_paidout === true || parseAmount(post?.author_payout_value) > 0
  if (postIsPaid) {
    const authorPayoutHbd = estimateAuthorPayoutHbd(post)
    return {
      status: 'unknown',
      HIVE: null,
      HBD: null,
      HP: null,
      authorPayoutHbd: authorPayoutHbd > 0 ? authorPayoutHbd : parseAmount(post?.author_payout_value)
    }
  }

  const authorPayoutHbd = estimateAuthorPayoutHbd(post)
  if (!(authorPayoutHbd > 0)) return { status: 'none', HIVE: 0, HBD: 0, HP: 0 }

  const pricePerHive = Number(price)
  if (!(pricePerHive > 0)) return null

  const rawPercent = post?.percent_hbd
  const percentHbd = rawPercent === null || rawPercent === undefined || String(rawPercent).trim() === ''
    ? 10000
    : parseAmount(rawPercent)
  const liquidFraction = Math.min(0.5, Math.max(0, percentHbd / 20000))
  const printRate = Math.min(1, Math.max(0, parseAmount(globalProps?.hbd_print_rate) / 10000))
  const liquidHbdValue = authorPayoutHbd * liquidFraction
  const hbd = liquidHbdValue * printRate
  const hive = (liquidHbdValue - hbd) / pricePerHive
  const hp = (authorPayoutHbd - liquidHbdValue) / pricePerHive

  return {
    status: 'estimate',
    HIVE: Math.max(0, hive),
    HBD: Math.max(0, hbd),
    HP: Math.max(0, hp)
  }
}

function normalizePayoutValues (entry) {
  const rawPayout = entry?.payout && typeof entry.payout === 'object' ? entry.payout : {}
  const payout = {}
  const sources = [
    ['HIVE', rawPayout.HIVE ?? entry.HIVE ?? entry.hive],
    ['HBD', rawPayout.HBD ?? entry.HBD ?? entry.hbd],
    ['HP', rawPayout.HP ?? entry.HP ?? entry.hp],
    ['USD', rawPayout.USD ?? entry.USD ?? entry.usd]
  ]
  for (const [asset, value] of sources) {
    if (value === null || value === undefined) continue
    const text = String(value).trim()
    if (text) payout[asset] = text
  }
  return payout
}

export function normalizePostPayoutRows (rows, { limit = MAX_POST_ROWS } = {}) {
  if (!Array.isArray(rows)) return []
  const out = []
  for (const entry of rows) {
    if (!entry || typeof entry !== 'object') continue
    const author = normalizeAccount(entry.author)
    const permlink = String(entry.permlink || '').trim()
    const createdAt = String(entry.createdAt ?? entry.created ?? entry.created_at ?? '').trim()
    const payout = normalizePayoutValues(entry)
    if (!author && !permlink && !Object.keys(payout).length) continue
    out.push({ author, permlink, createdAt, payout })
    if (out.length >= limit) break
  }
  return out
}

export function readSavedPostRows (storage, owner) {
  const stored = readStoredJson(storage, postRowsStorageKey(owner), null)
  const list = Array.isArray(stored)
    ? stored
    : Array.isArray(stored?.rows)
      ? stored.rows
      : []
  return normalizePostPayoutRows(list)
}

export function savePostPayoutRows (storage, owner, rows) {
  const list = normalizePostPayoutRows(rows)
  storageSetJson(storage, postRowsStorageKey(owner), { version: 1, rows: list })
  return list
}

export function clearSavedPostRows (storage, owner) {
  storageRemove(storage, postRowsStorageKey(owner))
}

// ---------------------------------------------------------------------------
// Settlement ledger
// ---------------------------------------------------------------------------

function toTimestamp (value, fallback = Date.now()) {
  if (value instanceof Date) {
    const ms = value.getTime()
    return Number.isFinite(ms) ? ms : fallback
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

/**
 * Read a settlement payout field leniently: chain amounts can carry more
 * decimals than the asset's transfer precision, so values are rounded half-up
 * to the asset's base units. Returns `{ status, units }` where status is
 * 'missing' | 'zero' | 'positive' | 'invalid'.
 */
function readPayoutField (raw, asset) {
  if (raw === null || raw === undefined) return { status: 'missing', units: 0n }
  if (typeof raw === 'string' && raw.trim() === '') return { status: 'missing', units: 0n }
  let text
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { status: 'invalid', units: 0n }
    text = numberToPlain(raw)
  } else if (typeof raw === 'string') {
    text = raw.trim()
  } else {
    return { status: 'invalid', units: 0n }
  }
  const match = text.match(/^([+-]?\d+)(?:\.(\d+))?(?:\s*([A-Za-z]+))?$/)
  if (!match) return { status: 'invalid', units: 0n }
  const suffix = match[3] ? match[3].toUpperCase() : ''
  if (suffix && suffix !== asset) return { status: 'invalid', units: 0n }
  if (match[1].startsWith('-')) return { status: 'invalid', units: 0n }

  const decimals = ASSET_DECIMALS[asset]
  const intPart = match[1].replace(/^\+/, '')
  let fracPart = match[2] || ''
  let units
  if (fracPart.length > decimals) {
    const roundDigit = Number(fracPart[decimals] || '0')
    fracPart = fracPart.slice(0, decimals)
    units = BigInt(intPart + fracPart.padEnd(decimals, '0'))
    if (roundDigit >= 5) units += 1n
  } else {
    units = BigInt(intPart + fracPart.padEnd(decimals, '0'))
  }
  if (units === 0n) return { status: 'zero', units: 0n }
  return { status: 'positive', units }
}

function readUsdPayout (raw) {
  if (raw === null || raw === undefined) return null
  const text = typeof raw === 'number'
    ? (Number.isFinite(raw) ? numberToPlain(raw) : '')
    : String(raw).trim()
  if (!text) return null
  const match = text.match(/^([+]?\d+(?:\.\d+)?)(?:\s*([A-Za-z]+))?$/)
  if (!match) return null
  const suffix = match[2] ? match[2].toUpperCase() : ''
  if (suffix && suffix !== 'USD') return null
  const numeric = Number(match[1])
  if (!Number.isFinite(numeric) || numeric <= 0) return null
  return match[1]
}

function splitShares (allocation, splits, asset) {
  return splits.map((split, index) => {
    const units = allocation.units[index]
    const amountText = formatBaseUnits(units, asset)
    return {
      account: split.account,
      ...(split.role ? { role: split.role } : {}),
      percent: split.percent,
      units: units.toString(),
      amount: Number(amountText),
      amountText,
      asset,
      gotRemainder: allocation.extra.has(index)
    }
  })
}

/**
 * Compute collaborator settlement rows from post payout rows.
 *
 * Posts must provide `{ author, permlink, createdAt, payout: { HIVE?, HBD?,
 * USD? } }`. Zero and unsupported payouts are ignored; missing payout rows are
 * reported in `missing`; USD values are reported in `notConverted` and are
 * never converted using an invented price.
 */
export function computeSettlements ({
  posts = [],
  splits = [],
  presetId = null,
  account = null,
  now = Date.now()
} = {}) {
  const validation = validateSplits(splits)
  if (!validation.valid) {
    throw new Error('Invalid splits: ' + validation.errors.join(' '))
  }
  const normalizedSplits = validation.splits
  const generatedAt = toTimestamp(now)
  const list = Array.isArray(posts) ? posts.filter(post => post && typeof post === 'object') : []

  const aggregates = new Map()
  const activeAssets = new Set()
  const assetTotals = new Map()
  const entries = []
  const missing = []
  const notConverted = []
  const ignored = []

  for (const post of list) {
    const author = normalizeAccount(post.author)
    const permlink = String(post.permlink || '').trim()
    const createdAt = String(post.createdAt ?? post.created ?? post.created_at ?? '').trim()
    const ref = { author, permlink, createdAt }

    if (!author && !permlink) {
      ignored.push({ ...ref, reason: 'Missing author and permlink.' })
      continue
    }

    const hasPayout = post.payout && typeof post.payout === 'object'
    if (!hasPayout) {
      missing.push({ ...ref, reason: 'No payout values provided.' })
      continue
    }

    const fieldResults = {}
    for (const asset of SETTLEMENT_ASSETS) {
      fieldResults[asset] = readPayoutField(post.payout[asset], asset)
    }
    const hpField = readPayoutField(post.payout.HP, 'HP')
    const usdPayout = readUsdPayout(post.payout.USD)

    const knownKeys = new Set(['HBD', 'HIVE', 'HP', 'USD'])
    let hasUnknown = false
    for (const key of Object.keys(post.payout)) {
      if (knownKeys.has(key)) continue
      const raw = post.payout[key]
      if (raw === null || raw === undefined || String(raw).trim() === '' || Number(raw) === 0) continue
      hasUnknown = true
      ignored.push({ ...ref, asset: key, reason: 'Unsupported payout asset: ' + key + '.' })
    }

    let settledForPost = false
    for (const asset of SETTLEMENT_ASSETS) {
      const field = fieldResults[asset]
      if (field.status === 'invalid') {
        ignored.push({ ...ref, asset, reason: 'Invalid ' + asset + ' payout value.' })
        continue
      }
      if (field.status !== 'positive') continue

      settledForPost = true
      activeAssets.add(asset)
      const allocation = allocateUnits(field.units, normalizedSplits)
      const shares = splitShares(allocation, normalizedSplits, asset)
      entries.push({
        ...ref,
        asset,
        payoutUnits: field.units.toString(),
        payoutText: formatBaseUnits(field.units, asset),
        shares
      })

      const total = assetTotals.get(asset) || { units: 0n, posts: 0 }
      total.units += field.units
      total.posts += 1
      assetTotals.set(asset, total)

      shares.forEach((share, index) => {
        const split = normalizedSplits[index]
        const key = asset + ':' + split.account
        const aggregate = aggregates.get(key) || {
          asset,
          account: split.account,
          role: split.role || '',
          percent: split.percent,
          units: 0n,
          fromPosts: 0
        }
        const units = BigInt(share.units)
        aggregate.units += units
        if (units > 0n) aggregate.fromPosts += 1
        aggregates.set(key, aggregate)
      })
    }

    if (hpField.status === 'invalid') {
      ignored.push({ ...ref, asset: 'HP', reason: 'Invalid HP payout value.' })
    } else if (hpField.status === 'positive') {
      ignored.push({ ...ref, asset: 'HP', reason: 'HP is staked and cannot be transferred; delegate HP separately.' })
    }

    if (usdPayout) {
      notConverted.push({
        ...ref,
        asset: 'USD',
        amount: usdPayout,
        reason: 'USD payouts are not converted to HIVE or HBD; no price conversion is applied.'
      })
    }

    const knownPresent = SETTLEMENT_ASSETS.some(asset => fieldResults[asset].status !== 'missing')
      || hpField.status !== 'missing'
      || Boolean(usdPayout)
    const invalidKnown = SETTLEMENT_ASSETS.some(asset => fieldResults[asset].status === 'invalid')
      || hpField.status === 'invalid'
    const reportedNonTransferable = hpField.status === 'positive' || Boolean(usdPayout)
    if (!settledForPost && !reportedNonTransferable) {
      if (!knownPresent && !hasUnknown) {
        missing.push({ ...ref, reason: 'No payout values provided.' })
      } else if (!invalidKnown && !hasUnknown) {
        ignored.push({ ...ref, reason: 'Zero payout.' })
      }
    }
  }

  const rows = []
  for (const asset of SETTLEMENT_ASSETS) {
    if (!activeAssets.has(asset)) continue
    for (const split of normalizedSplits) {
      const aggregate = aggregates.get(asset + ':' + split.account)
      if (!aggregate || aggregate.units <= 0n) continue
      const amountText = formatBaseUnits(aggregate.units, asset)
      rows.push({
        asset,
        account: aggregate.account,
        role: aggregate.role,
        percent: aggregate.percent,
        units: aggregate.units.toString(),
        amount: Number(amountText),
        amountText,
        fromPosts: aggregate.fromPosts
      })
    }
  }

  const totals = {}
  for (const asset of SETTLEMENT_ASSETS) {
    if (!activeAssets.has(asset)) continue
    const total = assetTotals.get(asset)
    totals[asset] = {
      asset,
      units: total.units.toString(),
      amount: Number(formatBaseUnits(total.units, asset)),
      amountText: formatBaseUnits(total.units, asset),
      posts: total.posts
    }
  }

  return {
    account: account ? normalizeAccount(account) : null,
    presetId: presetId ? String(presetId) : null,
    generatedAt,
    posts: list.length,
    splits: normalizedSplits,
    rows,
    totals,
    entries,
    missing,
    notConverted,
    ignored
  }
}

/** Positive settlement rows from a computeSettlements result (or raw rows). */
export function settlementRows (input) {
  const rows = Array.isArray(input?.rows) ? input.rows : Array.isArray(input) ? input : []
  return rows.filter(row => {
    if (!row || typeof row !== 'object') return false
    if (row.units !== undefined) {
      try {
        return BigInt(row.units) > 0n
      } catch {
        return false
      }
    }
    const value = Number(row.amount)
    return Number.isFinite(value) && value > 0
  })
}

function csvValue (value) {
  return csvCell(value, { quote: false })
}

/** CSV export for settlement rows. Formula-leading cells are neutralised. */
export function settlementsToCsv (input) {
  const rows = settlementRows(input)
  const lines = [SETTLEMENT_CSV_COLUMNS.join(',')]
  for (const row of rows) {
    const amount = row.amountText !== undefined ? row.amountText : row.amount
    const fromPosts = row.fromPosts !== undefined ? row.fromPosts : row.posts
    lines.push([
      row.asset,
      row.account,
      row.role || '',
      row.percent,
      amount,
      fromPosts ?? ''
    ].map(csvValue).join(','))
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// Explicit transfer operations and queue actions (never auto-signed)
// ---------------------------------------------------------------------------

function transferMinUnits (minAmount, asset, cache) {
  if (minAmount === null || minAmount === undefined || String(minAmount).trim() === '') return 0n
  if (cache.has(asset)) return cache.get(asset)
  const units = parseAssetAmount(minAmount, asset)
  cache.set(asset, units)
  return units
}

/**
 * Build explicit Hive transfer operations for settlement rows.
 *
 * The result is plain data; nothing is queued, signed or broadcast here. The
 * sender's own rows are skipped (a settlement transfer to yourself is
 * pointless), amounts must respect asset precision, and rows below minAmount
 * are omitted.
 */
export function settlementTransferOperations ({
  account,
  rows = [],
  asset = null,
  minAmount = '0',
  memo = DEFAULT_TRANSFER_MEMO
} = {}) {
  const sender = normalizeAccount(account)
  if (!isHiveAccount(sender)) throw new Error('Invalid sender account.')

  const targetAsset = asset ? String(asset).trim().toUpperCase() : null
  if (targetAsset && !TRANSFER_ASSETS.includes(targetAsset)) {
    throw new Error('Transfers support HBD or HIVE only.')
  }

  const list = Array.isArray(rows) ? rows : Array.isArray(rows?.rows) ? rows.rows : []
  const minCache = new Map()
  const operations = []
  const sourceMemo = memo === undefined || memo === null ? DEFAULT_TRANSFER_MEMO : String(memo)

  for (const row of list) {
    if (!row || typeof row !== 'object') continue
    const rowAsset = String(row.asset || targetAsset || '').trim().toUpperCase()
    if (targetAsset && rowAsset && rowAsset !== targetAsset) continue
    if (!rowAsset) throw new Error('Settlement row is missing an asset.')
    if (!TRANSFER_ASSETS.includes(rowAsset)) {
      throw new Error('Transfers support HBD or HIVE only.')
    }

    const recipient = normalizeAccount(row.account)
    if (!isHiveAccount(recipient)) throw new Error('Invalid recipient account "' + String(row.account || '') + '".')

    const amountValue = row.amountText !== undefined ? row.amountText : row.amount
    const units = parseAssetAmount(amountValue, rowAsset)
    if (units <= 0n) continue
    if (units < transferMinUnits(minAmount, rowAsset, minCache)) continue
    if (recipient === sender) continue

    operations.push(['transfer', {
      from: sender,
      to: recipient,
      amount: formatBaseUnits(units, rowAsset) + ' ' + rowAsset,
      memo: sourceMemo
    }])
  }

  return operations
}

/** Wrap settlement transfers as active-key signing-queue items. */
export function buildSettlementQueueActions (options = {}) {
  const sender = normalizeAccount(options.account)
  const operations = settlementTransferOperations({ ...options, account: sender })
  return operations.map(operation => [sender, 'active', operation])
}
