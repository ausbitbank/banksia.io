// Shared quick filters for post listings.
//
// Browse, account, community and short-form timelines expose the same filter
// menu. Keeping the defaults and the pure predicate here means the dialog and
// the list can never drift apart.

import { postPayoutValue, postUserVoteDirection } from '../post/posts'
import { matchingIgnoredTag } from '../tagFilters'
import { aiDisclosureKind } from '../../utils/aiDisclosure'
import { seenPostKey } from '../localSeen'

export const FEED_FILTER_TOGGLES = [
  'hideVoted',
  'hideReblogs',
  'hidePinned',
  'hideHidden',
  'hideGray',
  'hideSeen',
  'hideRewardsFilter'
]

export const AI_DISCLOSURE_FILTERS = [
  'any',
  'human',
  'ai',
  'hideHuman',
  'hideAi'
]

export function defaultFeedFilters () {
  return {
    hideVoted: false,
    hideReblogs: false,
    hidePinned: false,
    hideHidden: true,
    hideGray: true,
    hideSeen: false,
    hideRewardsFilter: false,
    hideRewardsAbove: 50,
    hideRewardsBelow: 0,
    aiDisclosure: 'any'
  }
}

/** Number of filters that differ from the defaults, plus ignored tags. */
export function activeFeedFilterCount (filter = {}, ignoredTags = []) {
  const defaults = defaultFeedFilters()
  const toggles = FEED_FILTER_TOGGLES
    .filter(key => Boolean(filter[key]) !== Boolean(defaults[key]))
    .length
  const aiDisclosure = filter.aiDisclosure || defaults.aiDisclosure
  return toggles + (aiDisclosure !== defaults.aiDisclosure ? 1 : 0) +
    (Array.isArray(ignoredTags) ? ignoredTags.length : 0)
}

/**
 * Apply the dialog filters to a loaded page.
 *
 * `viewer` enables the "hide voted" rule (it needs a logged-in account).
 * Ignored tags are matched through the shared tag helper, so category, reply
 * target and metadata tags all count. `seenKeys` is the local seen-post set;
 * it only hides rows when the `hideSeen` filter is on.
 */
export function applyFeedFilters (posts, { filter = {}, viewer = '', ignoredTags = [], seenKeys = null } = {}) {
  let list = Array.isArray(posts) ? posts : []

  if (Array.isArray(ignoredTags) && ignoredTags.length) {
    list = list.filter(post => !matchingIgnoredTag(post, ignoredTags))
  }

  if (filter.hideSeen && seenKeys) {
    const seen = seenKeys instanceof Set ? seenKeys : new Set(Array.isArray(seenKeys) ? seenKeys : [])
    if (seen.size) {
      list = list.filter(post => {
        const key = seenPostKey(post)
        return !key || !seen.has(key)
      })
    }
  }

  const aiDisclosure = filter.aiDisclosure || 'any'
  if (aiDisclosure !== 'any') {
    list = list.filter(post => {
      const kind = aiDisclosureKind(post)
      if (aiDisclosure === 'human') return kind === 'human'
      if (aiDisclosure === 'ai') return kind === 'ai'
      if (aiDisclosure === 'hideHuman') return kind !== 'human'
      if (aiDisclosure === 'hideAi') return kind !== 'ai'
      return true
    })
  }

  if (filter.hideVoted && viewer) {
    list = list.filter(post => postUserVoteDirection(post, viewer) === null)
  }
  if (filter.hideReblogs) {
    list = list.filter(post => !(post.reblogged_by && post.reblogged_by.length))
  }
  if (filter.hidePinned) {
    list = list.filter(post => !(post.stats && post.stats.is_pinned))
  }
  if (filter.hideHidden) {
    list = list.filter(post => !(post.stats && (post.stats.hidden || post.stats.hide)))
  }
  if (filter.hideGray) {
    list = list.filter(post => !(post.stats && post.stats.gray))
  }
  if (filter.hideRewardsFilter) {
    const min = Number(filter.hideRewardsBelow)
    const max = Number(filter.hideRewardsAbove)
    if (Number.isFinite(min) && min > 0) {
      list = list.filter(post => postPayoutValue(post) >= min)
    }
    if (Number.isFinite(max) && max > 0) {
      list = list.filter(post => postPayoutValue(post) <= max)
    }
  }

  return list
}
