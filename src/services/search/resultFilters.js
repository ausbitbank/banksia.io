// Reader-aware filtering for search result lists.
//
// Search returns ordinary post objects, so the same feed filters (ignored
// tags, crop rules, voted/reblog/reward filters) apply. Splitting the list
// keeps hidden results countable so the page can show “N hidden by your
// filters” instead of silently dropping them.

import { applyFeedFilters, defaultFeedFilters } from '../feed/feedFilters'

export function searchFilterOptions ({ filter, viewer = '', ignoredTags = [] } = {}) {
  const source = filter && typeof filter === 'object' ? filter : {}
  return {
    filter: { ...defaultFeedFilters(), ...source },
    viewer: String(viewer || '').trim(),
    ignoredTags: Array.isArray(ignoredTags) ? ignoredTags : []
  }
}

export function splitSearchPosts (posts, options = {}) {
  const all = Array.isArray(posts) ? posts : []
  const visible = applyFeedFilters(all, searchFilterOptions(options))
  const visibleSet = new Set(visible)
  const hidden = all.filter(post => !visibleSet.has(post))
  return { all, visible, hidden, hiddenCount: hidden.length }
}

export function selectSearchPosts (split, reveal = false) {
  if (!split) return []
  return reveal ? split.all : split.visible
}
