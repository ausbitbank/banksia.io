// Banksia Guard — local signing firewall.
// Policies and the audit ledger live only in this browser's localStorage.
// Nothing in this module can sign, broadcast, or store private keys.

import { operationSummary, queueOperations } from '../queue/queue'

export const GUARD_STORAGE_KEY = 'hive.security.signingGuard.v1'
export const GUARD_VERSION = 1
export const MAX_GUARD_AUDIT = 500
export const GUARD_CONFIRMATION_PHRASE = 'CONFIRM'

const DAY_MS = 24 * 60 * 60 * 1000
const ASSETS = ['HIVE', 'HBD']
const DEFAULT_QUIET_START = '22:00'
const DEFAULT_QUIET_END = '07:00'
const AUTHORITY_FIELDS = ['owner', 'active', 'posting']
const TRANSFER_OPS = new Set([
  'transfer',
  'transfer_to_savings',
  'transfer_from_savings',
  'transfer_to_vesting',
  'recurrent_transfer'
])
// Escrow transfers move escrowed funds to `to`; the `agent` can also approve,
// dispute or release, so those paths are value-bearing and known.
const ESCROW_OPS = new Set(['escrow_transfer', 'escrow_approve', 'escrow_dispute', 'escrow_release'])
const KNOWN_OPERATIONS = new Set([
  ...TRANSFER_OPS,
  ...ESCROW_OPS,
  'limit_order_create',
  'limit_order_create2',
  'limit_order_cancel',
  'convert',
  'collateralized_convert',
  'account_create',
  'create_claimed_account',
  'claim_account',
  'account_update',
  'account_update2',
  'delegate_vesting_shares',
  'withdraw_vesting',
  'account_witness_vote',
  'account_witness_proxy',
  'witness_update',
  'witness_set_properties',
  'cancel_transfer_from_savings',
  'feed_publish',
  'proposal_create',
  'proposal_update',
  'proposal_delete',
  'update_proposal_votes',
  'create_withdraw_route',
  'set_withdraw_vesting_route',
  // Non-value posting operations still pass the guard without an "unknown
  // operation" warning.
  'vote',
  'comment',
  'comment_options',
  'delete_comment',
  'custom_json',
  'custom_binary',
  'claim_reward_balance'
])
const COUNTED_AUDIT_DECISIONS = new Set(['allowed', 'approved', 'confirmed', 'sent'])
const ACCOUNT_RE = /^[a-z0-9][a-z0-9.-]{0,31}$/
const CLOCK_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

let auditSequence = 0

function resolveStorage (storage) {
  if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
    return storage
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  } catch {
    // localStorage access can throw in restricted browsing contexts.
  }
  return null
}

function safeGet (storage, key) {
  if (!storage) return null
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

function safeSet (storage, key, value) {
  if (!storage) return false
  try {
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function parseJson (raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function normalizeAccount (value) {
  return String(value ?? '').trim().toLowerCase()
}

function finiteNumber (value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function nonNegativeNumberOrNull (value) {
  const number = finiteNumber(value)
  return number !== null && number >= 0 ? number : null
}

function booleanOrDefault (value, fallback) {
  if (value === undefined || value === null) return fallback
  if (value === true || value === 'true' || value === 1 || value === '1') return true
  if (value === false || value === 'false' || value === 0 || value === '0') return false
  return fallback
}

function roundAmount (value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.round((number + Number.EPSILON) * 1e8) / 1e8
}

function uniqueStrings (items) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(items) ? items : []) {
    const text = typeof item === 'string' ? item.trim() : ''
    if (!text || seen.has(text)) continue
    seen.add(text)
    out.push(text)
  }
  return out
}

function normalizeStringList (items) {
  return uniqueStrings(items).map(item => item.slice(0, 400))
}

function normalizeCaps (raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const read = asset => {
    const matchKey = Object.keys(src).find(key => key.toUpperCase() === asset)
    if (matchKey === undefined) return null
    const value = src[matchKey]
    if (value === null || value === undefined || value === '') return null
    // A present but invalid cap fails closed at zero instead of silently
    // disabling the limit.
    return nonNegativeNumberOrNull(value) ?? 0
  }
  return { HIVE: read('HIVE'), HBD: read('HBD') }
}

function normalizeClock (value, fallback) {
  const text = String(value ?? '').trim()
  const loose = /^(\d{1,2}):(\d{2})$/.exec(text)
  if (loose) {
    const hours = Number(loose[1])
    const minutes = Number(loose[2])
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    }
  }
  return CLOCK_RE.test(text) ? text : fallback
}

function normalizeQuietHours (raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  let offset = null
  const offsetNumber = finiteNumber(src.timezoneOffsetMinutes)
  if (offsetNumber !== null) {
    offset = Math.max(-840, Math.min(840, Math.round(offsetNumber)))
  }
  return {
    enabled: booleanOrDefault(src.enabled, false),
    start: normalizeClock(src.start, DEFAULT_QUIET_START),
    end: normalizeClock(src.end, DEFAULT_QUIET_END),
    timezoneOffsetMinutes: offset
  }
}

function normalizeAllowlist (raw) {
  const list = Array.isArray(raw)
    ? raw
    : (typeof raw === 'string' ? raw.split(/[,\s]+/) : [])
  const out = []
  const seen = new Set()
  for (const item of list) {
    const name = normalizeAccount(item).replace(/^@+/, '')
    if (!ACCOUNT_RE.test(name) || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

export function emptyGuardState () {
  return {
    version: GUARD_VERSION,
    policies: {},
    audit: [],
    updatedAt: 0
  }
}

export function normalizeGuardPolicy (raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    enabled: booleanOrDefault(src.enabled, false),
    panicLocked: booleanOrDefault(src.panicLocked, false),
    maxPerOp: normalizeCaps(src.maxPerOp),
    dailyCap: normalizeCaps(src.dailyCap),
    recipientAllowlist: normalizeAllowlist(src.recipientAllowlist),
    // Security defaults protect new recipients and authority changes until
    // the account explicitly opts out of them.
    holdNewRecipients: booleanOrDefault(src.holdNewRecipients, true),
    blockAuthorityChanges: booleanOrDefault(src.blockAuthorityChanges, true),
    blockOwnerChanges: booleanOrDefault(src.blockOwnerChanges, true),
    quietHours: normalizeQuietHours(src.quietHours),
    requireTypedConfirmation: booleanOrDefault(src.requireTypedConfirmation, false),
    requirePasskeyApproval: booleanOrDefault(src.requirePasskeyApproval, false)
  }
}

function normalizeAggregate (raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const assetSrc = src.assets && typeof src.assets === 'object' ? src.assets : src
  const read = asset => {
    const matchKey = Object.keys(assetSrc).find(key => key.toUpperCase() === asset)
    const value = matchKey === undefined ? 0 : finiteNumber(assetSrc[matchKey])
    return value !== null && value > 0 ? roundAmount(value) : 0
  }
  return { HIVE: read('HIVE'), HBD: read('HBD') }
}

function normalizeDecision (raw) {
  const text = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  return (text || 'blocked').slice(0, 40)
}

function normalizeAuditEntry (raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const account = normalizeAccount(raw.account)
  if (!account) return null
  const timestampValue = finiteNumber(raw.timestamp ?? raw.createdAt)
  const timestamp = timestampValue !== null && timestampValue >= 0 ? timestampValue : Date.now()
  const summarySource = raw.summary ?? raw.operationSummary ?? raw.operation ?? ''
  const summary = typeof summarySource === 'string' ? summarySource.slice(0, 800) : ''
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim().slice(0, 120)
    : `guard-${timestamp}-${++auditSequence}`
  const origin = typeof raw.origin === 'string' ? raw.origin.trim().slice(0, 300) : ''
  const entry = {
    id,
    account,
    keyType: typeof raw.keyType === 'string' ? raw.keyType.trim().toLowerCase().slice(0, 40) : '',
    summary,
    decision: normalizeDecision(raw.decision),
    timestamp,
    aggregate: normalizeAggregate(raw.aggregate),
    reasons: normalizeStringList(raw.reasons),
    warnings: normalizeStringList(raw.warnings)
  }
  if (origin) entry.origin = origin
  return entry
}

function boundAudit (audit, now = Date.now()) {
  if (audit.length <= MAX_GUARD_AUDIT) return audit
  const cutoff = now - DAY_MS
  // Never let blocked attempts or display noise evict counted spending from
  // the rolling 24-hour cap window.
  const recentCounted = audit
    .filter(entry => entry.timestamp >= cutoff && COUNTED_AUDIT_DECISIONS.has(entry.decision))
    .slice(-MAX_GUARD_AUDIT)
  const keep = new Set(recentCounted.map(entry => entry.id))
  for (let index = audit.length - 1; index >= 0 && keep.size < MAX_GUARD_AUDIT; index--) {
    keep.add(audit[index].id)
  }
  return audit.filter(entry => keep.has(entry.id))
}

export function normalizeGuardState (raw) {
  const empty = emptyGuardState()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty

  const policies = {}
  const rawPolicies = raw.policies && typeof raw.policies === 'object' && !Array.isArray(raw.policies)
    ? raw.policies
    : {}
  for (const [key, value] of Object.entries(rawPolicies)) {
    const account = normalizeAccount(key)
    if (!account) continue
    policies[account] = normalizeGuardPolicy(value)
  }

  const auditSource = Array.isArray(raw.audit)
    ? raw.audit
    : (Array.isArray(raw.auditLog) ? raw.auditLog : [])
  const audit = []
  const seenIds = new Set()
  for (const item of auditSource) {
    const entry = normalizeAuditEntry(item)
    if (!entry || seenIds.has(entry.id)) continue
    seenIds.add(entry.id)
    audit.push(entry)
  }

  const updatedValue = finiteNumber(raw.updatedAt)
  return {
    version: GUARD_VERSION,
    policies,
    audit: boundAudit(audit),
    updatedAt: updatedValue !== null && updatedValue >= 0 ? updatedValue : 0
  }
}

export function loadGuardState (storage) {
  const resolved = resolveStorage(storage)
  const parsed = parseJson(safeGet(resolved, GUARD_STORAGE_KEY))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyGuardState()
  return normalizeGuardState(parsed)
}

export function saveGuardState (state, storage) {
  const resolved = resolveStorage(storage)
  const updatedValue = finiteNumber(state?.updatedAt)
  const normalized = normalizeGuardState({
    ...(state && typeof state === 'object' ? state : {}),
    updatedAt: updatedValue !== null && updatedValue > 0 ? updatedValue : Date.now()
  })
  if (!safeSet(resolved, GUARD_STORAGE_KEY, JSON.stringify(normalized))) {
    throw new Error('Could not save Banksia Guard settings in this browser.')
  }
  return normalized
}

export function recordGuardAudit (entry, storage) {
  const resolved = resolveStorage(storage)
  const normalizedEntry = normalizeAuditEntry(entry)
  if (!normalizedEntry) return null
  const state = loadGuardState(resolved)
  const audit = boundAudit([...state.audit, normalizedEntry])
  try {
    saveGuardState({ ...state, audit, updatedAt: Date.now() }, resolved)
  } catch {
    return null
  }
  return normalizedEntry
}

export function listGuardAudit (account, storage) {
  const state = loadGuardState(storage)
  const filter = normalizeAccount(account)
  const entries = filter
    ? state.audit.filter(entry => entry.account === filter)
    : state.audit
  // Newest decisions first for display; storage keeps append order.
  return entries.slice().reverse()
}

export function setPanicLock (account, locked, storage) {
  const normalizedAccount = normalizeAccount(account)
  if (!normalizedAccount) {
    throw new Error('An account is required to change the panic lock.')
  }
  const resolved = resolveStorage(storage)
  const state = loadGuardState(resolved)
  const policy = normalizeGuardPolicy(state.policies[normalizedAccount])
  policy.panicLocked = locked === true
  const saved = saveGuardState({
    ...state,
    policies: { ...state.policies, [normalizedAccount]: policy },
    updatedAt: Date.now()
  }, resolved)
  return saved.policies[normalizedAccount]
}

function parseAssetAmount (value) {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') {
    const asset = String(value.asset ?? value.symbol ?? '').trim().toUpperCase()
    const amount = finiteNumber(value.amount ?? value.value)
    if (!asset || amount === null || amount <= 0) return null
    return { amount, asset }
  }
  const match = /^\s*([0-9]+(?:\.[0-9]+)?)\s+([A-Za-z]+)\s*$/.exec(String(value))
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount <= 0) return null
  return { amount, asset: match[2].toUpperCase() }
}

function addAssetAmount (aggregate, parsed) {
  if (!parsed || !ASSETS.includes(parsed.asset)) return
  aggregate[parsed.asset] = roundAmount(aggregate[parsed.asset] + parsed.amount)
}

function normalizeOperations (operations) {
  if (!Array.isArray(operations) || operations.length === 0) return []
  if (typeof operations[0] === 'string') return [operations]
  // Preserve malformed entries so evaluation can block them instead of
  // silently dropping something the signer may still receive.
  return operations.map(operation => Array.isArray(operation) ? operation : [null, null])
}

function hasField (data, field) {
  return Boolean(data) &&
    typeof data === 'object' &&
    Object.prototype.hasOwnProperty.call(data, field) &&
    data[field] !== undefined &&
    data[field] !== null
}

function summarizeOperations (account, keyType, operations) {
  if (!operations.length) return ''
  const parts = operations.map(operation => {
    const type = Array.isArray(operation) ? operation[0] : ''
    const data = Array.isArray(operation) && operation[1] && typeof operation[1] === 'object'
      ? operation[1]
      : {}
    if (typeof type !== 'string' || !type) return ''
    try {
      const summary = operationSummary([account, keyType, [type, data]])
      return typeof summary === 'string' && summary ? summary : type
    } catch {
      return type
    }
  }).filter(Boolean)
  return parts.join(' • ').slice(0, 800)
}

function formatGuardAmount (amount, asset) {
  const number = finiteNumber(amount) ?? 0
  const text = number.toLocaleString('en-US', { maximumFractionDigits: 8 })
  return `${text} ${asset}`
}

function quietHoursMinutes (quiet, now, useOffset) {
  if (useOffset) {
    const shifted = new Date(now + quiet.timezoneOffsetMinutes * 60 * 1000)
    return shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
  }
  const date = new Date(now)
  return date.getHours() * 60 + date.getMinutes()
}

function clockToMinutes (text, fallback) {
  const [hours, minutes] = normalizeClock(text, fallback).split(':').map(Number)
  return hours * 60 + minutes
}

function withinQuietHours (quiet, now) {
  if (!quiet || quiet.enabled !== true) return false
  const start = clockToMinutes(quiet.start, DEFAULT_QUIET_START)
  const end = clockToMinutes(quiet.end, DEFAULT_QUIET_END)
  const useOffset = finiteNumber(quiet.timezoneOffsetMinutes) !== null
  const minutes = quietHoursMinutes(quiet, now, useOffset)
  if (start === end) return true
  if (start < end) return minutes >= start && minutes < end
  return minutes >= start || minutes < end
}

function auditUsage (account, entries, now) {
  const usage = { HIVE: 0, HBD: 0 }
  const cutoff = now - DAY_MS
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || typeof entry !== 'object') continue
    if (account && normalizeAccount(entry.account) !== account) continue
    if (!COUNTED_AUDIT_DECISIONS.has(normalizeDecision(entry.decision))) continue
    const timestamp = finiteNumber(entry.timestamp)
    if (timestamp === null || timestamp < cutoff || timestamp > now) continue
    const aggregate = normalizeAggregate(entry.aggregate)
    usage.HIVE = roundAmount(usage.HIVE + aggregate.HIVE)
    usage.HBD = roundAmount(usage.HBD + aggregate.HBD)
  }
  return usage
}

export function evaluateSigningPolicy ({
  policy: rawPolicy,
  account: rawAccount,
  keyType: rawKeyType,
  operations: rawOperations,
  now: rawNow = Date.now(),
  allowNewRecipient = false,
  audit = null,
  storage
} = {}) {
  const policy = normalizeGuardPolicy(rawPolicy)
  const account = normalizeAccount(rawAccount)
  const keyType = typeof rawKeyType === 'string' ? rawKeyType : ''
  const nowValue = finiteNumber(rawNow)
  const now = nowValue !== null ? nowValue : Date.now()
  const operations = normalizeOperations(rawOperations)
  const summary = summarizeOperations(account, keyType, operations)
  const aggregate = { HIVE: 0, HBD: 0 }

  if (!operations.length) {
    return {
      allow: false,
      blocked: true,
      requiresConfirmation: false,
      requiresPasskeyApproval: false,
      reasons: ['No signing operation was provided.'],
      warnings: [],
      summary,
      aggregate
    }
  }

  const warnings = []
  const recipients = []
  const ownerChanges = []
  const authorityChanges = []
  const memoChanges = []
  const unknownOperations = []
  const unreadableAmounts = []
  let malformedCount = 0

  for (const operation of operations) {
    if (!Array.isArray(operation) || typeof operation[0] !== 'string' || !operation[0]) {
      malformedCount++
      warnings.push('Malformed operation — review before signing.')
      continue
    }
    const type = operation[0]
    const data = operation[1] && typeof operation[1] === 'object' ? operation[1] : {}

    if (!KNOWN_OPERATIONS.has(type)) {
      unknownOperations.push(type)
      warnings.push(`Unknown operation "${type}" — review before signing.`)
    }

    if (TRANSFER_OPS.has(type)) {
      let parsed = parseAssetAmount(data.amount)
      if (!parsed) {
        unreadableAmounts.push(type)
        warnings.push(`${type.replace(/_/g, ' ')} has an unreadable amount — review before signing.`)
      } else {
        if (type === 'recurrent_transfer') {
          const executions = finiteNumber(data.executions)
          const count = executions !== null && executions > 1 ? Math.floor(executions) : 1
          if (count > 1) parsed = { ...parsed, amount: roundAmount(parsed.amount * count) }
        }
        addAssetAmount(aggregate, parsed)
      }
      const fallbackTo = type === 'transfer_to_vesting' ? data.from : ''
      const recipient = normalizeAccount(data.to || fallbackTo)
      if (!recipient) warnings.push(`${type.replace(/_/g, ' ')} has no recipient account.`)
      else if (recipient !== account && recipient !== normalizeAccount(data.from)) recipients.push(recipient)
      continue
    }

    if (ESCROW_OPS.has(type)) {
      for (const field of ['hbd_amount', 'hive_amount', 'fee']) {
        const parsed = parseAssetAmount(data[field])
        if (parsed) addAssetAmount(aggregate, parsed)
      }
      if (type === 'escrow_transfer') {
        const recipient = normalizeAccount(data.to)
        if (recipient) recipients.push(recipient)
        else warnings.push('Escrow transfer has no recipient account.')
        const agent = normalizeAccount(data.agent)
        if (agent) recipients.push(agent)
        else warnings.push('Escrow transfer has no agent account.')
      } else if (type === 'escrow_release') {
        const receiver = normalizeAccount(data.receiver || data.to)
        if (receiver) recipients.push(receiver)
        else warnings.push('Escrow release has no recipient account.')
      }
      continue
    }

    if (type === 'limit_order_create' || type === 'limit_order_create2') {
      const parsed = parseAssetAmount(data.amount_to_sell)
      if (parsed) addAssetAmount(aggregate, parsed)
      else {
        unreadableAmounts.push(type)
        warnings.push('Limit order has an unreadable amount — review before signing.')
      }
      warnings.push('Limit order: review the price and total before signing.')
      continue
    }

    if (type === 'account_create' || type === 'create_claimed_account') {
      const parsed = parseAssetAmount(data.fee)
      if (parsed) addAssetAmount(aggregate, parsed)
      else {
        unreadableAmounts.push(type)
        warnings.push(`${type.replace(/_/g, ' ')} has an unreadable fee — review before signing.`)
      }
      continue
    }

    if (type === 'convert' || type === 'collateralized_convert') {
      const parsed = parseAssetAmount(data.amount)
      if (parsed) addAssetAmount(aggregate, parsed)
      else {
        unreadableAmounts.push(type)
        warnings.push(`${type.replace(/_/g, ' ')} has an unreadable amount — review before signing.`)
      }
      continue
    }

    if (type === 'account_update' || type === 'account_update2') {
      const changed = AUTHORITY_FIELDS.filter(field => hasField(data, field))
      const nestedOwner = hasField(data, 'new_owner_authority')
      const nestedActive = hasField(data, 'new_active_authority')
      const nestedPosting = hasField(data, 'new_posting_authority')
      if (nestedOwner) changed.push('owner')
      if (nestedActive) changed.push('active')
      if (nestedPosting) changed.push('posting')
      if (changed.length) {
        authorityChanges.push(changed)
        if (changed.includes('owner')) ownerChanges.push(type)
      }
      if (hasField(data, 'memo_key')) memoChanges.push(type)
      continue
    }
  }

  if (malformedCount > 0) {
    return {
      allow: false,
      blocked: true,
      requiresConfirmation: false,
      requiresPasskeyApproval: false,
      reasons: ['Malformed operation in signing request — nothing was signed.'],
      warnings: uniqueStrings(warnings),
      summary,
      aggregate
    }
  }

  if (policy.panicLocked) {
    return {
      allow: false,
      blocked: true,
      requiresConfirmation: false,
      requiresPasskeyApproval: false,
      reasons: [`Panic lock is active for @${account || 'this account'}. All signing is blocked.`],
      warnings: uniqueStrings(warnings),
      summary,
      aggregate
    }
  }

  if (!policy.enabled) {
    return {
      allow: true,
      blocked: false,
      requiresConfirmation: false,
      requiresPasskeyApproval: false,
      reasons: [],
      warnings: [],
      summary,
      aggregate
    }
  }

  const blockReasons = []
  const confirmReasons = []

  for (const type of unknownOperations) {
    confirmReasons.push(`Unknown operation "${type}" requires confirmation before signing.`)
  }
  for (const type of unreadableAmounts) {
    confirmReasons.push(`${type.replace(/_/g, ' ')} has an unreadable amount; review and confirm.`)
  }

  if (ownerChanges.length && policy.blockOwnerChanges) {
    blockReasons.push('Owner authority changes are blocked by Banksia Guard.')
  }
  if (authorityChanges.length && policy.blockAuthorityChanges) {
    blockReasons.push('Authority changes are blocked by Banksia Guard.')
  }
  if (authorityChanges.length && !policy.blockAuthorityChanges && !(ownerChanges.length && policy.blockOwnerChanges)) {
    warnings.push('This action changes account authority — review carefully.')
  }
  if (memoChanges.length) {
    warnings.push('This action changes the account memo key — review carefully.')
  }

  let usage = null
  for (const asset of ASSETS) {
    const perOpCap = policy.maxPerOp[asset]
    if (perOpCap !== null && aggregate[asset] > perOpCap + 1e-9) {
      blockReasons.push(
        `${asset} per-operation cap exceeded: ${formatGuardAmount(aggregate[asset], asset)} is above ${formatGuardAmount(perOpCap, asset)}.`
      )
    }
    const dailyCap = policy.dailyCap[asset]
    if (dailyCap !== null) {
      if (usage === null) {
        const entries = audit !== null && audit !== undefined ? audit : listGuardAudit(account, storage)
        usage = auditUsage(account, entries, now)
      }
      const projected = roundAmount(usage[asset] + aggregate[asset])
      if (projected > dailyCap + 1e-9) {
        blockReasons.push(
          `Daily ${asset} cap exceeded: ${formatGuardAmount(usage[asset], asset)} already approved in the last 24 hours plus ${formatGuardAmount(aggregate[asset], asset)} would total ${formatGuardAmount(projected, asset)}, above the ${formatGuardAmount(dailyCap, asset)} cap.`
        )
      }
    }
  }

  const seenNewRecipients = new Set()
  for (const recipient of recipients) {
    if (policy.recipientAllowlist.includes(recipient) || seenNewRecipients.has(recipient)) continue
    seenNewRecipients.add(recipient)
    if (!policy.holdNewRecipients) {
      warnings.push(`New recipient @${recipient} is not in the allowlist.`)
    } else if (allowNewRecipient === true) {
      warnings.push(`New recipient @${recipient} is not in the allowlist; allowed by this one-time confirmation.`)
    } else {
      confirmReasons.push(`New recipient @${recipient} is not in the allowlist.`)
    }
  }

  if (withinQuietHours(policy.quietHours, now)) {
    blockReasons.push(
      `Quiet hours (${policy.quietHours.start}–${policy.quietHours.end}) are active; signing is blocked.`
    )
  }

  if (policy.requireTypedConfirmation) {
    confirmReasons.push('Typed confirmation is required by Banksia Guard.')
  }

  const blocked = blockReasons.length > 0
  return {
    allow: !blocked,
    blocked,
    requiresConfirmation: !blocked && confirmReasons.length > 0,
    requiresPasskeyApproval: !blocked && policy.requirePasskeyApproval,
    reasons: uniqueStrings([...blockReasons, ...confirmReasons]),
    warnings: uniqueStrings(warnings),
    summary,
    aggregate
  }
}

export function evaluateQueueAction ({
  account: rawAccount,
  action,
  now = Date.now(),
  allowNewRecipient = false,
  policy: rawPolicy = null,
  audit = null,
  storage
} = {}) {
  const state = loadGuardState(storage)
  const owner = Array.isArray(action) ? normalizeAccount(action[0]) : ''
  // The owner in the action is the account whose key is actually used; an
  // explicit account only fills gaps.
  const account = owner || normalizeAccount(rawAccount)
  const keyType = Array.isArray(action) && typeof action[1] === 'string' ? action[1] : ''
  const operations = queueOperations(action)
  const policy = rawPolicy || state.policies[account] || null
  return evaluateSigningPolicy({
    policy,
    account,
    keyType,
    operations,
    now,
    allowNewRecipient,
    audit: audit !== null && audit !== undefined ? audit : state.audit,
    storage
  })
}
