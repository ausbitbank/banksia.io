// Short-form search: local matching over the existing per-format page readers.
//
// There is no backend short-form index, so the shorts search mode walks the
// existing format feeds lazily (only when the Shorts tab is used) and matches
// the query and filters client-side. Each format keeps its own opaque cursor so
// “Load more” continues exactly where the previous page stopped.

import {
  SHORT_FORM_FORMATS,
  SHORT_FORMATS,
  fetchShortFormPage,
  shortFormUrl
} from '../shortForm/shortForm'
import {
  filterByDateRange,
  filterByFacets,
  normalizeSearchState,
  postMatchesQuery
} from '../unifiedSearch'

export const SHORT_FORM_SEARCH_FORMATS = ['all', ...SHORT_FORM_FORMATS]
const MAX_PAGES_PER_CALL = 2

export function normalizeShortFormat (value) {
  const id = String(value || '').trim().toLowerCase()
  return SHORT_FORM_FORMATS.includes(id) ? id : 'all'
}

function enrich (post, formatId) {
  const profile = SHORT_FORMATS[formatId]
  return {
    ...post,
    shortFormat: formatId,
    shortFormatLabel: profile?.label || formatId,
    shortUrl: shortFormUrl(post, formatId)
  }
}

function postTime (post) {
  const ms = Date.parse(post && (post.created || post.updated) || '')
  return Number.isFinite(ms) ? ms : 0
}

function matchesQuery (post, query) {
  if (!post || !post.author || !post.permlink) return false
  return postMatchesQuery(post, query)
}

/**
 * Search short-form posts across one format or all formats.
 *
 * Returns `{ query, format, formats, items, cursors, done, errors }`. A single
 * failed format does not discard the others; callers can surface a partial
 * warning or an error when every requested format failed.
 */
export async function searchShortFormPosts (query, {
  format = 'all',
  sort = 'new',
  limit = 20,
  observer = '',
  cursors = {},
  filters = {},
  request = null
} = {}) {
  const text = String(query || '').trim()
  const resolvedFormat = normalizeShortFormat(format)
  const formats = resolvedFormat === 'all' ? [...SHORT_FORM_FORMATS] : [resolvedFormat]
  const wanted = Math.max(1, Math.min(50, Number(limit) || 20))
  const targetPerFormat = resolvedFormat === 'all'
    ? Math.max(3, Math.ceil(wanted / formats.length))
    : wanted
  const normalizedFilters = normalizeSearchState(filters)
  const pageSort = sort === 'top' ? 'top' : 'new'
  const nextCursors = { ...(cursors && typeof cursors === 'object' ? cursors : {}) }
  const errors = []

  const settled = await Promise.allSettled(formats.map(async formatId => {
    let cursor = nextCursors[formatId] || null
    let done = false
    const collected = []
    for (let pageIndex = 0; pageIndex < MAX_PAGES_PER_CALL && collected.length < targetPerFormat && !done; pageIndex++) {
      const options = {
        sort: pageSort,
        limit: wanted,
        observer: String(observer || ''),
        cursor
      }
      if (request) options.request = request
      const page = await fetchShortFormPage(formatId, options)
      const items = Array.isArray(page?.items) ? page.items : []
      const candidates = filterByDateRange(
        filterByFacets(items, normalizedFilters),
        { after: normalizedFilters.after, before: normalizedFilters.before }
      )
      for (const post of candidates) {
        if (!matchesQuery(post, text)) continue
        collected.push(enrich(post, formatId))
      }
      cursor = page?.cursor || null
      done = Boolean(page?.done) || !cursor || items.length === 0
    }
    nextCursors[formatId] = cursor
    return { formatId, items: collected, done }
  }))

  const items = []
  const seen = new Set()
  const doneByFormat = {}
  let done = true
  settled.forEach((result, index) => {
    const formatId = formats[index]
    if (result.status === 'rejected') {
      errors.push({
        format: formatId,
        message: result.reason?.message || String(result.reason || 'Could not load short posts.')
      })
      doneByFormat[formatId] = false
      done = false
      return
    }
    const value = result.value
    doneByFormat[formatId] = value.done
    if (!value.done) done = false
    for (const post of value.items) {
      const key = String(post.author).toLowerCase() + '/' + String(post.permlink).toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      items.push(post)
    }
  })

  items.sort((a, b) => {
    const diff = postTime(b) - postTime(a)
    if (diff !== 0) return diff
    return (a.author + '/' + a.permlink).localeCompare(b.author + '/' + b.permlink)
  })

  return {
    query: text,
    format: resolvedFormat,
    formats,
    items,
    cursors: nextCursors,
    done,
    doneByFormat,
    errors
  }
}
