// Best-effort artwork resolution for indexed Hive NFT instances.
//
// Instance data is app-defined JSON (often stored as a JSON string), so most
// collections carry no picture at all. Look for common image URL fields first,
// then fall back to public artwork for known collections whose data only
// stores a name (Holozing's ZING items). Only https URLs are returned so every
// image is usable under the production `img-src ... https:` CSP.

import { parseNftInstanceData, splitNftSymbol } from './nftProtocol'

export const HOLOZING_ART_BASE = 'https://holozing.com/haf-art/'

const HOLOZING_ZING = { creator: 'zingtoken', symbol: 'ZING' }

// Item name (lower-case) -> asset slug. Mirrors the artwork mapping used by
// Holozing's own HAFNFT explorer at holozing.com/HAFNFT, which serves these
// files from /haf-art/*.webp. ZING instance data only contains the name.
const HOLOZING_ART_SLUGS = new Map([
  ['infurno', 'infurno'],
  ['wrackoo', 'wrackoo'],
  ['walle', 'walle'],
  ['zappit', 'zappit'],
  ['chirple', 'chirple'],
  ['healer food', 'food'],
  ['creature food', 'creature-food'],
  ['drinking water', 'bottle'],
  ['mana potion', 'bluish-potion'],
  ['mana elixir', 'greenish-potion'],
  ['gold', 'card-gold'],
  ['diamond', 'card-diamond'],
  ['yellow', 'card-epic-yellow'],
  ['blue', 'card-epic-blue'],
  ['green', 'card-epic-green'],
  ['red', 'card-epic-orange'],
  ['capture ammo', 'ammo-holo'],
  ['capture device', 'gun-holo'],
  ['startergloves', 'forest-gloves-epic'],
  ['backpack', 'forest-holo'],
  ['bicycle', 'bicycle'],
  ['hoverboard', 'forest-hoverboard-epic']
])

// Ordered by preference: a top-level `image` beats a nested `icon`.
const IMAGE_KEYS = [
  'image', 'imageurl', 'imageuri', 'imagesrc', 'imagepath',
  'primaryimage', 'primaryimageurl', 'displayimage', 'displayimageurl',
  'picture', 'pictureurl', 'photo', 'photourl',
  'thumbnail', 'thumbnailurl', 'thumb', 'thumburl',
  'cover', 'coverurl', 'coverimage', 'coverimageurl',
  'artwork', 'artworkurl', 'art', 'arturl',
  'img', 'imgurl', 'imgsrc',
  'media', 'mediaurl',
  'icon', 'iconurl', 'avatar', 'avatarurl', 'logo', 'logourl'
]
const IMAGE_KEY_RANK = new Map(IMAGE_KEYS.map((key, index) => [key, index]))
const IMAGE_OBJECT_KEYS = [
  'url', 'uri', 'src', 'href',
  'image', 'image_url', 'imageUrl',
  'thumbnail', 'thumbnail_url', 'thumbnailUrl',
  'high', 'large', 'original'
]

const MAX_IMAGE_URL_LENGTH = 2048
const MAX_SCAN_DEPTH = 3
const MAX_SCAN_NODES = 200

function normalizeKey (key) {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** True when a top-level data key is an image field, not a trait. */
export function isNftImageKey (key) {
  return IMAGE_KEY_RANK.has(normalizeKey(key))
}

function hasControlCharacters (value) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

function textField (value) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

/** Normalise a candidate image reference to an https URL, or return ''. */
export function normalizeNftImageUrl (value) {
  if (typeof value !== 'string') return ''
  const raw = value.trim()
  if (!raw || raw.length > MAX_IMAGE_URL_LENGTH) return ''
  if (hasControlCharacters(raw)) return ''

  let candidate = raw
  if (candidate.startsWith('//')) candidate = 'https:' + candidate
  if (/^ipfs:\/\//i.test(candidate)) {
    const rest = candidate.replace(/^ipfs:\/\/(?:ipfs\/)?/i, '')
    if (!rest || rest.startsWith('/')) return ''
    candidate = 'https://ipfs.io/ipfs/' + rest
  }

  let url
  try {
    url = new URL(candidate)
  } catch {
    return ''
  }
  if (url.protocol !== 'https:') return ''
  if (!url.hostname) return ''
  if (url.username || url.password) return ''
  return url.href
}

function scanForImage (node, depth, seen, budget) {
  if (!node || typeof node !== 'object') return ''
  if (depth > MAX_SCAN_DEPTH || seen.has(node) || budget.count >= MAX_SCAN_NODES) return ''
  seen.add(node)
  budget.count += 1

  if (Array.isArray(node)) {
    for (const item of node) {
      const url = scanForImage(item, depth + 1, seen, budget)
      if (url) return url
    }
    return ''
  }

  const imageEntries = []
  for (const [key, value] of Object.entries(node)) {
    const rank = IMAGE_KEY_RANK.get(normalizeKey(key))
    if (rank !== undefined) imageEntries.push([rank, value])
  }
  imageEntries.sort((left, right) => left[0] - right[0])
  for (const [, value] of imageEntries) {
    const url = imageValueUrl(value, depth, seen, budget)
    if (url) return url
  }

  for (const [key, value] of Object.entries(node)) {
    if (IMAGE_KEY_RANK.has(normalizeKey(key))) continue
    if (!value || typeof value !== 'object') continue
    const url = scanForImage(value, depth + 1, seen, budget)
    if (url) return url
  }
  return ''
}

function imageValueUrl (value, depth, seen, budget) {
  if (typeof value === 'string') return normalizeNftImageUrl(value)
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = imageValueUrl(item, depth, seen, budget)
      if (url) return url
    }
    return ''
  }
  if (!value || typeof value !== 'object') return ''

  for (const key of IMAGE_OBJECT_KEYS) {
    if (!Object.hasOwn(value, key)) continue
    const url = imageValueUrl(value[key], depth, seen, budget)
    if (url) return url
  }
  return scanForImage(value, depth, seen, budget)
}

function itemNameFrom (data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ''
  return textField(data.name) || textField(data.title) || textField(data.displayName) || textField(data.display_name)
}

function collectionIdentity (collection) {
  if (typeof collection === 'string') {
    const parts = splitNftSymbol(collection)
    return { creator: textField(parts.creator), symbol: textField(parts.symbol) }
  }
  if (!collection || typeof collection !== 'object') return { creator: '', symbol: '' }
  let creator = textField(collection.creator)
  let symbol = textField(collection.symbol)
  if ((!creator || !symbol) && symbol.includes('/')) {
    const parts = splitNftSymbol(symbol)
    creator = creator || parts.creator
    symbol = parts.symbol || symbol
  }
  return { creator, symbol }
}

function collectionLabelFrom (collection) {
  if (typeof collection === 'string') return collection.trim()
  if (!collection || typeof collection !== 'object') return ''
  const name = textField(collection.name)
  if (name) return name
  const { creator, symbol } = collectionIdentity(collection)
  return creator && symbol ? creator + '/' + symbol : ''
}

function holozingArtUrl (collection, data, itemName) {
  const { creator, symbol } = collectionIdentity(collection)
  if (creator.toLowerCase() !== HOLOZING_ZING.creator || symbol.toUpperCase() !== HOLOZING_ZING.symbol) {
    return ''
  }
  const name = textField(data?.name) || textField(data?.title) || itemName
  if (!name) return ''
  const slug = HOLOZING_ART_SLUGS.get(name.toLowerCase())
  return slug ? HOLOZING_ART_BASE + slug + '.webp' : ''
}

/**
 * Resolve artwork for a whole collection card. Only collections with known
 * public artwork (Holozing ZING) return a URL; others use a monogram glyph.
 */
export function resolveNftCollectionMedia (collection) {
  const { creator, symbol } = collectionIdentity(collection)
  if (creator.toLowerCase() !== HOLOZING_ZING.creator || symbol.toUpperCase() !== HOLOZING_ZING.symbol) {
    return { url: '', alt: '' }
  }
  const label = collectionLabelFrom(collection) || creator + '/' + symbol
  const heroSlug = HOLOZING_ART_SLUGS.get('infurno')
  return {
    url: HOLOZING_ART_BASE + heroSlug + '.webp',
    alt: label + ' collection artwork'
  }
}

/** Two-character fallback monogram for collections without confirmed art. */
export function nftCollectionMonogram (collection) {
  const name = typeof collection === 'string' ? '' : textField(collection?.name)
  const symbol = typeof collection === 'string' ? '' : textField(collection?.symbol)
  const source = name || symbol || collectionLabelFrom(collection)
  const words = source.split(/\s+/).filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  const compact = source.replace(/[^a-zA-Z0-9]/g, '')
  return (compact.slice(0, 2) || '?').toUpperCase()
}

/** Deterministic theme tone bucket (0-5) for a collection glyph. */
export function nftCollectionTone (collection) {
  const { creator, symbol } = collectionIdentity(collection)
  const seed = (creator + '/' + symbol + '/' + collectionLabelFrom(collection)).toLowerCase()
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) {
    hash = ((hash * 31) + seed.charCodeAt(index)) >>> 0
  }
  return hash % 6
}

/**
 * Resolve the display picture for one tracker instance.
 *
 * Returns `{ url, alt, name }`: `url` is an https image URL or '' when the
 * instance has no usable picture, `name` is the instance's own title when its
 * data carries one, and `alt` is always meaningful for an <img>.
 */
export function resolveNftMedia (instance, collection = null) {
  const parsed = parseNftInstanceData(instance?.data)
  const data = parsed.ok ? parsed.value : null
  const itemName = itemNameFrom(data) || itemNameFrom(instance)
  const label = collectionLabelFrom(collection)
  const explicitUrl = scanForImage(data, 0, new WeakSet(), { count: 0 })
  const url = explicitUrl || holozingArtUrl(collection, data, itemName)
  return {
    url,
    name: itemName,
    alt: itemName || (label ? label + ' NFT' : 'NFT instance')
  }
}
