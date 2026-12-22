// Declarative local automation recipes.
//
// Recipes are data, never code: no scripts, expressions, eval or handlers are
// accepted, and there is no queue/signing/broadcast path in this module. Every
// action either records local history or prepares a reviewed local inbox item.

import { browserStorage, readStoredJson, storageGet, storageRemove, storageSetJson, storageSetRaw } from '../../utils/storage'
import { isValidHiveAccountName } from '../blog/blogHost'

export const RECIPES_STORAGE_KEY = 'banksia.recipes.v1'
export const RECIPE_INBOX_KEY = 'banksia.recipeInbox.v1'
export const RECIPE_CLAIM_PREFIX = 'banksia.recipes.claim.v1:'

export const MAX_RECIPES = 50
export const MAX_CONDITIONS = 10
export const MAX_ACTIONS = 10
export const MAX_HISTORY = 100
export const MAX_INBOX = 100
export const MAX_CLAIMS = 500
export const MAX_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000
export const MAX_ACTION_PARAMS_BYTES = 6000
export const MAX_NAME_LENGTH = 80
export const MAX_CONDITION_VALUE_LENGTH = 200
export const MAX_TAGS = 12
export const MAX_TAG_LENGTH = 40
export const CLAIM_TTL_MS = 30 * 24 * 60 * 60 * 1000

export const TRIGGER_TYPES = ['price', 'balance', 'saved-search', 'account-tx', 'proposal', 'witness', 'manual']
export const CONDITION_OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'in']
export const CONDITION_FIELDS = [
  'value',
  'changePercent',
  'asset',
  'account',
  'author',
  'permlink',
  'type',
  'memo',
  'tag',
  'status',
  'amount',
  'title'
]
export const ACTION_TYPES = ['notify', 'history', 'draft', 'prefill', 'save']

const TOP_LEVEL_KEYS = new Set([
  'v',
  'id',
  'name',
  'enabled',
  'trigger',
  'conditions',
  'actions',
  'cooldownMs',
  'createdAt',
  'updatedAt',
  'lastFiredAt'
])

const TRIGGER_PARAM_KEYS = {
  price: new Set(['asset', 'direction', 'threshold']),
  balance: new Set(['asset', 'direction', 'amount']),
  'saved-search': new Set(['queryId', 'name', 'match']),
  'account-tx': new Set(['account', 'opTypes']),
  proposal: new Set(['proposalId', 'status']),
  witness: new Set(['witness', 'status', 'missed']),
  manual: new Set()
}

const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/
const ASSET_RE = /^(?:HIVE|HBD|HE:[A-Z0-9][A-Z0-9._-]{0,31})$/
const SHORT_CODE_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/i
const TAG_RE = /^[a-z0-9][a-z0-9._-]{0,39}$/i

const FORBIDDEN_KEYS = new Set([
  'script',
  'scripts',
  'code',
  'source',
  'function',
  'functions',
  'fn',
  'eval',
  'javascript',
  'js',
  'handler',
  'handlers',
  'callback',
  'expression',
  'expressions',
  'onclick',
  'onerror',
  'onload',
  'constructor',
  'prototype',
  '__proto__',
  'queue',
  'sign',
  'signing',
  'broadcast',
  'transfer',
  'publish',
  'transaction',
  'wif',
  'privatekey',
  'private_key',
  'secret'
])

let idCounter = 0
let tokenCounter = 0

function isPlainObject (value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function finiteNumber (value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function timestampOrNull (value) {
  const number = finiteNumber(value)
  return number !== null && number >= 0 ? Math.floor(number) : null
}

function nowValue (value) {
  if (typeof value === 'function') {
    const result = finiteNumber(value())
    return result !== null && result >= 0 ? Math.floor(result) : Date.now()
  }
  const result = finiteNumber(value)
  return result !== null && result >= 0 ? Math.floor(result) : Date.now()
}

function randomSuffix () {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 10)
    }
  } catch {
    // Fall through to the counter-based suffix.
  }
  tokenCounter += 1
  return tokenCounter.toString(36) + Math.random().toString(36).slice(2, 6)
}

function newId (prefix) {
  idCounter += 1
  return prefix + '-' + Date.now().toString(36) + '-' + idCounter.toString(36) + '-' + randomSuffix()
}

function joinPath (base, key) {
  return base ? base + '.' + key : key
}

function findForbiddenKey (value, path = '', seen = new WeakSet(), depth = 0) {
  if (depth > 8) return path || 'params'
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findForbiddenKey(value[index], joinPath(path, String(index)), seen, depth + 1)
      if (found) return found
    }
    return null
  }
  if (!isPlainObject(value)) return null
  if (seen.has(value)) return null
  seen.add(value)
  for (const key of Object.keys(value)) {
    const lower = key.toLowerCase()
    const keyPath = joinPath(path, key)
    if (FORBIDDEN_KEYS.has(lower) || lower.startsWith('__') || lower.startsWith('on')) {
      return keyPath
    }
    const found = findForbiddenKey(value[key], keyPath, seen, depth + 1)
    if (found) return found
  }
  return null
}

function jsonSafetyError (value, path = 'value', depth = 0, seen = new WeakSet()) {
  if (depth > 6) return path + ' is too deeply nested'
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return null
  if (typeof value === 'number') return Number.isFinite(value) ? null : path + ' is not a finite number'
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    return path + ' is not JSON data'
  }
  if (Array.isArray(value)) {
    if (value.length > 50) return path + ' has too many items'
    for (let index = 0; index < value.length; index += 1) {
      const error = jsonSafetyError(value[index], joinPath(path, String(index)), depth + 1, seen)
      if (error) return error
    }
    return null
  }
  if (!isPlainObject(value)) return path + ' is not plain data'
  if (seen.has(value)) return path + ' is circular'
  seen.add(value)
  const keys = Object.keys(value)
  if (keys.length > 40) return path + ' has too many fields'
  for (const key of keys) {
    const lower = key.toLowerCase()
    if (FORBIDDEN_KEYS.has(lower) || lower.startsWith('__') || lower.startsWith('on')) {
      return joinPath(path, key) + ' is forbidden'
    }
    const error = jsonSafetyError(value[key], joinPath(path, key), depth + 1, seen)
    if (error) return error
  }
  return null
}

function sanitizeJsonValue (value, depth = 0) {
  if (depth > 5) return null
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') return value.slice(0, 2000)
  if (Array.isArray(value)) {
    return value.slice(0, 50).map(item => sanitizeJsonValue(item, depth + 1))
  }
  if (!isPlainObject(value)) return null
  const out = {}
  for (const key of Object.keys(value).slice(0, 40)) {
    const lower = key.toLowerCase()
    if (FORBIDDEN_KEYS.has(lower) || lower.startsWith('__') || lower.startsWith('on')) continue
    const sanitized = sanitizeJsonValue(value[key], depth + 1)
    if (sanitized !== undefined) out[key] = sanitized
  }
  return out
}

function sanitizeActionParams (params) {
  if (!isPlainObject(params)) return {}
  const clean = sanitizeJsonValue(params)
  return isPlainObject(clean) ? clean : {}
}

function normalizeString (value, max, { required = false } = {}) {
  if (typeof value !== 'string') return required ? null : ''
  const trimmed = value.trim()
  if (required && !trimmed) return null
  if (trimmed.length > max) return null
  return trimmed
}

export function normalizeAsset (value) {
  if (typeof value !== 'string') return ''
  const upper = value.trim().toUpperCase()
  return ASSET_RE.test(upper) ? upper : ''
}

function normalizeDirection (value) {
  const direction = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return direction === 'above' || direction === 'below' ? direction : ''
}

function normalizeStatus (value) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') return null
  const trimmed = value.trim().toLowerCase()
  return SHORT_CODE_RE.test(trimmed) ? trimmed : null
}

function normalizeHiveAccount (value) {
  if (typeof value !== 'string') return ''
  const account = value.trim().toLowerCase()
  return isValidHiveAccountName(account) ? account : ''
}

function normalizeTags (value) {
  let source = value
  if (typeof source === 'string') {
    source = source.split(/[,\s]+/)
  }
  if (!Array.isArray(source)) return []
  const tags = []
  const seen = new Set()
  for (const item of source) {
    if (typeof item !== 'string') continue
    const tag = item.trim().replace(/^#+/, '').toLowerCase()
    if (!tag || tag.length > MAX_TAG_LENGTH || !TAG_RE.test(tag)) continue
    if (seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
    if (tags.length >= MAX_TAGS) break
  }
  return tags
}

function normalizeTriggerParams (type, rawParams, errors) {
  const keys = TRIGGER_PARAM_KEYS[type]
  if (!keys) {
    errors.push('invalid trigger type: ' + String(type))
    return null
  }
  const params = rawParams === undefined ? {} : rawParams
  if (!isPlainObject(params)) {
    errors.push('trigger.params must be an object')
    return null
  }
  for (const key of Object.keys(params)) {
    if (keys.has(key)) continue
    const lower = key.toLowerCase()
    if (FORBIDDEN_KEYS.has(lower) || lower.startsWith('__') || lower.startsWith('on')) {
      errors.push('forbidden trigger field: ' + key)
    } else {
      errors.push('unknown trigger field: ' + key)
    }
  }
  if (type === 'manual') return {}
  if (type === 'price') {
    const asset = normalizeAsset(params.asset)
    const direction = normalizeDirection(params.direction)
    const threshold = finiteNumber(params.threshold)
    if (!asset) errors.push('price trigger asset must be HIVE, HBD or HE:SYMBOL')
    if (!direction) errors.push('price trigger direction must be above or below')
    if (threshold === null || threshold <= 0) errors.push('price trigger threshold must be a positive number')
    if (!asset || !direction || threshold === null || threshold <= 0) return null
    return { asset, direction, threshold }
  }
  if (type === 'balance') {
    const asset = normalizeAsset(params.asset)
    const direction = normalizeDirection(params.direction)
    const amount = finiteNumber(params.amount)
    if (!asset) errors.push('balance trigger asset must be HIVE, HBD or HE:SYMBOL')
    if (!direction) errors.push('balance trigger direction must be above or below')
    if (amount === null || amount <= 0) errors.push('balance trigger amount must be a positive number')
    if (!asset || !direction || amount === null || amount <= 0) return null
    return { asset, direction, amount }
  }
  if (type === 'saved-search') {
    const out = {}
    let hasQuery = false
    if (params.queryId !== undefined) {
      const queryId = typeof params.queryId === 'string'
        ? params.queryId.trim()
        : (typeof params.queryId === 'number' && Number.isFinite(params.queryId) ? String(params.queryId) : '')
      if (!queryId || queryId.length > 120) errors.push('saved-search queryId is invalid')
      else { out.queryId = queryId; hasQuery = true }
    }
    if (params.name !== undefined) {
      const name = normalizeString(params.name, 120, { required: true })
      if (name === null) errors.push('saved-search name is invalid')
      else { out.name = name; hasQuery = true }
    }
    if (params.match !== undefined) {
      if (typeof params.match === 'boolean') {
        out.match = params.match
      } else if (typeof params.match === 'string') {
        const match = params.match.trim().toLowerCase()
        if (!match || match.length > 40) errors.push('saved-search match is invalid')
        else out.match = match
      } else {
        errors.push('saved-search match must be a string or boolean')
      }
    }
    if (!hasQuery) errors.push('saved-search trigger needs queryId or name')
    return hasQuery ? out : null
  }
  if (type === 'account-tx') {
    const account = normalizeHiveAccount(params.account)
    if (!account) errors.push('account-tx account must be a valid Hive account')
    let opTypes = params.opTypes
    if (typeof opTypes === 'string') opTypes = opTypes.split(/[,\s]+/)
    if (!Array.isArray(opTypes) || !opTypes.length || opTypes.length > 20) {
      errors.push('account-tx opTypes must be a list of 1-20 operation types')
      opTypes = null
    }
    const cleanOps = []
    if (opTypes) {
      for (const item of opTypes) {
        const op = typeof item === 'string' ? item.trim().toLowerCase() : ''
        if (!op || !SHORT_CODE_RE.test(op)) {
          errors.push('account-tx opType is invalid: ' + String(item))
          continue
        }
        if (!cleanOps.includes(op)) cleanOps.push(op)
      }
      if (!cleanOps.length) errors.push('account-tx needs at least one operation type')
    }
    if (!account || !cleanOps.length) return null
    return { account, opTypes: cleanOps }
  }
  if (type === 'proposal') {
    const rawId = params.proposalId
    const proposalId = typeof rawId === 'string' && /^\d+$/.test(rawId.trim())
      ? Number(rawId.trim())
      : (typeof rawId === 'number' && Number.isInteger(rawId) && rawId > 0 ? rawId : null)
    if (proposalId === null || proposalId <= 0) errors.push('proposal trigger needs a positive integer proposalId')
    const status = normalizeStatus(params.status)
    if (status === null) errors.push('proposal status is invalid')
    if (proposalId === null || proposalId <= 0 || status === null) return null
    const out = { proposalId }
    if (status !== undefined) out.status = status
    return out
  }
  if (type === 'witness') {
    const witness = normalizeHiveAccount(params.witness)
    if (!witness) errors.push('witness trigger needs a valid Hive account')
    const status = normalizeStatus(params.status)
    if (status === null) errors.push('witness status is invalid')
    let missed
    if (params.missed !== undefined) {
      if (typeof params.missed === 'boolean') {
        missed = params.missed
      } else {
        const count = finiteNumber(params.missed)
        if (count === null || count < 0 || !Number.isInteger(count)) errors.push('witness missed must be a boolean or non-negative integer')
        else missed = count
      }
    }
    if (!witness || status === null) return null
    const out = { witness }
    if (status !== undefined) out.status = status
    if (missed !== undefined) out.missed = missed
    return out
  }
  return null
}

function normalizeTrigger (raw, errors) {
  if (!isPlainObject(raw)) {
    errors.push('trigger must be an object')
    return null
  }
  for (const key of Object.keys(raw)) {
    if (key === 'type' || key === 'params') continue
    const lower = key.toLowerCase()
    errors.push((FORBIDDEN_KEYS.has(lower) || lower.startsWith('__') ? 'forbidden trigger field: ' : 'unknown trigger field: ') + key)
  }
  const type = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : ''
  if (!TRIGGER_TYPES.includes(type)) {
    errors.push('trigger type not allowed: ' + String(raw.type))
    return null
  }
  const params = normalizeTriggerParams(type, raw.params, errors)
  if (!params) return null
  return { type, params }
}

function normalizeConditionValue (op, value, errors, index) {
  if (op === 'in') {
    if (!Array.isArray(value) || !value.length || value.length > 50) {
      errors.push('condition ' + index + ' value for in must be a non-empty list (max 50)')
      return null
    }
    const out = []
    for (const item of value) {
      if (typeof item === 'string') {
        const trimmed = item.trim()
        if (!trimmed || trimmed.length > MAX_CONDITION_VALUE_LENGTH) {
          errors.push('condition ' + index + ' list value is invalid')
          return null
        }
        out.push(trimmed)
      } else if (typeof item === 'number' && Number.isFinite(item)) {
        out.push(item)
      } else if (typeof item === 'boolean') {
        out.push(item)
      } else {
        errors.push('condition ' + index + ' list values must be scalars')
        return null
      }
    }
    return out
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed || trimmed.length > MAX_CONDITION_VALUE_LENGTH) {
      errors.push('condition ' + index + ' value is invalid')
      return null
    }
    return trimmed
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'boolean') return value
  errors.push('condition ' + index + ' value must be a scalar')
  return null
}

function normalizeConditions (raw, errors) {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    errors.push('conditions must be a list')
    return []
  }
  if (raw.length > MAX_CONDITIONS) {
    errors.push('too many conditions (max ' + MAX_CONDITIONS + ')')
  }
  const out = []
  for (let index = 0; index < Math.min(raw.length, MAX_CONDITIONS); index += 1) {
    const item = raw[index]
    if (!isPlainObject(item)) {
      errors.push('condition ' + index + ' must be an object')
      continue
    }
    let valid = true
    for (const key of Object.keys(item)) {
      if (key === 'field' || key === 'op' || key === 'value') continue
      errors.push((FORBIDDEN_KEYS.has(key.toLowerCase()) ? 'forbidden condition field: ' : 'unknown condition field: ') + key)
      valid = false
    }
    const field = typeof item.field === 'string' ? item.field.trim() : ''
    if (!CONDITION_FIELDS.includes(field)) {
      errors.push('condition ' + index + ' field not allowed: ' + String(item.field))
      valid = false
    }
    const op = typeof item.op === 'string' ? item.op.trim().toLowerCase() : ''
    if (!CONDITION_OPS.includes(op)) {
      errors.push('condition ' + index + ' operator not allowed: ' + String(item.op))
      valid = false
    }
    const value = valid ? normalizeConditionValue(op, item.value, errors, index) : null
    if (value === null) valid = false
    if (valid) out.push({ field, op, value })
  }
  return out
}

function normalizeActions (raw, errors) {
  if (!Array.isArray(raw) || !raw.length) {
    errors.push('actions must be a non-empty list')
    return []
  }
  if (raw.length > MAX_ACTIONS) {
    errors.push('too many actions (max ' + MAX_ACTIONS + ')')
  }
  const out = []
  for (let index = 0; index < Math.min(raw.length, MAX_ACTIONS); index += 1) {
    const item = raw[index]
    if (!isPlainObject(item)) {
      errors.push('action ' + index + ' must be an object')
      continue
    }
    let valid = true
    for (const key of Object.keys(item)) {
      if (key === 'type' || key === 'params') continue
      errors.push((FORBIDDEN_KEYS.has(key.toLowerCase()) ? 'forbidden action field: ' : 'unknown action field: ') + key)
      valid = false
    }
    const type = typeof item.type === 'string' ? item.type.trim().toLowerCase() : ''
    if (!ACTION_TYPES.includes(type)) {
      errors.push('action type not allowed: ' + String(item.type))
      valid = false
    }
    const rawParams = item.params === undefined ? {} : item.params
    if (!isPlainObject(rawParams)) {
      errors.push('action ' + index + ' params must be an object')
    } else {
      const safety = jsonSafetyError(rawParams, 'action.params')
      if (safety) {
        errors.push(safety)
      } else if (valid) {
        const clean = sanitizeActionParams(rawParams)
        let encoded
        try { encoded = JSON.stringify(clean) } catch { encoded = '' }
        if (!encoded || encoded.length > MAX_ACTION_PARAMS_BYTES) {
          errors.push('action ' + index + ' params are too large')
        } else {
          out.push({ type, params: clean })
        }
      }
    }
  }
  return out
}

function buildRecipe (raw, now, errors) {
  if (!isPlainObject(raw)) {
    errors.push('recipe must be an object')
    return null
  }
  const forbidden = findForbiddenKey(raw)
  if (forbidden) errors.push('forbidden field: ' + forbidden)
  for (const key of Object.keys(raw)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      const lower = key.toLowerCase()
      if (FORBIDDEN_KEYS.has(lower) || lower.startsWith('__') || lower.startsWith('on')) continue
      errors.push('unknown field: ' + key)
    }
  }
  if (raw.v !== undefined && raw.v !== 1) errors.push('unsupported recipe version')
  if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') errors.push('enabled must be a boolean')

  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!id) errors.push('id is required')
  else if (!ID_RE.test(id)) errors.push('id is invalid')

  const name = normalizeString(raw.name, MAX_NAME_LENGTH, { required: true })
  if (name === null) errors.push('name must be 1-' + MAX_NAME_LENGTH + ' characters')

  const trigger = normalizeTrigger(raw.trigger, errors)
  const conditions = normalizeConditions(raw.conditions, errors)
  const actions = normalizeActions(raw.actions, errors)

  let cooldownMs = 0
  if (raw.cooldownMs !== undefined) {
    const parsed = finiteNumber(raw.cooldownMs)
    if (parsed === null || parsed < 0 || parsed > MAX_COOLDOWN_MS) {
      errors.push('cooldownMs must be between 0 and ' + MAX_COOLDOWN_MS)
    } else {
      cooldownMs = Math.floor(parsed)
    }
  }

  const createdAt = raw.createdAt === undefined ? now : timestampOrNull(raw.createdAt)
  if (createdAt === null) errors.push('createdAt is invalid')
  const updatedAtRaw = raw.updatedAt === undefined ? createdAt : timestampOrNull(raw.updatedAt)
  if (updatedAtRaw === null) errors.push('updatedAt is invalid')
  let lastFiredAt
  if (raw.lastFiredAt !== undefined) {
    const parsed = timestampOrNull(raw.lastFiredAt)
    if (parsed === null) errors.push('lastFiredAt is invalid')
    else lastFiredAt = parsed
  }

  if (errors.length) return null
  const recipe = {
    v: 1,
    id,
    name,
    enabled: raw.enabled !== false,
    trigger,
    conditions,
    actions,
    cooldownMs,
    createdAt,
    updatedAt: updatedAtRaw
  }
  if (lastFiredAt !== undefined) recipe.lastFiredAt = lastFiredAt
  return recipe
}

export function validateRecipe (raw, { now = Date.now() } = {}) {
  const errors = []
  const recipe = buildRecipe(raw, nowValue(now), errors)
  return {
    valid: errors.length === 0,
    errors,
    recipe: errors.length === 0 ? recipe : null
  }
}

export function normalizeRecipe (raw, now = Date.now()) {
  const errors = []
  return buildRecipe(raw, nowValue(now), errors)
}

export function createRecipe (input = {}, options = {}) {
  if (!isPlainObject(input)) return null
  const opts = typeof options === 'number' ? { now: options } : (isPlainObject(options) ? options : {})
  const now = nowValue(opts.now ?? Date.now())
  const candidate = {
    ...input,
    v: input.v === undefined ? 1 : input.v,
    id: input.id || opts.id || newId('recipe'),
    enabled: input.enabled === undefined ? true : input.enabled,
    conditions: input.conditions === undefined ? [] : input.conditions,
    cooldownMs: input.cooldownMs === undefined ? 0 : input.cooldownMs,
    createdAt: input.createdAt === undefined ? now : input.createdAt,
    updatedAt: input.updatedAt === undefined ? now : input.updatedAt
  }
  return normalizeRecipe(candidate, now)
}

function resolveUpdateOptions (value, fallback = Date.now()) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.floor(value))
  if (isPlainObject(value) && value.now !== undefined) return nowValue(value.now)
  return fallback
}

export function updateRecipe (target, idOrPatch = {}, patchOrOptions = {}, maybeOptions = {}) {
  if (Array.isArray(target)) {
    let id
    let patch
    let options
    if (isPlainObject(idOrPatch)) {
      id = typeof idOrPatch.id === 'string' ? idOrPatch.id : ''
      patch = idOrPatch
      options = isPlainObject(patchOrOptions) ? patchOrOptions : {}
    } else {
      id = typeof idOrPatch === 'string' ? idOrPatch : String(idOrPatch ?? '')
      patch = isPlainObject(patchOrOptions) ? patchOrOptions : {}
      options = typeof patchOrOptions === 'number'
        ? { now: patchOrOptions }
        : (isPlainObject(maybeOptions) ? maybeOptions : {})
    }
    if (!id) return target
    const now = resolveUpdateOptions(options, Date.now())
    let changed = false
    const next = target.map(rule => {
      if (changed || !rule || rule.id !== id) return rule
      changed = true
      const updated = updateRecipe(rule, patch, { now })
      return updated || rule
    })
    return changed ? next : target
  }
  if (isPlainObject(target) && Array.isArray(target.rules) && !target.trigger) {
    const id = typeof idOrPatch === 'string' ? idOrPatch : idOrPatch?.id
    if (!id) return target
    const patch = isPlainObject(idOrPatch) ? idOrPatch : (isPlainObject(patchOrOptions) ? patchOrOptions : {})
    const options = isPlainObject(maybeOptions) ? maybeOptions : (typeof patchOrOptions === 'number' ? { now: patchOrOptions } : {})
    const now = resolveUpdateOptions(options, Date.now())
    return normalizeRecipesState({
      ...target,
      rules: updateRecipe(target.rules, id, patch, { now }),
      updatedAt: now
    }, now)
  }
  if (isPlainObject(target) && target.id) {
    const patch = isPlainObject(idOrPatch) ? idOrPatch : {}
    const options = isPlainObject(idOrPatch)
      ? (typeof patchOrOptions === 'number' ? { now: patchOrOptions } : (isPlainObject(patchOrOptions) ? patchOrOptions : {}))
      : (typeof idOrPatch === 'number' ? { now: idOrPatch } : {})
    const now = resolveUpdateOptions(options, Date.now())
    const candidate = {
      ...target,
      ...patch,
      id: target.id,
      createdAt: target.createdAt,
      updatedAt: now
    }
    return normalizeRecipe(candidate, now)
  }
  return target
}

export function deleteRecipe (target, id, options = {}) {
  const targetId = typeof id === 'string' ? id : id?.id
  const now = resolveUpdateOptions(options, Date.now())
  if (Array.isArray(target)) {
    if (!targetId) return target
    return target.filter(rule => rule?.id !== targetId)
  }
  if (target && typeof target.getItem === 'function') {
    const state = readRecipesState(target, { now })
    return writeRecipesState(target, deleteRecipe(state, targetId, { now }), { now })
  }
  if (isPlainObject(target) && Array.isArray(target.rules)) {
    if (!targetId || !target.rules.some(rule => rule?.id === targetId)) return target
    return normalizeRecipesState({
      ...target,
      rules: target.rules.filter(rule => rule?.id !== targetId),
      updatedAt: now
    }, now)
  }
  return target
}

export function toggleRecipe (target, idOrEnabled, enabledOrOptions, maybeOptions = {}) {
  const applyToggle = (rule, desired, now) => {
    const nextEnabled = typeof desired === 'boolean' ? desired : !rule.enabled
    const updated = normalizeRecipe({
      ...rule,
      enabled: nextEnabled,
      updatedAt: now
    }, now)
    return updated || rule
  }
  if (Array.isArray(target)) {
    let id = ''
    let desired
    let options = {}
    if (typeof idOrEnabled === 'string') {
      id = idOrEnabled
      if (typeof enabledOrOptions === 'boolean') {
        desired = enabledOrOptions
        options = isPlainObject(maybeOptions) ? maybeOptions : {}
      } else if (typeof enabledOrOptions === 'number') {
        options = { now: enabledOrOptions }
      } else if (isPlainObject(enabledOrOptions)) {
        if (typeof enabledOrOptions.enabled === 'boolean') desired = enabledOrOptions.enabled
        options = enabledOrOptions
      }
    } else if (isPlainObject(idOrEnabled)) {
      id = typeof idOrEnabled.id === 'string' ? idOrEnabled.id : ''
      if (typeof idOrEnabled.enabled === 'boolean') desired = idOrEnabled.enabled
      options = isPlainObject(enabledOrOptions) ? enabledOrOptions : {}
    }
    if (!id) return target
    const now = resolveUpdateOptions(options, Date.now())
    let changed = false
    const next = target.map(rule => {
      if (changed || !rule || rule.id !== id) return rule
      changed = true
      return applyToggle(rule, desired, now)
    })
    return changed ? next : target
  }
  if (isPlainObject(target) && Array.isArray(target.rules) && !target.trigger) {
    const desired = typeof idOrEnabled === 'boolean' ? idOrEnabled : undefined
    const id = typeof idOrEnabled === 'string' ? idOrEnabled : (idOrEnabled?.id || '')
    const options = typeof idOrEnabled === 'boolean'
      ? (isPlainObject(enabledOrOptions) ? enabledOrOptions : {})
      : (typeof enabledOrOptions === 'number'
          ? { now: enabledOrOptions }
          : (isPlainObject(enabledOrOptions) ? enabledOrOptions : {}))
    const now = resolveUpdateOptions(options, Date.now())
    return normalizeRecipesState({
      ...target,
      rules: toggleRecipe(target.rules, id, desired, { now }),
      updatedAt: now
    }, now)
  }
  if (isPlainObject(target) && target.id) {
    const desired = typeof idOrEnabled === 'boolean' ? idOrEnabled : undefined
    const options = typeof idOrEnabled === 'boolean'
      ? (isPlainObject(enabledOrOptions) ? enabledOrOptions : {})
      : (typeof idOrEnabled === 'number' ? { now: idOrEnabled } : (isPlainObject(idOrEnabled) ? idOrEnabled : {}))
    const now = resolveUpdateOptions(options, Date.now())
    return applyToggle(target, desired, now)
  }
  return target
}

export function emptyRecipesState () {
  return {
    version: 1,
    rules: [],
    history: [],
    inbox: [],
    claims: {},
    notificationsEnabled: false,
    updatedAt: 0
  }
}

function normalizeHistoryEntry (raw, index, now) {
  if (!isPlainObject(raw)) return null
  const recipeId = typeof raw.recipeId === 'string' ? raw.recipeId.trim().slice(0, 80) : ''
  const recipeName = typeof raw.recipeName === 'string' ? raw.recipeName.trim().slice(0, MAX_NAME_LENGTH) : ''
  const action = typeof raw.action === 'string' && raw.action.trim()
    ? raw.action.trim().slice(0, 40)
    : (typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim().slice(0, 40) : 'history')
  const message = typeof raw.message === 'string' ? raw.message.trim().slice(0, 2000) : ''
  const eventKey = typeof raw.eventKey === 'string' ? raw.eventKey.slice(0, 200) : ''
  const at = timestampOrNull(raw.at ?? raw.triggeredAt ?? raw.createdAt) ?? 0
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim().slice(0, 120)
    : 'history-' + now.toString(36) + '-' + index
  const entry = {
    id,
    recipeId,
    recipeName,
    action,
    eventKey,
    message,
    at
  }
  if (typeof raw.title === 'string' && raw.title.trim()) entry.title = raw.title.trim().slice(0, 200)
  if (typeof raw.body === 'string' && raw.body.trim()) entry.body = raw.body.trim().slice(0, 2000)
  return entry
}

function normalizeInboxItem (raw, index, now) {
  if (!isPlainObject(raw)) return null
  const kind = ACTION_TYPES.includes(raw.kind) && raw.kind !== 'notify' && raw.kind !== 'history'
    ? raw.kind
    : 'draft'
  const recipeId = typeof raw.recipeId === 'string' ? raw.recipeId.trim().slice(0, 80) : ''
  const recipeName = typeof raw.recipeName === 'string' ? raw.recipeName.trim().slice(0, MAX_NAME_LENGTH) : ''
  const title = (typeof raw.title === 'string' && raw.title.trim()
    ? raw.title.trim()
    : (recipeName || 'Recipe draft')).slice(0, 200)
  const body = typeof raw.body === 'string' ? raw.body.trim().slice(0, 5000) : ''
  const tags = normalizeTags(raw.tags)
  const eventKey = typeof raw.eventKey === 'string' ? raw.eventKey.slice(0, 200) : ''
  const createdAt = timestampOrNull(raw.createdAt ?? raw.at) ?? 0
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim().slice(0, 120)
    : 'inbox-' + now.toString(36) + '-' + index
  let payload = null
  if (raw.payload !== undefined && raw.payload !== null) {
    const safety = jsonSafetyError(raw.payload, 'payload')
    if (!safety) payload = sanitizeJsonValue(raw.payload)
  }
  const status = typeof raw.status === 'string' && raw.status.trim() ? raw.status.trim().slice(0, 30) : 'pending'
  return {
    id,
    kind,
    recipeId,
    recipeName,
    title,
    body,
    tags,
    payload,
    eventKey,
    createdAt,
    status
  }
}

function normalizeInboxList (raw, now) {
  const source = Array.isArray(raw)
    ? raw
    : (isPlainObject(raw) && Array.isArray(raw.items) ? raw.items : [])
  const out = []
  const seen = new Set()
  for (let index = 0; index < source.length; index += 1) {
    const item = normalizeInboxItem(source[index], index, now)
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
    if (out.length >= MAX_INBOX) break
  }
  return out
}

function normalizeClaims (raw, now) {
  const out = {}
  if (!isPlainObject(raw)) return out
  const entries = []
  for (const [key, value] of Object.entries(raw)) {
    if (!key || key.length > 200) continue
    const expiry = timestampOrNull(value)
    if (expiry === null || expiry <= now) continue
    entries.push([key, expiry])
  }
  entries.sort((left, right) => right[1] - left[1])
  for (const [key, expiry] of entries.slice(0, MAX_CLAIMS)) out[key] = expiry
  return out
}

export function normalizeRecipesState (raw, now = Date.now()) {
  const at = nowValue(now)
  const empty = emptyRecipesState()
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw.replace(/^__q_objt\|/, '')) } catch { return empty }
  }
  if (!isPlainObject(raw)) return empty
  const version = raw.version !== undefined ? raw.version : raw.v
  if (version !== undefined && version !== 1) return empty
  const rules = []
  const seenRuleIds = new Set()
  for (const item of Array.isArray(raw.rules) ? raw.rules : []) {
    const rule = normalizeRecipe(item, at)
    if (!rule || seenRuleIds.has(rule.id)) continue
    seenRuleIds.add(rule.id)
    rules.push(rule)
    if (rules.length >= MAX_RECIPES) break
  }
  const history = []
  const seenHistoryIds = new Set()
  for (let index = 0; index < (Array.isArray(raw.history) ? raw.history.length : 0); index += 1) {
    const entry = normalizeHistoryEntry(raw.history[index], index, at)
    if (!entry || seenHistoryIds.has(entry.id)) continue
    seenHistoryIds.add(entry.id)
    history.push(entry)
    if (history.length >= MAX_HISTORY) break
  }
  const inbox = normalizeInboxList(raw.inbox, at)
  const updatedAt = timestampOrNull(raw.updatedAt) ?? 0
  return {
    version: 1,
    rules,
    history,
    inbox,
    claims: normalizeClaims(raw.claims, at),
    notificationsEnabled: raw.notificationsEnabled === true,
    updatedAt
  }
}

function resolveStorage (storage) {
  if (storage === null) return null
  if (storage && (typeof storage.getItem === 'function' || typeof storage.get === 'function')) return storage
  return browserStorage('localStorage')
}

export function readRecipeInbox (storage, now = Date.now()) {
  const resolved = resolveStorage(storage)
  const raw = readStoredJson(resolved, RECIPE_INBOX_KEY, null)
  if (raw === null || raw === undefined) return []
  return normalizeInboxList(raw, nowValue(now))
}

export function readRecipesState (storage, { now = Date.now() } = {}) {
  const at = nowValue(now)
  const resolved = resolveStorage(storage)
  if (!resolved) return emptyRecipesState()
  const raw = readStoredJson(resolved, RECIPES_STORAGE_KEY, null)
  const state = normalizeRecipesState(raw, at)
  if (!state.inbox.length) {
    const separate = readRecipeInbox(resolved, at)
    if (separate.length) state.inbox = separate
  }
  return state
}

function publishRecipesChange () {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof Event !== 'undefined') {
      window.dispatchEvent(new Event('banksia:recipes-changed'))
    }
  } catch {
    // Cross-tab observers are optional.
  }
}

export function writeRecipesState (storage, state, { now = Date.now(), broadcast = true } = {}) {
  const at = nowValue(now)
  const resolved = resolveStorage(storage)
  const normalized = normalizeRecipesState({
    ...(isPlainObject(state) ? state : {}),
    version: 1,
    updatedAt: at
  }, at)
  if (!resolved) return normalized
  storageSetJson(resolved, RECIPES_STORAGE_KEY, normalized)
  storageSetJson(resolved, RECIPE_INBOX_KEY, normalized.inbox)
  if (broadcast) publishRecipesChange()
  return normalized
}

export function writeRecipeInbox (storage, items, { now = Date.now(), syncState = true } = {}) {
  const at = nowValue(now)
  const resolved = resolveStorage(storage)
  const inbox = normalizeInboxList(items, at)
  if (!resolved) return inbox
  storageSetJson(resolved, RECIPE_INBOX_KEY, inbox)
  if (syncState) {
    const state = readRecipesState(resolved, { now: at })
    writeRecipesState(resolved, { ...state, inbox }, { now: at })
  }
  return inbox
}

export function clearRecipeInbox (storage, { now = Date.now() } = {}) {
  const at = nowValue(now)
  const resolved = resolveStorage(storage)
  const state = readRecipesState(resolved, { now: at })
  if (resolved) storageRemove(resolved, RECIPE_INBOX_KEY)
  return writeRecipesState(resolved, { ...state, inbox: [], updatedAt: at }, { now: at })
}

export function removeRecipeInboxItem (storage, id, { now = Date.now() } = {}) {
  const at = nowValue(now)
  const resolved = resolveStorage(storage)
  if (!id) return readRecipeInbox(resolved, at)
  const state = readRecipesState(resolved, { now: at })
  const next = state.inbox.filter(item => item.id !== id)
  return writeRecipesState(resolved, { ...state, inbox: next, updatedAt: at }, { now: at }).inbox
}

function numeric (value) {
  const number = finiteNumber(value)
  return number
}

function normalizeComparableString (value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : String(value ?? '').trim().toLowerCase()
}

function looseEqual (left, right) {
  if (typeof left === 'number' || typeof right === 'number') {
    const leftNumber = typeof left === 'number' ? left : finiteNumber(left)
    const rightNumber = typeof right === 'number' ? right : finiteNumber(right)
    if (leftNumber !== null && rightNumber !== null) return leftNumber === rightNumber
  }
  if (typeof left === 'boolean' || typeof right === 'boolean') {
    if (typeof left === 'boolean' && typeof right === 'boolean') return left === right
  }
  return normalizeComparableString(left) === normalizeComparableString(right)
}

function evaluateCondition (condition, event) {
  const actual = event[condition.field]
  if (actual === undefined || actual === null) return false
  const expected = condition.value
  switch (condition.op) {
    case 'eq':
      return looseEqual(actual, expected)
    case 'neq':
      return !looseEqual(actual, expected)
    case 'gt': {
      const left = numeric(actual)
      const right = numeric(expected)
      return left !== null && right !== null && left > right
    }
    case 'gte': {
      const left = numeric(actual)
      const right = numeric(expected)
      return left !== null && right !== null && left >= right
    }
    case 'lt': {
      const left = numeric(actual)
      const right = numeric(expected)
      return left !== null && right !== null && left < right
    }
    case 'lte': {
      const left = numeric(actual)
      const right = numeric(expected)
      return left !== null && right !== null && left <= right
    }
    case 'contains': {
      if (Array.isArray(actual)) {
        return actual.some(item => looseEqual(item, expected))
      }
      if (typeof actual !== 'string') return false
      return actual.toLowerCase().includes(String(expected).toLowerCase())
    }
    case 'in': {
      if (!Array.isArray(expected)) return false
      if (Array.isArray(actual)) {
        return actual.some(item => expected.some(candidate => looseEqual(item, candidate)))
      }
      return expected.some(candidate => looseEqual(actual, candidate))
    }
    default:
      return false
  }
}

function triggerMatches (recipe, event) {
  const trigger = recipe.trigger
  if (event.recipeId !== undefined && event.recipeId !== null && event.recipeId !== '' && recipe.id !== String(event.recipeId)) {
    return { matched: false, reason: 'recipe-mismatch' }
  }
  if (event.type !== trigger.type) return { matched: false, reason: 'trigger-mismatch' }
  const params = trigger.params
  if (trigger.type === 'manual') return { matched: true }
  if (trigger.type === 'price') {
    const asset = normalizeAsset(event.asset)
    if (!asset || asset !== params.asset) return { matched: false, reason: 'trigger-mismatch' }
    const value = numeric(event.value ?? event.price)
    if (value === null) return { matched: false, reason: 'trigger-mismatch' }
    const cross = params.direction === 'above' ? value >= params.threshold : value <= params.threshold
    return cross ? { matched: true } : { matched: false, reason: 'trigger-mismatch' }
  }
  if (trigger.type === 'balance') {
    const asset = normalizeAsset(event.asset)
    if (!asset || asset !== params.asset) return { matched: false, reason: 'trigger-mismatch' }
    const value = numeric(event.amount ?? event.value ?? event.balance)
    if (value === null) return { matched: false, reason: 'trigger-mismatch' }
    const cross = params.direction === 'above' ? value >= params.amount : value <= params.amount
    return cross ? { matched: true } : { matched: false, reason: 'trigger-mismatch' }
  }
  if (trigger.type === 'saved-search') {
    if (params.queryId !== undefined) {
      const eventQueryId = event.queryId ?? event.searchId ?? event.query?.id
      if (eventQueryId === undefined || eventQueryId === null || String(eventQueryId) !== params.queryId) {
        return { matched: false, reason: 'trigger-mismatch' }
      }
    }
    if (params.name !== undefined) {
      const eventName = event.name ?? event.queryName ?? event.query?.name
      if (eventName === undefined || eventName === null || normalizeComparableString(eventName) !== normalizeComparableString(params.name)) {
        return { matched: false, reason: 'trigger-mismatch' }
      }
    }
    if (params.match !== undefined) {
      const eventMatch = event.match ?? event.change ?? event.kind
      if (typeof params.match === 'boolean') {
        if (Boolean(eventMatch) !== params.match) return { matched: false, reason: 'trigger-mismatch' }
      } else if (normalizeComparableString(eventMatch) !== normalizeComparableString(params.match)) {
        return { matched: false, reason: 'trigger-mismatch' }
      }
    }
    return { matched: true }
  }
  if (trigger.type === 'account-tx') {
    const account = typeof event.account === 'string' ? event.account.trim().toLowerCase() : ''
    if (!account || account !== params.account) return { matched: false, reason: 'trigger-mismatch' }
    const op = typeof event.opType === 'string'
      ? event.opType
      : (typeof event.operation === 'string' ? event.operation : (typeof event.op === 'string' ? event.op : ''))
    const opLower = op.trim().toLowerCase()
    if (!opLower || !params.opTypes.includes(opLower)) return { matched: false, reason: 'trigger-mismatch' }
    return { matched: true }
  }
  if (trigger.type === 'proposal') {
    const proposalId = event.proposalId ?? event.id ?? event.proposal?.id
    if (proposalId === undefined || proposalId === null || String(proposalId) !== String(params.proposalId)) {
      return { matched: false, reason: 'trigger-mismatch' }
    }
    if (params.status !== undefined) {
      const status = normalizeComparableString(event.status ?? event.proposal?.status)
      if (status !== params.status) return { matched: false, reason: 'trigger-mismatch' }
    }
    return { matched: true }
  }
  if (trigger.type === 'witness') {
    const witness = normalizeHiveAccount(event.witness ?? event.account)
    if (!witness || witness !== params.witness) return { matched: false, reason: 'trigger-mismatch' }
    if (params.status !== undefined) {
      const status = normalizeComparableString(event.status)
      if (status !== params.status) return { matched: false, reason: 'trigger-mismatch' }
    }
    if (params.missed !== undefined) {
      if (typeof params.missed === 'boolean') {
        if (Boolean(event.missed) !== params.missed) return { matched: false, reason: 'trigger-mismatch' }
      } else {
        const missed = numeric(event.missedCount ?? (event.missed === true ? 1 : (event.missed === false ? 0 : event.missed)))
        if (missed === null || missed < params.missed) return { matched: false, reason: 'trigger-mismatch' }
      }
    }
    return { matched: true }
  }
  return { matched: false, reason: 'trigger-mismatch' }
}

export function evaluateRecipe ({ recipe, event, now = Date.now() } = {}) {
  const at = nowValue(now)
  const normalized = normalizeRecipe(recipe, at)
  if (!normalized) return { matched: false, reason: 'invalid-recipe', actions: [] }
  if (!isPlainObject(event) || typeof event.type !== 'string' || !event.type.trim()) {
    return { matched: false, reason: 'invalid-event', actions: [] }
  }
  if (!normalized.enabled) return { matched: false, reason: 'disabled', actions: [] }
  const trigger = triggerMatches(normalized, event)
  if (!trigger.matched) return { matched: false, reason: trigger.reason, actions: [] }
  for (const condition of normalized.conditions) {
    if (!evaluateCondition(condition, event)) {
      return { matched: false, reason: 'condition-mismatch', actions: [] }
    }
  }
  if (normalized.cooldownMs > 0 && normalized.lastFiredAt !== undefined) {
    const elapsed = at - normalized.lastFiredAt
    if (elapsed < normalized.cooldownMs) {
      return { matched: false, reason: 'cooldown', actions: [] }
    }
  }
  return {
    matched: true,
    reason: 'matched',
    actions: normalized.actions.map(action => ({ type: action.type, params: { ...action.params } }))
  }
}

function hashString (value) {
  const text = String(value ?? '')
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function stableStringify (value, depth = 0, seen = new WeakSet()) {
  if (depth > 6) return '"[depth]"'
  if (value === null) return 'null'
  const type = typeof value
  if (type === 'string' || type === 'number' || type === 'boolean') return JSON.stringify(value)
  if (type === 'undefined' || type === 'function' || type === 'symbol' || type === 'bigint') return 'null'
  if (Array.isArray(value)) {
    return '[' + value.map(item => stableStringify(item, depth + 1, seen)).join(',') + ']'
  }
  if (type === 'object') {
    if (seen.has(value)) return '"[circular]"'
    seen.add(value)
    const keys = Object.keys(value).sort()
    return '{' + keys.map(key => JSON.stringify(key) + ':' + stableStringify(value[key], depth + 1, seen)).join(',') + '}'
  }
  return 'null'
}

function eventKeyOf (event) {
  for (const key of [event.key, event.eventKey, event.id]) {
    if (typeof key === 'string' && key.trim()) return key.trim()
    if (typeof key === 'number' && Number.isFinite(key)) return String(key)
  }
  const canonical = { ...event }
  delete canonical.key
  delete canonical.eventKey
  delete canonical.id
  return 'event-' + hashString(stableStringify(canonical))
}

function sanitizeEventSnapshot (event) {
  const out = {}
  for (const key of Object.keys(event)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase()) || key.startsWith('__')) continue
    const value = sanitizeJsonValue(event[key], 0)
    if (value !== null && value !== undefined) out[key] = value
  }
  return out
}

function renderTemplate (template, recipe, event) {
  if (typeof template !== 'string') return ''
  const context = {
    ...sanitizeEventSnapshot(event),
    recipeName: recipe.name,
    recipeId: recipe.id,
    triggerType: recipe.trigger.type
  }
  const rendered = template.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (match, key) => {
    if (!(key in context)) return match
    const value = context[key]
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : match
  })
  return rendered.slice(0, 2000)
}

function describeEvent (recipe, event) {
  const details = []
  if (event.asset) details.push(String(event.asset))
  const value = event.value ?? event.amount
  if (value !== undefined && value !== null) details.push(String(value))
  if (event.account) details.push('@' + String(event.account))
  if (event.author) details.push('@' + String(event.author) + (event.permlink ? '/' + String(event.permlink) : ''))
  if (event.proposalId !== undefined) details.push('proposal ' + String(event.proposalId))
  if (event.witness) details.push('witness ' + String(event.witness))
  let message = recipe.name + ': ' + recipe.trigger.type + ' matched'
  if (details.length) message += ' (' + details.join(', ') + ')'
  return message.slice(0, 2000)
}

function pickParam (params, keys) {
  for (const key of keys) {
    if (params[key] !== undefined && params[key] !== null && params[key] !== '') return params[key]
  }
  return undefined
}

function maybeNotifyBrowser (NotificationImpl, title, body, tag) {
  if (!NotificationImpl || NotificationImpl.permission !== 'granted') return false
  try {
    new NotificationImpl(title, { body, tag })
    return true
  } catch {
    return false
  }
}

function appendHistoryEntry (state, entry, now) {
  state.history = [entry, ...state.history].slice(0, MAX_HISTORY)
  state.updatedAt = now
}

function appendInboxEntry (state, entry, now) {
  state.inbox = [entry, ...state.inbox].slice(0, MAX_INBOX)
  state.updatedAt = now
}

function dispatchAction ({ action, recipe, event, now, state, NotificationImpl }) {
  const params = action.params || {}
  if (action.type === 'notify') {
    const title = renderTemplate(pickParam(params, ['title', 'subject']) ?? recipe.name, recipe, event) || recipe.name
    const body = renderTemplate(
      pickParam(params, ['body', 'message', 'text']) ?? event.message ?? describeEvent(recipe, event),
      recipe,
      event
    )
    const tag = renderTemplate(pickParam(params, ['tag']) ?? 'recipe-' + recipe.id, recipe, event)
    const entry = {
      id: newId('history'),
      recipeId: recipe.id,
      recipeName: recipe.name,
      action: 'notify',
      eventKey: eventKeyForResult(event),
      title,
      body,
      message: body || title,
      at: now
    }
    appendHistoryEntry(state, entry, now)
    let notified = false
    if (state.notificationsEnabled === true) {
      notified = maybeNotifyBrowser(NotificationImpl, title, body, tag)
    }
    return { type: 'notify', historyId: entry.id, notified }
  }
  if (action.type === 'history') {
    const message = renderTemplate(
      pickParam(params, ['message', 'body', 'title', 'text']) ?? event.message ?? describeEvent(recipe, event),
      recipe,
      event
    ) || describeEvent(recipe, event)
    const entry = {
      id: newId('history'),
      recipeId: recipe.id,
      recipeName: recipe.name,
      action: 'history',
      eventKey: eventKeyForResult(event),
      message,
      at: now
    }
    appendHistoryEntry(state, entry, now)
    return { type: 'history', historyId: entry.id }
  }
  if (action.type === 'draft') {
    const title = renderTemplate(pickParam(params, ['title', 'subject']) ?? recipe.name, recipe, event) || recipe.name
    const body = renderTemplate(
      pickParam(params, ['body', 'message', 'text']) ?? event.message ?? describeEvent(recipe, event),
      recipe,
      event
    )
    const tags = normalizeTags(params.tags ?? event.tags)
    const item = {
      id: newId('inbox'),
      kind: 'draft',
      recipeId: recipe.id,
      recipeName: recipe.name,
      title: title.slice(0, 200),
      body,
      tags,
      payload: null,
      eventKey: eventKeyForResult(event),
      createdAt: now,
      status: 'pending'
    }
    appendInboxEntry(state, item, now)
    return { type: 'draft', inboxId: item.id, title: item.title, tags: item.tags }
  }
  if (action.type === 'prefill' || action.type === 'save') {
    const title = renderTemplate(pickParam(params, ['title', 'subject', 'label']) ?? recipe.name, recipe, event) || recipe.name
    const body = renderTemplate(
      pickParam(params, ['body', 'message', 'text']) ?? event.message ?? describeEvent(recipe, event),
      recipe,
      event
    )
    const tags = normalizeTags(params.tags ?? event.tags)
    const explicitPayload = pickParam(params, ['payload', 'data', 'fields'])
    let payload
    if (explicitPayload !== undefined && isPlainObject(explicitPayload)) {
      payload = sanitizeActionParams(explicitPayload)
    } else if (explicitPayload !== undefined) {
      payload = sanitizeJsonValue(explicitPayload)
    } else {
      payload = sanitizeActionParams({
        event: sanitizeEventSnapshot(event),
        trigger: recipe.trigger
      })
    }
    const item = {
      id: newId('inbox'),
      kind: action.type,
      recipeId: recipe.id,
      recipeName: recipe.name,
      title: title.slice(0, 200),
      body,
      tags,
      payload,
      eventKey: eventKeyForResult(event),
      createdAt: now,
      status: 'pending'
    }
    appendInboxEntry(state, item, now)
    return { type: action.type, inboxId: item.id, title: item.title, tags: item.tags }
  }
  return { type: action.type, ok: false, error: 'action not allowed' }
}

// Avoid recomputing the event key from inside dispatch; set on the event
// context passed by runRecipes.
function eventKeyForResult (event) {
  return typeof event.__recipeEventKey === 'string' ? event.__recipeEventKey : eventKeyOf(event)
}

function makeClaimToken (now) {
  tokenCounter += 1
  return now.toString(36) + ':' + tokenCounter.toString(36) + ':' + randomSuffix()
}

function parseMarker (raw) {
  if (raw === null || raw === undefined || raw === '') return null
  if (isPlainObject(raw)) return raw
  try {
    const parsed = JSON.parse(String(raw).replace(/^__q_objt\|/, ''))
    return isPlainObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

function claimEventOnce ({ storage, claimKey, now }) {
  if (!storage) return { claimed: true, token: null }
  const markerKey = RECIPE_CLAIM_PREFIX + hashString(claimKey)
  const existing = parseMarker(storageGet(storage, markerKey))
  if (existing) {
    const expiry = finiteNumber(existing.exp)
    if (expiry !== null && expiry > now) return { claimed: false, reason: 'duplicate' }
    storageRemove(storage, markerKey)
  }
  const token = makeClaimToken(now)
  const payload = JSON.stringify({ token, exp: now + CLAIM_TTL_MS })
  const written = storageSetRaw(storage, markerKey, payload)
  if (!written) return { claimed: true, token }
  const verify = parseMarker(storageGet(storage, markerKey))
  if (!verify || verify.token !== token) return { claimed: false, reason: 'duplicate' }
  return { claimed: true, token }
}

function loadStateForRun (storage, now) {
  if (!storage) return emptyRecipesState()
  const state = readRecipesState(storage, { now })
  if (!state.inbox.length) {
    const separate = readRecipeInbox(storage, now)
    if (separate.length) state.inbox = separate
  }
  return state
}

function upsertRuleLastFired (state, recipe, now, addIfMissing) {
  const lastFiredAt = Math.max(timestampOrNull(recipe.lastFiredAt) ?? 0, now)
  const index = state.rules.findIndex(rule => rule.id === recipe.id)
  if (index >= 0) {
    state.rules[index] = { ...state.rules[index], lastFiredAt }
    return
  }
  if (!addIfMissing) return
  const added = normalizeRecipe({ ...recipe, lastFiredAt }, now)
  if (!added) return
  state.rules.push(added)
  if (state.rules.length > MAX_RECIPES) state.rules = state.rules.slice(-MAX_RECIPES)
}

export function runRecipes ({
  rules,
  event,
  now = Date.now(),
  storage,
  dispatcher,
  NotificationImpl
} = {}) {
  const at = nowValue(now)
  const resolved = resolveStorage(storage)
  if (!isPlainObject(event) || typeof event.type !== 'string' || !event.type.trim()) {
    return { ok: false, error: 'invalid-event', matched: 0, fired: [], actions: [], skipped: [] }
  }
  const state = loadStateForRun(resolved, at)
  const rawRules = Array.isArray(rules) ? rules : state.rules
  const candidates = []
  const skipped = []
  for (let index = 0; index < rawRules.length; index += 1) {
    const rawRule = rawRules[index]
    if (index >= MAX_RECIPES) {
      skipped.push({ recipeId: rawRule && typeof rawRule.id === 'string' ? rawRule.id : null, reason: 'rule-cap' })
      continue
    }
    const normalized = normalizeRecipe(rawRule, at)
    if (!normalized) {
      skipped.push({ recipeId: rawRule && typeof rawRule.id === 'string' ? rawRule.id : null, reason: 'invalid-recipe' })
      continue
    }
    const stored = state.rules.find(rule => rule.id === normalized.id)
    if (stored) {
      const storedLast = timestampOrNull(stored.lastFiredAt)
      if (storedLast !== null && storedLast > (normalized.lastFiredAt ?? 0)) normalized.lastFiredAt = storedLast
    }
    candidates.push(normalized)
  }

  const fired = []
  const allActions = []
  const eventKey = eventKeyOf(event)
  const effectiveEvent = { ...event }
  try {
    Object.defineProperty(effectiveEvent, '__recipeEventKey', {
      value: eventKey,
      enumerable: false,
      configurable: true
    })
  } catch {
    // Fall back to recomputing the key from the event.
  }
  const notifications = NotificationImpl ?? (typeof Notification !== 'undefined' ? Notification : null)

  for (const recipe of candidates) {
    const evaluation = evaluateRecipe({ recipe, event: effectiveEvent, now: at })
    if (!evaluation.matched) {
      if (evaluation.reason !== 'recipe-mismatch' && evaluation.reason !== 'trigger-mismatch' && evaluation.reason !== 'condition-mismatch') {
        skipped.push({ recipeId: recipe.id, reason: evaluation.reason })
      }
      continue
    }
    const claimKey = recipe.id + ':' + hashString(eventKey)
    if (state.claims[claimKey] !== undefined && (timestampOrNull(state.claims[claimKey]) ?? 0) > at) {
      skipped.push({ recipeId: recipe.id, reason: 'duplicate' })
      continue
    }
    const claim = claimEventOnce({ storage: resolved, claimKey, now: at })
    if (!claim.claimed) {
      skipped.push({ recipeId: recipe.id, reason: claim.reason || 'duplicate' })
      continue
    }
    state.claims = normalizeClaims({
      ...state.claims,
      [claimKey]: at + CLAIM_TTL_MS
    }, at)
    upsertRuleLastFired(state, recipe, at, Array.isArray(rules))
    recipe.lastFiredAt = at

    const actionResults = []
    for (const action of evaluation.actions) {
      if (typeof dispatcher === 'function') {
        try {
          const result = dispatcher(action, {
            recipe,
            event: effectiveEvent,
            now: at,
            state,
            storage: resolved
          })
          actionResults.push({ type: action.type, ok: true, result })
        } catch (error) {
          actionResults.push({
            type: action.type,
            ok: false,
            error: error && error.message ? error.message : String(error)
          })
        }
      } else {
        const result = dispatchAction({
          action,
          recipe,
          event: effectiveEvent,
          now: at,
          state,
          NotificationImpl: notifications
        })
        actionResults.push(result)
      }
      allActions.push({
        recipeId: recipe.id,
        recipeName: recipe.name,
        ...actionResults[actionResults.length - 1]
      })
    }
    fired.push({
      recipeId: recipe.id,
      recipeName: recipe.name,
      eventKey,
      trigger: recipe.trigger.type,
      matchedAt: at,
      actions: actionResults
    })
  }

  let saved = state
  if (fired.length) {
    saved = writeRecipesState(resolved, {
      ...state,
      version: 1,
      updatedAt: at
    }, { now: at })
  }
  return {
    ok: true,
    matched: fired.length,
    fired,
    actions: allActions,
    skipped,
    state: saved,
    eventKey
  }
}

export function setRecipeNotificationsEnabled (storage, enabled, { now = Date.now() } = {}) {
  const at = nowValue(now)
  const resolved = resolveStorage(storage)
  const state = readRecipesState(resolved, { now: at })
  const next = enabled === true
  if (state.notificationsEnabled === next) return state
  return writeRecipesState(resolved, {
    ...state,
    notificationsEnabled: next,
    updatedAt: at
  }, { now: at })
}

/**
 * Explicit user gesture helper. Never called by runRecipes or the runtime.
 */
export async function enableNotifications ({ storage, NotificationImpl, now = Date.now() } = {}) {
  const at = nowValue(now)
  const Impl = NotificationImpl ?? (typeof Notification !== 'undefined' ? Notification : null)
  if (!Impl) return { ok: false, permission: 'unsupported' }
  let permission = typeof Impl.permission === 'string' ? Impl.permission : 'default'
  try {
    if (permission !== 'granted' && typeof Impl.requestPermission === 'function') {
      permission = await Impl.requestPermission()
    }
  } catch {
    return { ok: false, permission: typeof Impl.permission === 'string' ? Impl.permission : 'denied' }
  }
  const granted = permission === 'granted'
  if (granted) setRecipeNotificationsEnabled(storage, true, { now: at })
  return { ok: granted, permission }
}

export function disableNotifications ({ storage, now = Date.now() } = {}) {
  return setRecipeNotificationsEnabled(storage, false, { now: nowValue(now) })
}

export function recipeSummary (recipe) {
  const normalized = normalizeRecipe(recipe)
  if (!normalized) return ''
  const params = normalized.trigger.params
  if (normalized.trigger.type === 'price') {
    return 'Price ' + params.asset + ' ' + params.direction + ' ' + params.threshold
  }
  if (normalized.trigger.type === 'balance') {
    return 'Balance ' + params.asset + ' ' + params.direction + ' ' + params.amount
  }
  if (normalized.trigger.type === 'saved-search') {
    return 'Saved search ' + (params.name || params.queryId || '') + (params.match !== undefined ? ' (' + String(params.match) + ')' : '')
  }
  if (normalized.trigger.type === 'account-tx') {
    return 'Account @' + params.account + ' ' + params.opTypes.join('/')
  }
  if (normalized.trigger.type === 'proposal') {
    return 'Proposal #' + params.proposalId + (params.status ? ' ' + params.status : '')
  }
  if (normalized.trigger.type === 'witness') {
    return 'Witness @' + params.witness + (params.status ? ' ' + params.status : '') + (params.missed !== undefined ? ' missed ' + String(params.missed) : '')
  }
  return 'Manual'
}

export function sampleEventForRecipe (recipe, now = Date.now()) {
  const normalized = normalizeRecipe(recipe, now)
  if (!normalized) return null
  const at = nowValue(now)
  const base = { key: 'sample:' + normalized.id + ':' + at, at }
  const params = normalized.trigger.params
  if (normalized.trigger.type === 'price') {
    return { ...base, type: 'price', asset: params.asset, value: params.threshold }
  }
  if (normalized.trigger.type === 'balance') {
    return { ...base, type: 'balance', asset: params.asset, amount: params.amount, value: params.amount }
  }
  if (normalized.trigger.type === 'saved-search') {
    return {
      ...base,
      type: 'saved-search',
      ...(params.queryId !== undefined ? { queryId: params.queryId } : {}),
      ...(params.name !== undefined ? { name: params.name } : {}),
      ...(params.match !== undefined ? { match: params.match } : {}),
      title: 'Saved search result'
    }
  }
  if (normalized.trigger.type === 'account-tx') {
    return {
      ...base,
      type: 'account-tx',
      account: params.account,
      opType: params.opTypes[0],
      memo: 'Sample operation'
    }
  }
  if (normalized.trigger.type === 'proposal') {
    return {
      ...base,
      type: 'proposal',
      proposalId: params.proposalId,
      ...(params.status !== undefined ? { status: params.status } : { status: 'active' })
    }
  }
  if (normalized.trigger.type === 'witness') {
    return {
      ...base,
      type: 'witness',
      witness: params.witness,
      ...(params.status !== undefined ? { status: params.status } : { status: 'active' }),
      ...(params.missed !== undefined ? { missed: params.missed } : {})
    }
  }
  return { ...base, type: 'manual', recipeId: normalized.id, message: 'Manual sample' }
}
