// Structured presentation helpers for tracker instance data.
//
// The protocol stores arbitrary app-defined JSON, so this stays best-effort:
// common fields (name, type, rarity, stats, individual rarities and simple
// traits) become labelled display data while the raw JSON remains available.
// Nothing here claims values that the stored data does not contain.

import { parseNftInstanceData } from './nftProtocol'
import { isNftImageKey } from './nftMedia'

const MAX_STATS = 8
const MAX_TRAITS = 12
const MAX_TEXT_LENGTH = 160

const NAME_KEYS = new Set(['name', 'title', 'displayname'])
const RESERVED_KEYS = new Set([
  ...NAME_KEYS,
  'iid',
  'type',
  'category',
  'rarity',
  'stats',
  'individualrarities',
  'attributes',
  'traits'
])

const COLOR_TONES = new Map([
  ['red', 'red'],
  ['crimson', 'red'],
  ['orange', 'red'],
  ['fire', 'red'],
  ['blue', 'blue'],
  ['water', 'blue'],
  ['ice', 'blue'],
  ['cyan', 'blue'],
  ['green', 'green'],
  ['grass', 'green'],
  ['nature', 'green'],
  ['earth', 'green'],
  ['yellow', 'yellow'],
  ['gold', 'yellow'],
  ['electric', 'yellow'],
  ['lightning', 'yellow'],
  ['light', 'yellow'],
  ['purple', 'purple'],
  ['violet', 'purple'],
  ['dark', 'purple'],
  ['shadow', 'purple'],
  ['void', 'purple']
])

function normalizeKey (key) {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '')
}

function textField (value) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function humanizeKey (key) {
  return String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, char => char.toUpperCase())
}

function formatNumber (value) {
  if (!Number.isFinite(value)) return ''
  return Number.isInteger(value) ? value.toLocaleString('en-US') : String(value)
}

function displayValue (value) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') return formatNumber(value)
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return ''
    return trimmed.length > MAX_TEXT_LENGTH
      ? trimmed.slice(0, MAX_TEXT_LENGTH - 1) + '…'
      : trimmed
  }
  return ''
}

/** Map a rarity label to a visual tone class suffix, or '' if unknown. */
export function rarityTone (value) {
  const normalized = normalizeKey(value)
  if (!normalized) return ''
  if (normalized.includes('mythic')) return 'mythic'
  if (normalized.includes('legend')) return 'legendary'
  if (normalized.includes('epic')) return 'epic'
  if (normalized.includes('uncommon')) return 'uncommon'
  if (normalized.includes('rare')) return 'rare'
  if (normalized.includes('common')) return 'common'
  return ''
}

function traitTone (key, value) {
  const normalizedKey = normalizeKey(key)
  if (!normalizedKey.includes('color') && !normalizedKey.includes('element')) return ''
  return COLOR_TONES.get(normalizeKey(value)) || ''
}

function parseDataObject (instance) {
  const parsed = parseNftInstanceData(instance?.data)
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
    return {}
  }
  return parsed.value
}

function extractStats (data) {
  const stats = data.stats
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return []
  const rawRarities = data.individualRarities
  const rarityByKey = new Map()
  if (rawRarities && typeof rawRarities === 'object' && !Array.isArray(rawRarities)) {
    for (const [key, value] of Object.entries(rawRarities)) {
      const text = textField(value)
      if (text) rarityByKey.set(normalizeKey(key), text)
    }
  }
  const entries = Object.entries(stats)
    .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
    .slice(0, MAX_STATS)
  const max = Math.max(0, ...entries.map(([, value]) => value))
  return entries.map(([key, value]) => {
    const rarity = rarityByKey.get(normalizeKey(key)) || ''
    const percent = max > 0
      ? Math.max(value > 0 ? 2 : 0, Math.min(100, Math.round((value / max) * 100)))
      : 0
    return {
      key: normalizeKey(key) || key,
      label: humanizeKey(key),
      value,
      display: formatNumber(value),
      rarity,
      rarityTone: rarityTone(rarity),
      percent
    }
  })
}

function extractAttributeList (data) {
  const list = Array.isArray(data.attributes)
    ? data.attributes
    : (data.attributes && typeof data.attributes === 'object' && !Array.isArray(data.attributes)
        ? Object.entries(data.attributes).map(([key, value]) => ({ trait_type: key, value }))
        : [])
  const out = []
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const label = textField(item.trait_type ?? item.traitType ?? item.name ?? item.key)
    const value = displayValue(item.value ?? item.val)
    if (!label || !value) continue
    out.push({
      key: 'attribute-' + (normalizeKey(label) || String(out.length)),
      label: humanizeKey(label),
      value,
      tone: traitTone(label, value)
    })
  }
  return out
}

/**
 * Extract display-ready attributes from one tracker instance.
 *
 * Returns `{ name, serial, type, rarity, rarityTone, stats, traits, hasAttributes }`.
 * Stats rows include a percentage relative to the instance's own largest stat
 * (useful for comparison bars, not a claim about protocol-wide stat ranges).
 */
export function extractNftAttributes (instance) {
  const data = parseDataObject(instance)
  const name = textField(data.name) || textField(data.title) || textField(data.displayName) ||
    textField(data.display_name) || textField(instance?.name) || textField(instance?.title)
  const serial = textField(data.iid ?? data.issueId ?? data.issue_id)
  const type = textField(data.type) || textField(data.category)
  const rarity = textField(data.rarity)
  const stats = extractStats(data)
  const statKeys = new Set(stats.map(stat => stat.key))
  const traits = []
  const seenTraitKeys = new Set()

  function pushTrait (trait) {
    if (!trait || traits.length >= MAX_TRAITS) return
    if (!trait.label || !trait.value) return
    if (seenTraitKeys.has(trait.key)) return
    seenTraitKeys.add(trait.key)
    traits.push(trait)
  }

  for (const [key, value] of Object.entries(data)) {
    const normalized = normalizeKey(key)
    if (RESERVED_KEYS.has(normalized)) continue
    if (isNftImageKey(key)) continue
    if (value && typeof value === 'object') continue
    const text = displayValue(value)
    if (!text) continue
    pushTrait({
      key: normalized || key,
      label: humanizeKey(key),
      value: text,
      tone: traitTone(key, value)
    })
  }

  for (const trait of extractAttributeList(data)) pushTrait(trait)

  const rawRarities = data.individualRarities
  if (rawRarities && typeof rawRarities === 'object' && !Array.isArray(rawRarities)) {
    for (const [key, value] of Object.entries(rawRarities)) {
      const normalized = normalizeKey(key)
      if (!normalized || statKeys.has(normalized)) continue
      const text = textField(value)
      if (!text) continue
      pushTrait({
        key: 'rarity-' + normalized,
        label: humanizeKey(key) + ' rarity',
        value: text,
        tone: ''
      })
    }
  }

  return {
    name,
    serial,
    type,
    rarity,
    rarityTone: rarityTone(rarity),
    stats,
    traits,
    hasAttributes: Boolean(stats.length || traits.length || type || rarity)
  }
}

/**
 * Count types and rarities among a loaded page of instances. These are
 * snapshots of loaded rows, never claimed collection totals.
 */
export function summarizeNftAttributes (instances) {
  const typeCounts = new Map()
  const rarityCounts = new Map()
  let total = 0
  for (const instance of Array.isArray(instances) ? instances : []) {
    total += 1
    const attributes = extractNftAttributes(instance)
    if (attributes.type) {
      const key = normalizeKey(attributes.type)
      if (key) typeCounts.set(attributes.type, (typeCounts.get(attributes.type) || 0) + 1)
    }
    if (attributes.rarity) {
      const key = normalizeKey(attributes.rarity)
      if (key) rarityCounts.set(attributes.rarity, (rarityCounts.get(attributes.rarity) || 0) + 1)
    }
  }
  const sortCounts = map => [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label))
    .slice(0, 8)
  return {
    total,
    types: sortCounts(typeCounts),
    rarities: sortCounts(rarityCounts).map(row => ({ ...row, tone: rarityTone(row.label) }))
  }
}
