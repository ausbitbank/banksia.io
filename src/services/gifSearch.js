// GIPHY search for the composer and comments.
//
// GIPHY requires the request to come from the client, not a server. The key is
// therefore a build-time public value (VITE_GIPHY_API_KEY). A beta key allows
// 100 calls per hour, so results are cached and typing is debounced by the
// picker. Set VITE_GIPHY_RATING to g, pg, pg-13 or r (default pg-13).

const API_BASE = 'https://api.giphy.com/v1/gifs'
const DEFAULT_LIMIT = 24
const MAX_LIMIT = 50
const CACHE_TTL_MS = 5 * 60 * 1000

// Vite statically replaces import.meta.env.VITE_* at build time. Dynamic
// access such as import.meta.env[name] is not replaced, so it would be
// undefined in the production bundle and the GIF button would stay hidden.
export function giphyApiKey () {
  return String(import.meta.env.VITE_GIPHY_API_KEY ?? '').trim()
}

export function gifSearchEnabled () {
  return Boolean(giphyApiKey())
}

export function gifRating () {
  const rating = String(import.meta.env.VITE_GIPHY_RATING ?? '').toLowerCase()
  return ['g', 'pg', 'pg-13', 'r'].includes(rating) ? rating : 'pg-13'
}

/**
 * The GIPHY request URL for a search (or trending when the query is empty).
 * Returns null when no API key is configured, so callers can hide the UI.
 */
export function gifSearchUrl ({ query = '', offset = 0, limit = DEFAULT_LIMIT } = {}) {
  const key = giphyApiKey()
  if (!key) return null
  const params = new URLSearchParams({
    api_key: key,
    limit: String(Math.min(MAX_LIMIT, Math.max(1, Number(limit) || DEFAULT_LIMIT))),
    offset: String(Math.max(0, Number(offset) || 0)),
    rating: gifRating(),
    lang: 'en'
  })
  const term = String(query || '').trim().slice(0, 50)
  const endpoint = term ? 'search' : 'trending'
  if (term) params.set('q', term)
  return `${API_BASE}/${endpoint}?${params.toString()}`
}

/** Map a GIPHY GIF object to the small shape the picker needs. */
export function mapGifResult (item) {
  if (!item || typeof item !== 'object') return null
  const images = item.images || {}
  const preview = images.fixed_width || images.downsized || images.original
  const full = images.downsized_medium || images.original || preview
  const previewUrl = String(preview?.url || '').trim()
  const url = String(full?.url || previewUrl).trim()
  if (!previewUrl || !url) return null
  return {
    id: String(item.id || ''),
    alt: String(item.title || 'GIF').trim() || 'GIF',
    url,
    preview: previewUrl,
    width: Number(preview?.width) || Number(full?.width) || 0,
    height: Number(preview?.height) || Number(full?.height) || 0
  }
}

const cache = new Map()

function cacheKey (query, offset, limit) {
  return JSON.stringify({ query: String(query || '').trim(), offset, limit, rating: gifRating() })
}

/**
 * Search GIPHY. Returns `{ gifs, totalCount, hasMore, error }`; `error` is a
 * stable code (`missing-key`, `rate-limited`, `request-failed`) the picker can
 * turn into a sentence.
 */
export async function searchGifs ({ query = '', offset = 0, limit = DEFAULT_LIMIT, signal } = {}) {
  const safeOffset = Math.max(0, Number(offset) || 0)
  const safeLimit = Math.min(MAX_LIMIT, Math.max(1, Number(limit) || DEFAULT_LIMIT))
  const url = gifSearchUrl({ query, offset: safeOffset, limit: safeLimit })
  if (!url) return { gifs: [], totalCount: 0, hasMore: false, error: 'missing-key' }

  const key = cacheKey(query, safeOffset, safeLimit)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value

  let response
  try {
    response = await fetch(url, { signal })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    return { gifs: [], totalCount: 0, hasMore: false, error: 'request-failed' }
  }
  if (response.status === 429) return { gifs: [], totalCount: 0, hasMore: false, error: 'rate-limited' }
  if (!response.ok) return { gifs: [], totalCount: 0, hasMore: false, error: 'request-failed' }

  const payload = await response.json().catch(() => null)
  const gifs = Array.isArray(payload?.data) ? payload.data.map(mapGifResult).filter(Boolean) : []
  const totalCount = Number(payload?.pagination?.total_count) || 0
  const value = {
    gifs,
    totalCount,
    hasMore: gifs.length > 0 && safeOffset + gifs.length < Math.min(totalCount || Infinity, 4999)
  }

  if (cache.size >= 40) cache.delete(cache.keys().next().value)
  cache.set(key, { at: Date.now(), value })
  return value
}
