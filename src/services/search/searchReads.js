// Search orchestration: turn a query into grouped results using cached reads.
//
// The pure parsing/ranking lives in `unifiedSearch.js`; this module decides
// which reads to make, tolerates individual failures and returns a shape the
// page renders directly.

import {
  BLOCK_NUMBER_RE,
  POSTS_PAGE_SIZE,
  RESULT_LIMITS,
  TX_ID_RE,
  buildSearchPlan,
  exploreFacets,
  filterByDateRange,
  filterByFacets,
  mergeSemanticPosts,
  normalizeSearchState,
  periodStartTimestamp,
  rankAccounts,
  rankCommunities,
  rankPosts,
  rankProposals,
  rankWitnesses,
  tagAnalytics,
  tagFacets
} from '../unifiedSearch'
import { dateBoundToTimestamp } from './searchOperators'
import { searchShortFormPosts } from './shortFormSearch'
import {
  fetchAccountNameSearch,
  fetchAccountPosts,
  fetchAccounts,
  fetchBlockHeader,
  fetchCommunitySearch,
  fetchPostSearch,
  fetchWitnessesByVote
} from '../chain/chainData'
import { fetchHiveSenseAuthors, fetchHiveSenseSearch } from '../hive/hiveSenseSearch'
import { listProposals } from '../proposals'
import { t } from '../../i18n'

export { hasActiveFilters } from '../unifiedSearch'

function emptyGroup (label, items = []) {
  return { label, items, error: '' }
}

function cleanAccount (value) {
  return String(value || '').trim().toLowerCase().replace(/^@/, '')
}

/** Posts a specific account published, used for the author facet and analytics. */
export async function fetchAuthorContext (author, { force = false } = {}) {
  const name = cleanAccount(author)
  if (!name) return []
  try {
    const posts = await fetchAccountPosts({ account: name, sort: 'posts', limit: 20 }, { force })
    return Array.isArray(posts) ? posts : []
  } catch {
    return []
  }
}

function searchableQuery (plan) {
  if (plan.kind === 'keyword') return plan.query
  return plan.posts || plan.tags || plan.accounts || ''
}

async function buildAnalyticsFor (label, filters, { force = false } = {}) {
  try {
    const posts = await fetchPostSearch({ tags: label, communities: label }, { force })
    const normalized = normalizeSearchState(filters)
    const filtered = filterByDateRange(
      filterByFacets(posts, {
        ...normalized,
        tags: normalized.tags.length ? normalized.tags : [label],
        communities: normalized.communities.filter(community => community !== label)
      }),
      { after: normalized.after, before: normalized.before }
    )
    return tagAnalytics(filtered, { label: '#' + label })
  } catch {
    return null
  }
}

/**
 * Run a unified search. Every group is optional; a failing group reports its
 * error without failing the whole result set.
 */
export async function runUnifiedSearch (query, state = {}, { force = false, shortFormat = 'all', observer = '' } = {}) {
  const text = String(query || '').trim()
  const filters = normalizeSearchState(state)
  const hasConstraint = Boolean(
    filters.tags.length ||
    filters.communities.length ||
    filters.authors.length ||
    filters.after ||
    filters.before
  )
  const plan = buildSearchPlan(text)
  if (!text && hasConstraint) {
    if (filters.authors.length) {
      plan.kind = 'account'
      plan.accounts = filters.authors[0]
    } else if (filters.tags.length || filters.communities.length) {
      const tag = filters.tags[0] || ''
      const community = filters.communities[0] || ''
      plan.kind = 'tag'
      plan.tags = tag || null
      plan.communities = community || null
      plan.posts = community || tag
    }
  }
  const include = type => filters.type === 'all' || filters.type === type
  const author = filters.type === 'shorts'
    ? ''
    : (filters.authors[0] || (plan.kind === 'account' && !filters.tags.length ? cleanAccount(plan.accounts) : ''))
  const authorContextPromise = author ? fetchAuthorContext(author, { force }) : null

  const result = {
    query: text,
    plan,
    state: filters,
    accounts: emptyGroup('Accounts'),
    posts: emptyGroup('Posts'),
    shorts: {
      ...emptyGroup('Short posts'),
      cursors: {},
      done: true,
      format: 'all',
      warning: ''
    },
    tags: emptyGroup('Tags'),
    communities: emptyGroup('Communities'),
    blocks: emptyGroup('Blocks'),
    transactions: emptyGroup('Transactions'),
    proposals: emptyGroup('Proposals'),
    witnesses: emptyGroup('Witnesses'),
    authorContext: author ? { author, facets: null } : null,
    facets: null,
    analytics: null,
    semantic: { attempted: false, ok: false, count: 0 },
    recommendedAuthors: []
  }

  if (!text && !hasConstraint && filters.type !== 'shorts') return result

  const tasks = []

  if (include('accounts') && (plan.accounts || plan.query) && plan.kind !== 'post' && plan.kind !== 'block' && plan.kind !== 'transaction') {
    // Name-prefix results and the exact-account read run in parallel. They share
    // one merge point: two independent writers to `result.accounts.items` made
    // the exact account appear or vanish depending on which RPC settled first.
    let byName = Promise.resolve([])
    if (plan.accounts) {
      byName = fetchAccountNameSearch(plan.accounts.slice(0, 12), RESULT_LIMITS.accounts, { force })
        .then(accounts => rankAccounts(accounts, plan.accounts).slice(0, RESULT_LIMITS.accounts))
        .catch(() => {
          result.accounts.error = t('searchReads.error.accounts')
          return []
        })
      if (plan.kind !== 'keyword') {
        tasks.push(byName.then(accounts => { result.accounts.items = accounts }))
      }
    }
    if (plan.kind === 'keyword') {
      const exact = fetchAccounts([plan.query.toLowerCase()], { force })
        .then(accounts => (Array.isArray(accounts) ? accounts : []))
        .catch(() => [])
      tasks.push(
        Promise.all([byName, exact]).then(([named, exactAccounts]) => {
          result.accounts.items = rankAccounts([...exactAccounts, ...named], plan.query)
            .slice(0, RESULT_LIMITS.accounts)
        })
      )
    }
  }

  let postCandidates = null
  let postsPromise = null
  if (include('posts') && (plan.posts || author || hasConstraint)) {
    if (author) {
      // An account search must show that account's posts, not every global post
      // that happens to mention the name.
      postsPromise = authorContextPromise.then(posts => {
        postCandidates = posts
        result.posts.items = rankPosts(posts, {
          query: '',
          sort: filters.sort,
          period: filters.period,
          tags: filters.tags,
          communities: filters.communities,
          authors: filters.authors,
          after: filters.after,
          before: filters.before
        }).slice(0, RESULT_LIMITS.posts)
      })
    } else {
      postsPromise = fetchPostSearch(plan, { force })
        .then(posts => {
          postCandidates = posts
          result.posts.items = rankPosts(posts, {
            query: searchableQuery(plan),
            sort: filters.sort,
            period: filters.period,
            tags: filters.tags,
            communities: filters.communities,
            authors: filters.authors,
            after: filters.after,
            before: filters.before
          }).slice(0, RESULT_LIMITS.posts)
        })
        .catch(() => { result.posts.error = t('searchReads.error.posts') })
    }
    tasks.push(postsPromise)
  }

  // Smart search: add HiveSense semantic results for free-text keyword queries.
  // Semantic ordering is preserved and placed ahead of the keyword results.
  const useSemantic = filters.smart && plan.kind === 'keyword' && include('posts') && plan.query.length >= 2
  if (useSemantic) {
    result.semantic.attempted = true
    tasks.push(
      Promise.allSettled([fetchHiveSenseSearch(plan.query, {
        limit: RESULT_LIMITS.posts,
        fromBlock: dateBoundToTimestamp(filters.after) || periodStartTimestamp(filters.period),
        toBlock: dateBoundToTimestamp(filters.before),
        force
      }), postsPromise])
        .then(([response]) => {
          const data = response.status === 'fulfilled' ? response.value : null
          if (!data?.ok || !Array.isArray(data.posts) || !data.posts.length) return
          result.semantic.ok = true
          result.semantic.count = data.posts.length
          const keyword = result.posts.items.length
            ? result.posts.items
            : rankPosts(postCandidates || [], {
              query: plan.query,
              sort: filters.sort,
              period: filters.period,
              tags: filters.tags,
              communities: filters.communities,
              authors: filters.authors,
              after: filters.after,
              before: filters.before
            })
          result.posts.items = mergeSemanticPosts(data.posts, keyword, {
            period: filters.period,
            tags: filters.tags,
            communities: filters.communities,
            authors: filters.authors,
            query: plan.query,
            after: filters.after,
            before: filters.before
          }).slice(0, RESULT_LIMITS.posts)
          if (result.posts.items.length) result.posts.error = ''
        })
        .catch(() => {})
    )
  }

  // Author expertise hint for keyword and tag searches.
  if (include('posts') && (plan.kind === 'keyword' || plan.kind === 'tag') && filters.smart) {
    const topic = plan.kind === 'tag' ? plan.tags : plan.query
    if (topic && topic.length >= 2) {
      tasks.push(
        fetchHiveSenseAuthors(topic, { limit: 6, force })
          .then(response => {
            if (response?.ok) result.recommendedAuthors = response.authors
          })
          .catch(() => {})
      )
    }
  }

  if (include('tags') && (plan.tags || (plan.kind === 'keyword' && (plan.query || hasConstraint)))) {
    tasks.push(
      Promise.allSettled([plan.tags ? fetchPostSearch({ ...plan, communities: '' }, { force }) : Promise.resolve([]), postsPromise])
        .then(([feed]) => {
          const feedPosts = feed.status === 'fulfilled' ? feed.value : []
          const basePosts = Array.isArray(feedPosts) && feedPosts.length
            ? feedPosts
            : (result.posts.items || [])
          const needle = plan.tags || plan.query
          result.tags.items = tagFacets(basePosts, needle, { limit: 24 })
            .filter(row => !needle || row.tag.includes(needle) || row.count > 1)
            .slice(0, RESULT_LIMITS.tags)
        })
        .catch(() => { result.tags.error = t('searchReads.error.tags') })
    )
  }

  if (include('communities') && plan.communities) {
    tasks.push(
      fetchCommunitySearch(plan.communities, RESULT_LIMITS.communities, { force })
        .then(communities => {
          result.communities.items = rankCommunities(communities, plan.communities).slice(0, RESULT_LIMITS.communities)
        })
        .catch(() => { result.communities.error = t('searchReads.error.communities') })
    )
  }

  if (include('blocks') && BLOCK_NUMBER_RE.test(String(plan.blocks || ''))) {
    tasks.push(
      fetchBlockHeader(plan.blocks, { force })
        .then(header => {
          if (!header) return
          result.blocks.items = [{
            blockNum: Number(plan.blocks),
            timestamp: header.timestamp,
            witness: header.witness,
            txCount: Array.isArray(header.transaction_ids) ? header.transaction_ids.length : 0
          }]
        })
        .catch(() => { result.blocks.error = t('searchReads.error.block') })
    )
  }

  if (include('transactions') && TX_ID_RE.test(String(plan.transactions || ''))) {
    result.transactions.items = [{ txId: String(plan.transactions).toLowerCase() }]
  }

  if (include('proposals') && (plan.proposals || (plan.kind === 'keyword' && plan.query))) {
    tasks.push(
      listProposals({ limit: 200 })
        .then(proposals => {
          result.proposals.items = rankProposals(proposals, plan.proposals || plan.query).slice(0, RESULT_LIMITS.proposals)
        })
        .catch(() => { result.proposals.error = t('searchReads.error.proposals') })
    )
  }

  if (include('witnesses') && (plan.accounts || plan.query)) {
    tasks.push(
      fetchWitnessesByVote(200, { force })
        .then(witnesses => {
          result.witnesses.items = rankWitnesses(witnesses, plan.accounts || plan.query).slice(0, RESULT_LIMITS.witnesses)
        })
        .catch(() => { result.witnesses.error = t('searchReads.error.witnesses') })
    )
  }

  // Short-form search is a lazy, per-format mode: only the Shorts tab reads the
  // short-form feeds, and the page can page it with the returned cursors.
  if (filters.type === 'shorts') {
    tasks.push(
      searchShortFormPosts(text, {
        format: shortFormat,
        sort: filters.sort === 'trending' || filters.sort === 'hot' ? 'top' : 'new',
        limit: POSTS_PAGE_SIZE,
        observer,
        filters
      }).then(page => {
        result.shorts.items = page.items
        result.shorts.cursors = page.cursors
        result.shorts.done = page.done
        result.shorts.format = page.format
        result.shorts.warning = page.errors.length && page.errors.length < page.formats.length
          ? t('searchPage.shortsPartialError')
          : ''
        if (page.errors.length >= page.formats.length) {
          result.shorts.error = t('searchPage.shortsLoadError')
          result.shorts.done = true
        }
      }).catch(error => {
        result.shorts.error = error?.message || t('searchPage.shortsLoadError')
        result.shorts.done = true
      })
    )
  }

  await Promise.allSettled(tasks)

  if (filters.type !== 'shorts') {
    const facetPosts = postCandidates || result.posts.items || []
    const facets = exploreFacets(facetPosts)
    if (facets.tags.length || facets.communities.length) result.facets = facets

    const analyticsLabel = filters.tags[0] || filters.communities[0] || (plan.kind === 'tag' ? plan.tags : '')
    if (analyticsLabel) {
      result.analytics = await buildAnalyticsFor(analyticsLabel, filters, { force })
    } else if (author) {
      const authorPosts = await authorContextPromise
      result.authorContext.facets = exploreFacets(authorPosts)
      result.facets = result.authorContext.facets.tags.length || result.authorContext.facets.communities.length
        ? result.authorContext.facets
        : null
      if (postCandidates === null && include('posts')) {
        result.posts.items = rankPosts(authorPosts, {
          query: '',
          sort: filters.sort,
          period: filters.period,
          tags: filters.tags,
          communities: filters.communities,
          after: filters.after,
          before: filters.before
        }).slice(0, RESULT_LIMITS.posts)
      }
    }
  }

  return result
}
