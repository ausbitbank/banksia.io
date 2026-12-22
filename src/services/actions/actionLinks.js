// Unsigned action handoff links via URL fragment.
//
// A packet is a compact, strictly validated list of Hive operations that can be
// shared in a link. It is never signed or broadcast here: the recipient reviews
// it and explicitly adds the operations to their own signing queue. Everything
// lives in the URL fragment so it never reaches a server or access log.

import { sha256 } from '@noble/hashes/sha2.js'
import { validateAccountName } from '../hive/hiveNames'

export const ACTION_PACKET_PREFIX = 'HIVE-ACTION-1.'
export const ACTION_PACKET_VERSION = 1
export const MAX_PACKET_CHARS = 4096
export const MAX_PACKET_JSON_BYTES = 3000
export const MAX_ACTIONS = 5
export const MAX_EXPIRY_DAYS = 7
export const MAX_EXPIRY_MS = MAX_EXPIRY_DAYS * 24 * 60 * 60 * 1000
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000
export const MAX_MEMO_CHARS = 120
export const MAX_TITLE_CHARS = 120
export const MAX_NOTE_CHARS = 280
export const MAX_ORIGIN_CHARS = 200
export const MAX_SEEN_ENTRIES = 100
export const SEEN_STORAGE_KEY = 'banksia.actionLinks.seen.v1'
export const DEFAULT_REVIEW_PATH = '/actions/review'

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_ORDER_LIFETIME_MS = 7 * DAY_MS
const MAX_AMOUNT = 1e12
const MAX_ORDER_ID = 4294967295
const MAX_PROPOSAL_IDS = 20
const MAX_INPUT_CHARS = 16384

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/
const PERMLINK_RE = /^[a-z0-9][a-z0-9-]{0,254}$/
const COMMUNITY_RE = /^hive-[123]\d{4,6}$/
const AMOUNT_RE = /^\d+(?:\.\d+)?$/
const SUPPORTED_VERSION_PREFIX_RE = /^HIVE-ACTION-\d+\./

function hasControlChars (value) {
  for (const char of value) {
    const code = char.codePointAt(0)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

const TOP_LEVEL_KEYS = ['v', 'id', 'createdAt', 'expiresAt', 'origin', 'title', 'note', 'actions']

const ACTION_FIELDS = {
  transfer: ['type', 'from', 'to', 'amount', 'asset', 'memo'],
  limit_order_create: ['type', 'owner', 'amountToSell', 'minToReceive', 'assetToSell', 'assetToReceive', 'expiration'],
  limit_order_cancel: ['type', 'owner', 'orderId'],
  vote: ['type', 'voter', 'author', 'permlink', 'weight'],
  update_proposal_votes: ['type', 'voter', 'proposal_ids', 'approve'],
  account_witness_vote: ['type', 'account', 'witness', 'approve']
}

const FOLLOW_FIELDS = ['type', 'id', 'account', 'target', 'unfollow']
const COMMUNITY_FIELDS = ['type', 'id', 'account', 'community', 'action']

export class ActionPacketError extends Error {
  constructor (code, message, { path = '', errors = [] } = {}) {
    super(message)
    this.name = 'ActionPacketError'
    this.code = code
    this.path = path
    this.errors = errors
  }
}

function isPlainObject (value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function pushError (errors, path, code, message) {
  errors.push({ path, code, message })
}

function checkUnknownKeys (value, allowed, basePath, errors) {
  for (const key of Object.keys(value)) {
    if (allowed.includes(key)) continue
    const path = basePath ? `${basePath}.${key}` : key
    pushError(errors, path, 'unknown-field', `Unknown field "${key}" is not allowed.`)
  }
}

function readString (value, path, errors, { required = false, max = null, trim = true } = {}) {
  if (value === undefined || value === null) {
    if (required) pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  if (typeof value !== 'string') {
    pushError(errors, path, 'invalid-type', 'Expected a string.')
    return undefined
  }
  const text = trim ? value.trim() : value
  if (!text) {
    if (required) pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  if (max !== null && text.length > max) {
    pushError(errors, path, 'too-long', `Must be ${max} characters or fewer.`)
    return undefined
  }
  if (hasControlChars(text)) {
    pushError(errors, path, 'invalid-text', 'Control characters are not allowed.')
    return undefined
  }
  return text
}

function readOptionalText (value, path, errors, max) {
  if (value === undefined || value === null) return undefined
  const text = readString(value, path, errors, { max })
  return text || undefined
}

function readAccount (value, path, errors, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  if (typeof value !== 'string') {
    pushError(errors, path, 'invalid-account', 'Expected a Hive account name.')
    return undefined
  }
  const account = value.trim()
  if (!account) {
    if (required) pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  const problem = validateAccountName(account)
  if (problem) {
    pushError(errors, path, 'invalid-account', problem)
    return undefined
  }
  return account
}

function readAsset (value, path, errors) {
  if (value === undefined || value === null) {
    pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  if (typeof value !== 'string') {
    pushError(errors, path, 'invalid-asset', 'Asset must be HIVE or HBD.')
    return undefined
  }
  const asset = value.trim().toUpperCase()
  if (asset !== 'HIVE' && asset !== 'HBD') {
    pushError(errors, path, 'invalid-asset', 'Asset must be HIVE or HBD.')
    return undefined
  }
  return asset
}

function readBoolean (value, path, errors, { required = false, defaultValue = undefined } = {}) {
  if (value === undefined || value === null) {
    if (required) pushError(errors, path, 'missing-field', 'This field is required.')
    return defaultValue
  }
  if (typeof value !== 'boolean') {
    pushError(errors, path, 'invalid-type', 'Expected true or false.')
    return undefined
  }
  return value
}

function readInteger (value, path, errors, { required = false, min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === null) {
    if (required) pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    pushError(errors, path, 'invalid-integer', 'Expected a whole number.')
    return undefined
  }
  if (value < min || value > max) {
    pushError(errors, path, 'out-of-range', `Must be between ${min} and ${max}.`)
    return undefined
  }
  return value
}

function readTimestamp (value, path, errors, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isSafeInteger(value) || value < 0) {
    pushError(errors, path, 'invalid-timestamp', 'Expected a positive epoch timestamp in milliseconds.')
    return undefined
  }
  return value
}

function normalizeAmount (value, path, errors) {
  if (value === undefined || value === null) {
    pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      pushError(errors, path, 'invalid-amount', 'Amount must be a finite number.')
      return undefined
    }
    if (value <= 0) {
      pushError(errors, path, 'invalid-amount', 'Amount must be greater than zero.')
      return undefined
    }
    if (value > MAX_AMOUNT) {
      pushError(errors, path, 'invalid-amount', 'Amount is too large.')
      return undefined
    }
    const fixed = value.toFixed(3)
    if (Number(fixed) !== value) {
      pushError(errors, path, 'invalid-precision', 'Amount must have at most 3 decimal places.')
      return undefined
    }
    return fixed
  }
  if (typeof value !== 'string') {
    pushError(errors, path, 'invalid-amount', 'Amount must be a decimal string or number.')
    return undefined
  }
  const text = value.trim()
  if (!text) {
    pushError(errors, path, 'missing-field', 'This field is required.')
    return undefined
  }
  if (!AMOUNT_RE.test(text)) {
    pushError(errors, path, 'invalid-amount', 'Amount must be a positive decimal such as "1.000".')
    return undefined
  }
  const fraction = text.includes('.') ? text.split('.')[1] : ''
  if (fraction.length > 3) {
    pushError(errors, path, 'invalid-precision', 'Amount must have at most 3 decimal places.')
    return undefined
  }
  const numeric = Number(text)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    pushError(errors, path, 'invalid-amount', 'Amount must be greater than zero.')
    return undefined
  }
  if (numeric > MAX_AMOUNT) {
    pushError(errors, path, 'invalid-amount', 'Amount is too large.')
    return undefined
  }
  return numeric.toFixed(3)
}

function normalizeExpiration (value, path, errors) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') {
    pushError(errors, path, 'invalid-expiration', 'Expiration must be an ISO date-time string.')
    return undefined
  }
  const text = value.trim()
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?$/)
  if (!match) {
    pushError(errors, path, 'invalid-expiration', 'Expiration must be an ISO date-time such as 2026-01-02T03:04:05Z.')
    return undefined
  }
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const second = Number(secondText)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth || hour > 23 || minute > 59 || second > 59) {
    pushError(errors, path, 'invalid-expiration', 'Expiration is not a real calendar date-time.')
    return undefined
  }
  const hasZone = /(?:Z|[+-]\d{2}:\d{2})$/.test(text)
  const ms = Date.parse(hasZone ? text : text + 'Z')
  if (!Number.isFinite(ms)) {
    pushError(errors, path, 'invalid-expiration', 'Expiration could not be parsed.')
    return undefined
  }
  return new Date(ms).toISOString().slice(0, 19)
}

function normalizeTransfer (action, path, errors) {
  const start = errors.length
  checkUnknownKeys(action, ACTION_FIELDS.transfer, path, errors)
  const from = readAccount(action.from, `${path}.from`, errors)
  const to = readAccount(action.to, `${path}.to`, errors, { required: true })
  const amount = normalizeAmount(action.amount, `${path}.amount`, errors)
  const asset = readAsset(action.asset, `${path}.asset`, errors)
  let memo = readOptionalText(action.memo, `${path}.memo`, errors, MAX_MEMO_CHARS)
  if (memo !== undefined && memo.startsWith('#')) {
    pushError(errors, `${path}.memo`, 'encrypted-memo', 'Encrypted (#) memos are not allowed in unsigned action links.')
    memo = undefined
  }
  if (errors.length !== start) return null
  const out = { type: 'transfer' }
  if (from) out.from = from
  out.to = to
  out.amount = amount
  out.asset = asset
  if (memo !== undefined) out.memo = memo
  return out
}

function normalizeLimitOrderCreate (action, path, errors) {
  const start = errors.length
  checkUnknownKeys(action, ACTION_FIELDS.limit_order_create, path, errors)
  const owner = readAccount(action.owner, `${path}.owner`, errors)
  const amountToSell = normalizeAmount(action.amountToSell, `${path}.amountToSell`, errors)
  const minToReceive = normalizeAmount(action.minToReceive, `${path}.minToReceive`, errors)
  const assetToSell = readAsset(action.assetToSell, `${path}.assetToSell`, errors)
  const assetToReceive = readAsset(action.assetToReceive, `${path}.assetToReceive`, errors)
  if (assetToSell && assetToReceive && assetToSell === assetToReceive) {
    pushError(errors, `${path}.assetToReceive`, 'invalid-asset-pair', 'A limit order must sell one asset for the other.')
  }
  const expiration = normalizeExpiration(action.expiration, `${path}.expiration`, errors)
  if (errors.length !== start) return null
  const out = { type: 'limit_order_create' }
  if (owner) out.owner = owner
  out.amountToSell = amountToSell
  out.minToReceive = minToReceive
  out.assetToSell = assetToSell
  out.assetToReceive = assetToReceive
  if (expiration !== undefined) out.expiration = expiration
  return out
}

function normalizeLimitOrderCancel (action, path, errors) {
  const start = errors.length
  checkUnknownKeys(action, ACTION_FIELDS.limit_order_cancel, path, errors)
  const owner = readAccount(action.owner, `${path}.owner`, errors)
  const orderId = readInteger(action.orderId, `${path}.orderId`, errors, { required: true, min: 1, max: MAX_ORDER_ID })
  if (errors.length !== start) return null
  const out = { type: 'limit_order_cancel' }
  if (owner) out.owner = owner
  out.orderId = orderId
  return out
}

function normalizeVote (action, path, errors) {
  const start = errors.length
  checkUnknownKeys(action, ACTION_FIELDS.vote, path, errors)
  const voter = readAccount(action.voter, `${path}.voter`, errors)
  const author = readAccount(action.author, `${path}.author`, errors, { required: true })
  const permlink = readString(action.permlink, `${path}.permlink`, errors, { required: true, max: 255 })
  if (permlink !== undefined && !PERMLINK_RE.test(permlink)) {
    pushError(errors, `${path}.permlink`, 'invalid-permlink', 'Permlink must be lowercase letters, digits and dashes.')
  }
  const weight = readInteger(action.weight, `${path}.weight`, errors, { required: true, min: 0, max: 10000 })
  if (errors.length !== start) return null
  const out = { type: 'vote' }
  if (voter) out.voter = voter
  out.author = author
  out.permlink = permlink
  out.weight = weight
  return out
}

function normalizeCustomJson (action, path, errors) {
  const start = errors.length
  if (action.id === undefined || action.id === null) {
    pushError(errors, `${path}.id`, 'missing-field', 'Custom JSON id is required.')
    return null
  }
  if (typeof action.id !== 'string') {
    pushError(errors, `${path}.id`, 'invalid-type', 'Custom JSON id must be a string.')
    return null
  }
  const id = action.id.trim()
  if (id === 'follow') {
    checkUnknownKeys(action, FOLLOW_FIELDS, path, errors)
    const account = readAccount(action.account, `${path}.account`, errors)
    const target = readAccount(action.target, `${path}.target`, errors, { required: true })
    const unfollow = readBoolean(action.unfollow, `${path}.unfollow`, errors, { defaultValue: false })
    if (errors.length !== start) return null
    const out = { type: 'custom_json', id: 'follow' }
    if (account) out.account = account
    out.target = target
    out.unfollow = unfollow
    return out
  }
  if (id === 'community') {
    checkUnknownKeys(action, COMMUNITY_FIELDS, path, errors)
    const account = readAccount(action.account, `${path}.account`, errors)
    const community = readString(action.community, `${path}.community`, errors, { required: true, max: 32 })
    if (community !== undefined && !COMMUNITY_RE.test(community)) {
      pushError(errors, `${path}.community`, 'invalid-community', 'Only standard hive-XXXXXX community names are allowed.')
    }
    const mode = readString(action.action, `${path}.action`, errors, { required: true })
    if (mode !== undefined && mode !== 'subscribe' && mode !== 'unsubscribe') {
      pushError(errors, `${path}.action`, 'invalid-action', 'Community action must be subscribe or unsubscribe.')
    }
    if (errors.length !== start) return null
    const out = { type: 'custom_json', id: 'community' }
    if (account) out.account = account
    out.community = community
    out.action = mode
    return out
  }
  pushError(errors, `${path}.id`, 'custom-json-not-allowed', 'Only the allowlisted follow and community custom_json ids are supported.')
  return null
}

function normalizeProposalVotes (action, path, errors) {
  const start = errors.length
  checkUnknownKeys(action, ACTION_FIELDS.update_proposal_votes, path, errors)
  const voter = readAccount(action.voter, `${path}.voter`, errors)
  let proposalIds
  if (action.proposal_ids === undefined || action.proposal_ids === null) {
    pushError(errors, `${path}.proposal_ids`, 'missing-field', 'Proposal ids are required.')
  } else if (!Array.isArray(action.proposal_ids)) {
    pushError(errors, `${path}.proposal_ids`, 'invalid-type', 'Proposal ids must be an array.')
  } else if (action.proposal_ids.length === 0) {
    pushError(errors, `${path}.proposal_ids`, 'missing-field', 'Select at least one proposal id.')
  } else if (action.proposal_ids.length > MAX_PROPOSAL_IDS) {
    pushError(errors, `${path}.proposal_ids`, 'too-many-items', `At most ${MAX_PROPOSAL_IDS} proposal ids are allowed.`)
  } else {
    const seen = new Set()
    const ids = []
    for (let i = 0; i < action.proposal_ids.length; i++) {
      const id = readInteger(action.proposal_ids[i], `${path}.proposal_ids[${i}]`, errors, { required: true, min: 1, max: MAX_ORDER_ID })
      if (id !== undefined) {
        if (seen.has(id)) {
          pushError(errors, `${path}.proposal_ids[${i}]`, 'duplicate-proposal', 'Proposal ids must be unique.')
        } else {
          seen.add(id)
          ids.push(id)
        }
      }
    }
    proposalIds = ids
  }
  const approve = readBoolean(action.approve, `${path}.approve`, errors, { required: true })
  if (errors.length !== start) return null
  const out = { type: 'update_proposal_votes' }
  if (voter) out.voter = voter
  out.proposal_ids = proposalIds
  out.approve = approve
  return out
}

function normalizeWitnessVote (action, path, errors) {
  const start = errors.length
  checkUnknownKeys(action, ACTION_FIELDS.account_witness_vote, path, errors)
  const account = readAccount(action.account, `${path}.account`, errors)
  const witness = readAccount(action.witness, `${path}.witness`, errors, { required: true })
  const approve = readBoolean(action.approve, `${path}.approve`, errors, { required: true })
  if (errors.length !== start) return null
  const out = { type: 'account_witness_vote' }
  if (account) out.account = account
  out.witness = witness
  out.approve = approve
  return out
}

function normalizeAction (action, path, errors) {
  if (!isPlainObject(action)) {
    pushError(errors, path, 'invalid-action', 'Each action must be an object.')
    return null
  }
  if (typeof action.type !== 'string' || !action.type.trim()) {
    pushError(errors, `${path}.type`, 'missing-field', 'Action type is required.')
    return null
  }
  switch (action.type) {
    case 'transfer':
      return normalizeTransfer(action, path, errors)
    case 'limit_order_create':
      return normalizeLimitOrderCreate(action, path, errors)
    case 'limit_order_cancel':
      return normalizeLimitOrderCancel(action, path, errors)
    case 'vote':
      return normalizeVote(action, path, errors)
    case 'custom_json':
      return normalizeCustomJson(action, path, errors)
    case 'update_proposal_votes':
      return normalizeProposalVotes(action, path, errors)
    case 'account_witness_vote':
      return normalizeWitnessVote(action, path, errors)
    default:
      pushError(errors, `${path}.type`, 'invalid-action', `Action type "${action.type}" is not allowed.`)
      return null
  }
}

/**
 * Strictly validate and normalise an action packet.
 *
 * Returns `{ valid, errors, packet }`; errors carry `{ path, code, message }`.
 * Expiry is only checked when `checkExpiry` is set (decode/review/queue time),
 * while duration caps and future-createdAt skew are always enforced.
 */
export function validateActionPacket (input, { now = Date.now(), checkExpiry = false, checkClock = true } = {}) {
  const errors = []
  if (!isPlainObject(input)) {
    return {
      valid: false,
      errors: [{ path: '', code: 'invalid-packet', message: 'Action packet must be a JSON object.' }],
      packet: null
    }
  }

  checkUnknownKeys(input, TOP_LEVEL_KEYS, '', errors)

  let version
  if (input.v === undefined || input.v === null) {
    pushError(errors, 'v', 'missing-field', 'Packet version is required.')
  } else if (input.v !== ACTION_PACKET_VERSION) {
    pushError(errors, 'v', 'unsupported-version', 'Only action packet version 1 is supported.')
  } else {
    version = ACTION_PACKET_VERSION
  }

  const id = readString(input.id, 'id', errors, { required: true, max: 64, trim: false })
  if (id !== undefined && !ID_RE.test(id)) {
    pushError(errors, 'id', 'invalid-id', 'Packet id must be 1-64 letters, digits, dots, dashes, underscores or colons.')
  }

  const createdAt = readTimestamp(input.createdAt, 'createdAt', errors, { required: true })
  const expiresAt = readTimestamp(input.expiresAt, 'expiresAt', errors, { required: true })

  if (checkClock && createdAt !== undefined && createdAt > now + MAX_CLOCK_SKEW_MS) {
    pushError(errors, 'createdAt', 'created-in-future', 'Packet creation time is in the future.')
  }
  if (createdAt !== undefined && expiresAt !== undefined) {
    if (expiresAt <= createdAt) {
      pushError(errors, 'expiresAt', 'invalid-expiry', 'Expiry must be after the creation time.')
    } else if (expiresAt - createdAt > MAX_EXPIRY_MS) {
      pushError(errors, 'expiresAt', 'expiry-too-long', `Expiry cannot be more than ${MAX_EXPIRY_DAYS} days after creation.`)
    } else if (checkExpiry && expiresAt <= now) {
      pushError(errors, 'expiresAt', 'expired', 'This action link has expired.')
    }
  }

  const origin = readOptionalText(input.origin, 'origin', errors, MAX_ORIGIN_CHARS)
  const title = readOptionalText(input.title, 'title', errors, MAX_TITLE_CHARS)
  const note = readOptionalText(input.note, 'note', errors, MAX_NOTE_CHARS)

  let actions = null
  if (!Array.isArray(input.actions)) {
    pushError(errors, 'actions', input.actions === undefined ? 'missing-field' : 'invalid-type', 'Actions must be an array.')
  } else if (input.actions.length === 0) {
    pushError(errors, 'actions', 'missing-field', 'At least one action is required.')
  } else if (input.actions.length > MAX_ACTIONS) {
    pushError(errors, 'actions', 'too-many-actions', `At most ${MAX_ACTIONS} actions are allowed per link.`)
  } else {
    actions = []
    for (let i = 0; i < input.actions.length; i++) {
      const normalized = normalizeAction(input.actions[i], `actions[${i}]`, errors)
      if (normalized) actions.push(normalized)
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, packet: null }
  }

  const packet = { v: version, id, createdAt, expiresAt }
  if (origin !== undefined) packet.origin = origin
  if (title !== undefined) packet.title = title
  if (note !== undefined) packet.note = note
  packet.actions = actions
  return { valid: true, errors: [], packet }
}

function bytesToBinary (bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return binary
}

function binaryToBytes (binary) {
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function base64UrlEncodeBytes (bytes) {
  return btoa(bytesToBinary(bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function base64UrlDecodeBytes (value) {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new ActionPacketError('invalid-encoding', 'The action packet is not valid base64url data.')
  }
  const padding = (4 - (value.length % 4)) % 4
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padding)
  let binary
  try {
    binary = atob(padded)
  } catch {
    throw new ActionPacketError('invalid-encoding', 'The action packet is not valid base64url data.')
  }
  return binaryToBytes(binary)
}

function errorFromValidation (errors, fallbackCode = 'invalid-packet', fallbackMessage = 'This action link is not valid.') {
  const first = errors && errors[0]
    ? errors[0]
    : { path: '', code: fallbackCode, message: fallbackMessage }
  return new ActionPacketError(first.code || fallbackCode, first.message || fallbackMessage, {
    path: first.path || '',
    errors: errors || []
  })
}

/**
 * Encode a validated packet as `HIVE-ACTION-1.<base64url(JSON)>`.
 * The encoded value is meant to live only in a URL fragment.
 */
export function encodeActionPacket (packet, { now = Date.now() } = {}) {
  const result = validateActionPacket(packet, { now, checkExpiry: false })
  if (!result.valid) throw errorFromValidation(result.errors)

  const json = JSON.stringify(result.packet)
  const bytes = new TextEncoder().encode(json)
  if (bytes.length > MAX_PACKET_JSON_BYTES) {
    throw new ActionPacketError('packet-too-large', `Action packet JSON is ${bytes.length} bytes; the maximum is ${MAX_PACKET_JSON_BYTES} bytes.`)
  }
  const encoded = ACTION_PACKET_PREFIX + base64UrlEncodeBytes(bytes)
  if (encoded.length > MAX_PACKET_CHARS) {
    throw new ActionPacketError('packet-too-large', `Action packet is ${encoded.length} characters; the maximum is ${MAX_PACKET_CHARS}.`)
  }
  return encoded
}

/**
 * Decode a full action URL, a `#HIVE-ACTION-1.…` hash or a raw prefixed payload.
 * Only the URL hash fragment is ever inspected; query parameters are ignored.
 * Throws `ActionPacketError` with a stable `code` on any failure.
 */
export function decodeActionLink (input, { now = Date.now(), checkExpiry = true } = {}) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new ActionPacketError('empty', 'Paste an action link to review.')
  }
  const text = input.trim()
  if (text.length > MAX_INPUT_CHARS) {
    throw new ActionPacketError('too-large', 'This action link is too large.')
  }

  let candidate
  if (text.startsWith(ACTION_PACKET_PREFIX)) {
    candidate = text
  } else if (text.startsWith('#' + ACTION_PACKET_PREFIX)) {
    candidate = text.slice(1)
  } else if (SUPPORTED_VERSION_PREFIX_RE.test(text)) {
    throw new ActionPacketError('unsupported-version', 'This action link was made by an unsupported packet version.')
  } else {
    let hash
    try {
      const url = new URL(text, 'https://banksia.io')
      hash = url.hash || ''
    } catch {
      throw new ActionPacketError('invalid-link', 'This is not a valid action link.')
    }
    if (!hash || hash === '#') {
      throw new ActionPacketError('missing-fragment', 'This link has no action packet in its URL fragment (the part after #). Query parameters are never read.')
    }
    let fragment = hash.slice(1)
    try {
      fragment = decodeURIComponent(fragment)
    } catch {
      // Keep the raw fragment so the prefix/base64 checks fail closed below.
    }
    if (SUPPORTED_VERSION_PREFIX_RE.test(fragment) && !fragment.startsWith(ACTION_PACKET_PREFIX)) {
      throw new ActionPacketError('unsupported-version', 'This action link was made by an unsupported packet version.')
    }
    if (!fragment.startsWith(ACTION_PACKET_PREFIX)) {
      throw new ActionPacketError('invalid-prefix', 'The URL fragment does not start with HIVE-ACTION-1.')
    }
    candidate = fragment
  }

  if (candidate.length > MAX_PACKET_CHARS) {
    throw new ActionPacketError('packet-too-large', `Action packet is ${candidate.length} characters; the maximum is ${MAX_PACKET_CHARS}.`)
  }
  const encoded = candidate.slice(ACTION_PACKET_PREFIX.length)
  if (!encoded) {
    throw new ActionPacketError('invalid-encoding', 'The action packet is missing its payload.')
  }

  const bytes = base64UrlDecodeBytes(encoded)
  if (bytes.length > MAX_PACKET_JSON_BYTES) {
    throw new ActionPacketError('packet-too-large', `Action packet JSON is ${bytes.length} bytes; the maximum is ${MAX_PACKET_JSON_BYTES} bytes.`)
  }
  let json
  try {
    json = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new ActionPacketError('invalid-encoding', 'The action packet is not valid UTF-8 JSON.')
  }
  let parsed
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new ActionPacketError('invalid-json', 'The action packet is not valid JSON.')
  }

  const result = validateActionPacket(parsed, { now, checkExpiry })
  if (!result.valid) throw errorFromValidation(result.errors)
  return result.packet
}

/** Build a fragment-only review link for a packet. */
export function createActionLink (packet, baseUrl = DEFAULT_REVIEW_PATH) {
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) {
    throw new ActionPacketError('invalid-base-url', 'A base URL is required to create an action link.')
  }
  const base = baseUrl.trim().split('#')[0]
  const encoded = encodeActionPacket(packet)
  return `${base}#${encoded}`
}

function canonicalJson (value) {
  if (Array.isArray(value)) {
    return '[' + value.map(item => canonicalJson(item)).join(',') + ']'
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort()
    return '{' + keys.map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}

/** Canonical SHA-256 (lowercase hex) used to dedupe seen packets. */
export function computePacketDigest (packet) {
  const result = validateActionPacket(packet, { checkExpiry: false, checkClock: false })
  if (!result.valid) throw errorFromValidation(result.errors)
  const canonical = canonicalJson(result.packet)
  const digest = sha256(new TextEncoder().encode(canonical))
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
}

function resolveStorage (storage) {
  if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') return storage
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  } catch {
    // localStorage can be unavailable in private or sandboxed contexts.
  }
  return null
}

function readSeenEntries (storage) {
  const store = resolveStorage(storage)
  if (!store) return []
  let raw
  try {
    raw = store.getItem(SEEN_STORAGE_KEY)
  } catch {
    return []
  }
  if (!raw) return []
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.entries) ? parsed.entries : [])
  return list
    .filter(entry => entry && typeof entry.id === 'string' && entry.id && typeof entry.digest === 'string' && entry.digest)
    .map(entry => ({
      id: entry.id.slice(0, 64),
      digest: entry.digest.slice(0, 64),
      usedAt: Number.isFinite(entry.usedAt) ? entry.usedAt : 0
    }))
    .slice(0, MAX_SEEN_ENTRIES)
}

function writeSeenEntries (entries, storage) {
  const store = resolveStorage(storage)
  if (!store) return false
  try {
    store.setItem(SEEN_STORAGE_KEY, JSON.stringify({ v: 1, entries: entries.slice(0, MAX_SEEN_ENTRIES) }))
    return true
  } catch {
    return false
  }
}

/** True when this packet id or canonical digest was already added on this device. */
export function isPacketUsed (id, digest, { storage } = {}) {
  if (typeof id !== 'string' || !id) return false
  const entries = readSeenEntries(storage)
  return entries.some(entry => entry.id === id || (typeof digest === 'string' && digest && entry.digest === digest))
}

/**
 * Record a packet after the user explicitly added it to the signing queue.
 * Bounded to MAX_SEEN_ENTRIES newest entries; failures never throw.
 */
export function markPacketUsed (id, digest, { storage, now = Date.now() } = {}) {
  if (typeof id !== 'string' || !id || typeof digest !== 'string' || !digest) return false
  const entries = readSeenEntries(storage)
    .filter(entry => entry.id !== id && entry.digest !== digest)
  entries.unshift({ id: id.slice(0, 64), digest: digest.slice(0, 64), usedAt: now })
  return writeSeenEntries(entries, storage)
}

function boundAccountField (action) {
  switch (action.type) {
    case 'transfer':
      return { field: 'from', value: action.from }
    case 'limit_order_create':
    case 'limit_order_cancel':
      return { field: 'owner', value: action.owner }
    case 'vote':
    case 'update_proposal_votes':
      return { field: 'voter', value: action.voter }
    case 'account_witness_vote':
    case 'custom_json':
      return { field: 'account', value: action.account }
    default:
      return null
  }
}

function normalizeSignedInAccount (account, errors) {
  if (account === undefined || account === null) return ''
  if (typeof account !== 'string') {
    pushError(errors, 'account', 'invalid-account', 'Expected a Hive account name.')
    return ''
  }
  const raw = account.trim()
  if (!raw) return ''
  const problem = validateAccountName(raw)
  if (problem) {
    pushError(errors, 'account', 'invalid-account', problem)
    return ''
  }
  return raw
}

/**
 * Verify that every optional account binding in the packet matches the signed-in
 * account (or is omitted), and check expiry. Returns `{ path, code, message }[]`.
 */
export function checkPacketForAccount (packet, { account = '', now = Date.now() } = {}) {
  const errors = []
  const result = validateActionPacket(packet, { now, checkExpiry: true })
  if (!result.valid) return result.errors

  const signedIn = normalizeSignedInAccount(account, errors)
  const hasAccount = Boolean(signedIn)
  for (let i = 0; i < result.packet.actions.length; i++) {
    const action = result.packet.actions[i]
    const binding = boundAccountField(action)
    if (!binding || !binding.value) continue
    const path = `actions[${i}].${binding.field}`
    if (!hasAccount) {
      pushError(errors, path, 'account-required', `Sign in as @${binding.value} to use this action.`)
      continue
    }
    if (binding.value !== signedIn) {
      pushError(errors, path, 'account-mismatch', `This action is bound to @${binding.value}, but you are signed in as @${signedIn}.`)
    }
  }
  return errors
}

let localOrderIdCounter = 0

function nextLocalOrderId (now) {
  localOrderIdCounter = (localOrderIdCounter + 1) % 1000
  const seconds = Math.floor(Math.max(0, now) / 1000) % 4000000
  const id = (seconds * 1000 + localOrderIdCounter) % MAX_ORDER_ID
  return id > 0 ? id : 1
}

function formatChainTime (ms) {
  return new Date(ms).toISOString().slice(0, 19)
}

function queueActionFor (action, owner, now) {
  switch (action.type) {
    case 'transfer':
      return [owner, 'active', ['transfer', {
        from: owner,
        to: action.to,
        amount: `${action.amount} ${action.asset}`,
        memo: action.memo || ''
      }]]
    case 'limit_order_create': {
      let expiration = action.expiration
      let expirationMs
      if (expiration) {
        expirationMs = Date.parse(expiration + 'Z')
        if (Number.isFinite(expirationMs) && expirationMs <= now) {
          throw new ActionPacketError('order-expired', `Limit order expiration ${expiration} UTC is already in the past.`, { path: 'expiration' })
        }
      } else {
        expiration = formatChainTime(now + DEFAULT_ORDER_LIFETIME_MS)
      }
      return [owner, 'active', ['limit_order_create', {
        owner,
        orderid: nextLocalOrderId(now),
        amount_to_sell: `${action.amountToSell} ${action.assetToSell}`,
        min_to_receive: `${action.minToReceive} ${action.assetToReceive}`,
        fill_or_kill: false,
        expiration
      }]]
    }
    case 'limit_order_cancel':
      return [owner, 'active', ['limit_order_cancel', {
        owner,
        orderid: action.orderId
      }]]
    case 'vote':
      return [owner, 'posting', ['vote', {
        voter: owner,
        author: action.author,
        permlink: action.permlink,
        weight: action.weight
      }]]
    case 'custom_json': {
      if (action.id === 'follow') {
        const json = JSON.stringify(['follow', {
          follower: owner,
          following: action.target,
          what: action.unfollow ? [] : ['blog']
        }])
        return [owner, 'posting', ['custom_json', {
          required_auths: [],
          required_posting_auths: [owner],
          id: 'follow',
          json
        }]]
      }
      const json = JSON.stringify([action.action, { community: action.community }])
      return [owner, 'posting', ['custom_json', {
        required_auths: [],
        required_posting_auths: [owner],
        id: 'community',
        json
      }]]
    }
    case 'update_proposal_votes':
      return [owner, 'active', ['update_proposal_votes', {
        voter: owner,
        proposal_ids: action.proposal_ids.slice(),
        approve: action.approve,
        extensions: []
      }]]
    case 'account_witness_vote':
      return [owner, 'active', ['account_witness_vote', {
        account: owner,
        witness: action.witness,
        approve: action.approve
      }]]
    default:
      throw new ActionPacketError('invalid-action', 'This action cannot be added to the queue.')
  }
}

function getActionDetails (action, account) {
  const accountLabel = account ? `@${account}` : 'the signed-in account'
  switch (action.type) {
    case 'transfer': {
      const from = action.from ? `@${action.from}` : accountLabel
      const memo = action.memo ? ` · public memo: ${action.memo}` : ''
      return {
        label: `Transfer ${action.asset}`,
        detail: `${action.amount} ${action.asset} to @${action.to} from ${from}${memo}`,
        keyType: 'active',
        risk: 'high'
      }
    }
    case 'limit_order_create': {
      const owner = action.owner ? ` · for @${action.owner}` : ''
      const expiration = action.expiration ? ` · expires ${action.expiration.replace('T', ' ')} UTC` : ''
      return {
        label: 'Create limit order',
        detail: `Sell ${action.amountToSell} ${action.assetToSell} for at least ${action.minToReceive} ${action.assetToReceive}${owner}${expiration}`,
        keyType: 'active',
        risk: 'high'
      }
    }
    case 'limit_order_cancel': {
      const owner = action.owner ? ` · owner @${action.owner}` : ''
      return {
        label: 'Cancel limit order',
        detail: `Cancel order #${action.orderId}${owner}`,
        keyType: 'active',
        risk: 'high'
      }
    }
    case 'vote': {
      const voter = action.voter ? ` as @${action.voter}` : ''
      const weight = action.weight === 0 ? 'Remove vote' : `${action.weight / 100}% vote`
      return {
        label: 'Vote on post',
        detail: `${weight} on @${action.author}/${action.permlink}${voter}`,
        keyType: 'posting',
        risk: 'low'
      }
    }
    case 'custom_json': {
      if (action.id === 'follow') {
        const actor = action.account ? ` as @${action.account}` : ''
        return {
          label: action.unfollow ? 'Unfollow account' : 'Follow account',
          detail: `${action.unfollow ? 'Unfollow' : 'Follow'} @${action.target}${actor}`,
          keyType: 'posting',
          risk: 'low'
        }
      }
      const actor = action.account ? `@${action.account}` : accountLabel
      return {
        label: action.action === 'subscribe' ? 'Subscribe to community' : 'Unsubscribe from community',
        detail: `${action.action === 'subscribe' ? 'Subscribe' : 'Unsubscribe'} ${actor} ${action.action === 'subscribe' ? 'to' : 'from'} ${action.community}`,
        keyType: 'posting',
        risk: 'low'
      }
    }
    case 'update_proposal_votes': {
      const voter = action.voter ? ` · voter @${action.voter}` : ''
      const ids = action.proposal_ids.map(id => `#${id}`).join(', ')
      return {
        label: action.approve ? 'Approve DHF proposals' : 'Remove DHF proposal votes',
        detail: `${action.approve ? 'Approve' : 'Remove vote on'} proposal${action.proposal_ids.length === 1 ? '' : 's'} ${ids}${voter}`,
        keyType: 'active',
        risk: 'medium'
      }
    }
    case 'account_witness_vote': {
      const actor = action.account ? ` as @${action.account}` : ''
      return {
        label: action.approve ? 'Vote for witness' : 'Unvote witness',
        detail: `${action.approve ? 'Approve' : 'Unapprove'} witness @${action.witness}${actor}`,
        keyType: 'active',
        risk: 'medium'
      }
    }
    default:
      return null
  }
}

/** Human-readable review rows: `{ label, detail, keyType, risk }`. */
export function summarizePacket (packet, { account = '' } = {}) {
  const result = validateActionPacket(packet, { checkExpiry: false, checkClock: false })
  if (!result.valid) throw errorFromValidation(result.errors)
  let normalizedAccount = ''
  if (typeof account === 'string' && account.trim()) {
    const raw = account.trim()
    if (!validateAccountName(raw)) normalizedAccount = raw
  }
  return result.packet.actions
    .map(action => getActionDetails(action, normalizedAccount))
    .filter(Boolean)
}

/**
 * Convert a reviewed packet into queue tuples `[account, keyType, operation]`.
 * Rejects invalid/expired/mismatched/already-used packets; never adds to queue.
 */
export function packetToQueueActions (packet, { account = '', now = Date.now(), storage } = {}) {
  const errors = []
  const owner = normalizeSignedInAccount(account, errors)
  if (errors.length > 0) throw errorFromValidation(errors, 'invalid-account', 'Sign in to a valid Hive account.')
  if (!owner) {
    throw new ActionPacketError('account-required', 'Sign in to a Hive account before adding actions to the queue.')
  }

  const result = validateActionPacket(packet, { now, checkExpiry: true })
  if (!result.valid) throw errorFromValidation(result.errors)

  const accountErrors = checkPacketForAccount(result.packet, { account: owner, now })
  if (accountErrors.length > 0) throw errorFromValidation(accountErrors)

  const digest = computePacketDigest(result.packet)
  if (isPacketUsed(result.packet.id, digest, { storage })) {
    throw new ActionPacketError('already-used', 'This action link has already been added to the queue on this device.', { path: 'id' })
  }

  return result.packet.actions.map(action => queueActionFor(action, owner, now))
}
