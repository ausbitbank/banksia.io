// Reading Hive post metadata consistently.
//
// Posts arrive as objects, strings and `post` wrappers depending on the caller
// (Hive RPC, cache, HOM product). These helpers normalise that without throwing
// on malformed JSON; callers treat null/{} as "no metadata".

import { isPlainObject } from './primitives'

/** The JSON metadata object of a post, or null when absent/malformed. */
export function metadataOf (value) {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return isPlainObject(parsed) ? parsed : null
    } catch {
      return null
    }
  }
  if (!isPlainObject(value)) return null
  if (isPlainObject(value.post) && value.post.json_metadata !== undefined) return metadataOf(value.post)
  if (value.json_metadata !== undefined) {
    const meta = value.json_metadata
    if (typeof meta === 'string') {
      try {
        const parsed = JSON.parse(meta)
        return isPlainObject(parsed) ? parsed : null
      } catch {
        return null
      }
    }
    return isPlainObject(meta) ? meta : null
  }
  return value
}

/** The inner post object of a `{ post }` wrapper, or the value when already a post. */
export function postOf (value) {
  if (isPlainObject(value) && isPlainObject(value.post)) return value.post
  return isPlainObject(value) ? value : {}
}

/** Post JSON metadata as an object; malformed/absent values become {} for rendering. */
export function postMetadata (post) {
  const metadata = post && post.json_metadata
  if (!metadata) return {}
  if (typeof metadata === 'object') return metadata
  try {
    const parsed = JSON.parse(metadata)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Clean, de-duplicated tags from post metadata.
 *
 * @param {unknown} value raw metadata tags
 * @param {{ limit?: number, dropHiveTags?: boolean }} [options]
 */
export function tagList (value, { limit = 6, dropHiveTags = false } = {}) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const tags = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const tag = item.trim()
    if (!tag || (dropHiveTags && tag.startsWith('hive-')) || seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
    if (tags.length >= limit) break
  }
  return tags
}
