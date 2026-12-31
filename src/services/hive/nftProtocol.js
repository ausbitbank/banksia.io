// Decoding helpers for the native Hive NFT protocol (`custom_json` id "NFT").
//
// Everything here is pure and defensive: payloads come from the chain and may
// be malformed, truncated or carry unexpected types. Callers get plain strings
// and arrays only, rendered with text interpolation (never v-html).

export const NFT_CUSTOM_JSON_ID = 'NFT'
export const NFT_TRX_ID_PATTERN = /^[0-9a-fA-F]{40}$/

const MAX_SUMMARY_ITEMS = 4

export function isNftCustomJson (opData) {
  return Boolean(opData && opData.id === NFT_CUSTOM_JSON_ID)
}

export function isValidNftTrxId (trxId) {
  return typeof trxId === 'string' && NFT_TRX_ID_PATTERN.test(trxId)
}

/** Split a protocol symbol (`creator/SYMBOL`) into its parts. */
export function splitNftSymbol (symbol) {
  const text = String(symbol || '').trim()
  const slash = text.indexOf('/')
  if (slash <= 0 || slash === text.length - 1) return { creator: '', symbol: text }
  return { creator: text.slice(0, slash), symbol: text.slice(slash + 1) }
}

function parseJsonField (value) {
  if (value === null || value === undefined) return { ok: true, value: null }
  if (typeof value !== 'string') return { ok: true, value }
  const trimmed = value.trim()
  if (!trimmed) return { ok: true, value: null }
  try {
    return { ok: true, value: JSON.parse(trimmed) }
  } catch {
    return { ok: false, value: null }
  }
}

export function parseNftInstanceData (value) {
  const parsed = parseJsonField(value)
  if (!parsed.ok) return { ok: false, value: String(value), pretty: String(value) }
  if (parsed.value === null || parsed.value === undefined) {
    return { ok: true, value: null, pretty: '' }
  }
  let pretty
  try {
    pretty = JSON.stringify(parsed.value, null, 2)
  } catch {
    pretty = String(value)
  }
  return { ok: true, value: parsed.value, pretty }
}

export function normalizeNftTags (tags) {
  if (!Array.isArray(tags)) return []
  return tags
    .map(tag => String(tag ?? '').trim())
    .filter(Boolean)
}

function normalizeIds (value) {
  if (!Array.isArray(value)) return []
  return value
    .map(id => String(id ?? '').trim())
    .filter(Boolean)
}

/**
 * Normalise one action object from an NFT custom_json payload. Unknown actions
 * keep their name and raw payload so the UI can still show something honest.
 */
export function normalizeNftAction (raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const action = String(raw.action || '').trim()
  if (!action) return null
  const rawSymbol = String(raw.symbol || '').trim()
  const namespace = String(raw.namespace || '').trim()
  const parts = splitNftSymbol(rawSymbol)
  const creator = parts.creator || namespace
  const symbol = parts.symbol || rawSymbol
  const ids = normalizeIds(raw.ids)
  const to = raw.to === null || raw.to === undefined ? '' : String(raw.to).trim()
  const holder = raw.holder === null || raw.holder === undefined ? '' : String(raw.holder).trim()
  return {
    action,
    symbol: rawSymbol,
    creator,
    tokenSymbol: symbol,
    name: raw.name === null || raw.name === undefined ? '' : String(raw.name),
    owner: raw.owner === null || raw.owner === undefined ? '' : String(raw.owner),
    maxCount: raw.max_count ?? raw.maxCount ?? null,
    issuers: normalizeIds(raw.issuers),
    holder,
    to,
    ids,
    tags: normalizeNftTags(raw.tags),
    soulbound: Boolean(raw.soulbound),
    hasData: raw.data !== undefined && raw.data !== null,
    raw
  }
}

/**
 * Decode the `json` field of an NFT custom_json operation. The chain accepts a
 * single object or an array of actions; malformed JSON yields `ok: false`.
 */
export function decodeNftCustomJson (opData) {
  if (!isNftCustomJson(opData)) return { ok: false, error: 'Not an NFT operation', actions: [] }
  const parsed = parseJsonField(opData.json)
  if (!parsed.ok) return { ok: false, error: 'Invalid NFT JSON', actions: [] }
  const list = Array.isArray(parsed.value) ? parsed.value : [parsed.value]
  const actions = list.map(normalizeNftAction).filter(Boolean)
  return { ok: true, error: '', actions }
}

function shortList (values, max = MAX_SUMMARY_ITEMS) {
  if (!values.length) return ''
  const shown = values.slice(0, max).join(', ')
  return values.length > max ? shown + ' +' + (values.length - max) + ' more' : shown
}

/**
 * Human-readable one-line description of an NFT action. Untrusted fields are
 * returned as plain text; callers must interpolate, never inject as HTML.
 */
export function describeNftAction (action) {
  if (!action) return 'NFT action'
  const symbol = action.symbol || [action.creator, action.tokenSymbol].filter(Boolean).join('/') || 'unknown token'
  const ids = action.ids.length
  const idLabel = ids ? ids + ' token' + (ids === 1 ? '' : 's') : ''
  switch (action.action) {
    case 'register':
      return 'registered ' + symbol + (action.name ? ' (' + action.name + ')' : '')
    case 'modify':
      return 'modified ' + symbol
    case 'issue': {
      const recipient = action.to || action.holder
      return 'issued ' + symbol + (recipient ? ' to @' + recipient : '') +
        (action.soulbound ? ' · soulbound' : '')
    }
    case 'soulbind':
      return 'soulbound ' + (idLabel || 'tokens') + ' of ' + symbol
    case 'set_data':
      return 'updated data on ' + (idLabel || 'tokens') + ' of ' + symbol
    case 'update_tags':
      return 'updated tags on ' + (idLabel || 'tokens') + ' of ' + symbol +
        (action.tags.length ? ' · ' + shortList(action.tags) : '')
    case 'transfer': {
      const destination = action.to === 'null' ? 'burn' : 'to @' + (action.to || 'unknown')
      return 'transferred ' + (idLabel || 'tokens') + ' of ' + symbol + ' ' + destination
    }
    default:
      return action.action + ' on ' + symbol
  }
}

/** Safe BigInt decode of a 128-bit tracker instance id. */
export function decodeNftInstanceId (id) {
  const text = String(id ?? '').trim()
  if (!/^\d+$/.test(text)) return null
  try {
    const value = BigInt(text)
    const operationId = value >> 64n
    const typeRaw = Number((value >> 32n) & 0xffffffffn) - 10000000
    const subsequentNo = Number(value & 0xffffffffn)
    const blockNum = Number(operationId >> 32n)
    return {
      blockNum: Number.isSafeInteger(blockNum) && blockNum > 0 ? blockNum : null,
      typeId: Number.isSafeInteger(typeRaw) ? typeRaw : null,
      subsequentNo,
      operationId: operationId.toString()
    }
  } catch {
    return null
  }
}

export function nftTypePath (creator, symbol) {
  return '/nfts/' + encodeURIComponent(creator) + '/' + encodeURIComponent(symbol)
}

export function nftInventoryPath (account) {
  return '/@' + encodeURIComponent(account) + '/nfts'
}
