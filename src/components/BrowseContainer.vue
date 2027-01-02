<template>
  <div class="browse-container" @click.capture="onPostLinkClick">
    <div v-if="cachedAt && error && !loading" class="browse-notice">
      <data-notice
        variant="stale"
        :message="$t('browseContainer.savedPostsFailed', { error })"
        :updated-at="cachedAt"
        :action-label="$t('browseContainer.retry')"
        @action="refresh"
      />
    </div>

    <div class="browse-toolbar">
      <div class="browse-toolbar__summary">
        <span v-if="loading && posts.length === 0">{{ $t('browseContainer.loadingPosts') }}</span>
        <span v-else>
          {{ $t('browseContainer.showingPrefix') }} <strong>{{ filteredPosts.length }}</strong> {{ $t('browseContainer.postCount', { count: filteredPosts.length }) }}
        </span>
        <span v-if="filteredPosts.length !== posts.length" class="browse-toolbar__filtered">
          · {{ $t('browseContainer.hiddenByFilters', { count: posts.length - filteredPosts.length }) }}
        </span>
        <span
          v-if="seenLoadedCount"
          class="browse-toolbar__seen"
          :title="seenLoadedCount === posts.length ? $t('browseContainer.seenAllTitle') : $t('browseContainer.seenSomeTitle', { count: seenLoadedCount })"
        >· {{ seenLoadedCount === posts.length ? $t('browseContainer.allSeen') : $t('browseContainer.seenCount', { count: seenLoadedCount }) }}</span>
        <span v-if="loadedRange" class="browse-toolbar__range" :title="$t('browseContainer.rangeTitle')">· {{ loadedRange }}</span>
      </div>

      <div class="browse-toolbar__actions">
        <q-btn flat dense round icon="refresh" :aria-label="$t('browseContainer.refreshPosts')" :title="$t('browseContainer.refreshPosts')" :loading="loading" @click="refresh" />

        <feed-views
          :state="viewState"
          :active-view-id="appliedViewId"
          @apply="applyFeedView"
        />

        <feed-filters
          :filter="filter"
          :ignored-tags="effectiveIgnoredTags"
          :logged-in-user="loggedInUser || ''"
          @update:filter="filter = $event"
          @add-tag="addIgnoredTag"
          @remove-tag="removeIgnoredTag"
          @reset="resetFilters"
        />

        <q-select
          v-if="$q.screen.lt.sm"
          v-model="styleType"
          :options="styleOptions"
          dense
          outlined
          options-dense
          emit-value
          map-options
          :aria-label="$t('browseContainer.postLayout')"
          class="browse-layout-select"
        />
        <q-btn-toggle
          v-else
          v-model="styleType"
          :options="styleOptions"
          dense
          no-caps
          outline
          toggle-color="primary"
          :aria-label="$t('browseContainer.postLayout')"
          class="browse-layout-toggle"
        />
      </div>
    </div>

    <div role="status" v-if="loading && posts.length === 0" class="browse-grid browse-grid--cards" :aria-label="$t('browseContainer.loadingPostsAria')">
      <q-card v-for="i in 6" :key="i" flat bordered class="browse-skeleton">
        <q-skeleton height="170px" square />
        <q-card-section>
          <q-skeleton type="text" width="45%" />
          <q-skeleton type="text" width="90%" />
          <q-skeleton type="text" width="75%" />
          <q-skeleton type="text" width="55%" />
        </q-card-section>
      </q-card>
    </div>

    <div v-else-if="error && posts.length === 0" class="browse-state">
      <q-icon name="error_outline" size="2.4em" color="orange" aria-hidden="true" />
      <p>{{ error }}</p>
      <q-btn outline no-caps color="primary" icon="refresh" :label="$t('browseContainer.tryAgain')" @click="refresh" />
    </div>

    <div v-else-if="filteredPosts.length === 0" class="browse-state">
      <q-icon name="search_off" size="2.4em" aria-hidden="true" />
      <p>{{ posts.length === 0 ? $t('browseContainer.noPosts') : (filter.hideSeen ? $t('browseContainer.noUnseenMatches') : $t('browseContainer.noMatches')) }}</p>
      <div class="row q-gutter-sm justify-center">
        <q-btn v-if="filter.hideSeen" outline no-caps color="primary" icon="visibility" :label="$t('browseContainer.showSeen')" @click="setHideSeen(false)" />
        <q-btn v-if="hasActiveFilters" outline no-caps color="primary" icon="filter_alt_off" :label="$t('browseContainer.resetFilters')" @click="resetFilters" />
        <q-btn v-if="hasMore" outline no-caps color="primary" icon="expand_more" :label="$t('browseContainer.loadMorePosts')" :loading="loadingMore" @click="loadMore" />
        <q-btn flat no-caps color="primary" icon="refresh" :label="$t('browseContainer.refresh')" @click="refresh" />
      </div>
    </div>

    <template v-else>
      <div v-if="styleType === 'table'" class="browse-table-card">
        <browse-table :filteredPosts="filteredPosts" :loading="loading" />
      </div>
      <div v-else class="browse-grid" :class="'browse-grid--' + styleType">
        <post-preview
          v-for="(post, index) in visiblePosts"
          :key="postKey(post)"
          :post="post"
          :style-type="styleType"
          :moderation-surface="moderationSurface"
          :priority="index === 0"
        />
      </div>

      <div v-if="error" class="browse-inline-error">
        <q-icon name="error_outline" color="orange" aria-hidden="true" />
        <span>{{ error }}</span>
        <q-btn flat dense no-caps color="primary" :label="$t('browseContainer.retry')" @click="loadMore" />
      </div>

      <infinite-scroll
        :can-load="hasMore"
        :disabled="Boolean(error)"
        :loading="loadingMore"
        @load="loadMore"
      >
        <template #done>
          <div class="browse-end">
            <q-icon name="check_circle" size="16px" aria-hidden="true" /> {{ $t('browseContainer.allCaughtUp') }}
          </div>
        </template>
      </infinite-scroll>
    </template>
  </div>
</template>

<style scoped>
.browse-container {
  width: 100%;
  min-width: 0;
}

.browse-notice {
  margin-bottom: var(--space-2);
}

.browse-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.browse-toolbar__summary {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.browse-toolbar__summary strong {
  color: var(--c-text);
}

.browse-toolbar__filtered {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-link-hover);
}

.browse-toolbar__range {
  color: var(--c-text-faint);
}

.browse-toolbar__seen {
  color: var(--c-link-hover);
}

.browse-toolbar__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.browse-layout-select {
  min-width: 126px;
}

.browse-layout-toggle :deep(.q-btn) {
  padding: 0 0.55rem;
}

.browse-grid {
  width: 100%;
  min-width: 0;
}

.browse-grid--cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr));
  align-items: stretch;
  gap: var(--space-3);
}

.browse-grid--list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.browse-skeleton {
  overflow: hidden;
}

.browse-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  text-align: center;
  color: var(--c-text-muted);
}

.browse-state p {
  margin: 0;
}

.browse-inline-error {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: var(--space-3);
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.browse-more {
  margin-top: var(--space-4);
}

.browse-end {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.browse-table-card {
  overflow-x: auto;
}

@media (max-width: 599px) {
  .browse-toolbar {
    align-items: flex-start;
  }

  .browse-toolbar__actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>

<script>
import { defineAsyncComponent } from 'vue'
import dayjs from 'src/utils/dayjs'
import { fetchAccountPosts, fetchRankedPosts } from 'src/services/chain/chainData'
import { defaultFeedFilters, activeFeedFilterCount, applyFeedFilters } from 'src/services/feed/feedFilters'
import { loadSnapshot, saveSnapshot } from 'src/services/snapshots'
import { trimPostsForSnapshot } from 'src/services/post/postSnapshot'
import { loadFeedState, saveFeedState } from 'src/services/feed/feedState'
import { isValidTag } from 'src/utils/hiveTag'
import { nextShownCount } from 'src/utils/feedReveal'
import { normalizeIgnoredTag, normalizeIgnoredTags } from 'src/services/tagFilters'
import {
  emptyLocalSeen,
  markPostSeenInBrowser,
  readBrowserSeen,
  seenKeyFromHref,
  seenKeySet,
  seenPostKey,
  subscribeLocalSeen
} from 'src/services/localSeen'
import {
  encodeFeedView,
  feedViewFromQuery,
  normalizeFeedView,
  queryWithFeedView,
  queryWithoutFeedView
} from 'src/services/localFeedViews'
import { t } from 'src/i18n'
import moderation from 'src/mixins/moderation'
import DataNotice from 'components/ui/DataNotice.vue'
import FeedFilters from 'components/feed/FeedFilters.vue'
import FeedViews from 'components/feed/FeedViews.vue'

const STYLE_ALIASES = {
  preview: 'cards',
  media: 'cards',
  full: 'list',
  compact: 'list',
  cards: 'cards',
  list: 'list',
  table: 'table'
}

function normalizeStyle (value) {
  return STYLE_ALIASES[value] || 'cards'
}

const FEED_LIMIT_MAX = 20

function clampFeedLimit (value, fallback = FEED_LIMIT_MAX) {
  const parsed = Math.floor(Number(value))
  if (Number.isFinite(parsed) && parsed > 0) return Math.min(FEED_LIMIT_MAX, parsed)
  const fallbackValue = Math.floor(Number(fallback))
  return Number.isFinite(fallbackValue) && fallbackValue > 0
    ? Math.min(FEED_LIMIT_MAX, fallbackValue)
    : FEED_LIMIT_MAX
}

export default {
  name: 'browseContainer',
  mixins: [moderation],
  props: {
    callMethod: String,
    responseLimit: Number,
    sortMethod: String,
    Pstart_author: String,
    Pstart_permlink: String,
    Ppage: Number,
    showToolbar: Boolean,
    showTag: String,
    showAccount: String,
    defaultStyle: { type: String, default: '' },
    moderationSurface: { type: String, default: 'feed' },
    preset: { type: Object, default: null }
  },
  components: {
    FeedFilters,
    FeedViews,
    postPreview: defineAsyncComponent(() => import('components/PostPreview.vue')),
    browseTable: defineAsyncComponent(() => import('components/BrowseTable.vue')),
    infiniteScroll: defineAsyncComponent(() => import('components/ui/InfiniteScroll.vue')),
    DataNotice
  },
  data () {
    return {
      posts: [],
      loading: false,
      loadingMore: false,
      error: null,
      cachedAt: null,
      hasMore: true,
      restoredFeed: false,
      limit: clampFeedLimit(this.$route.query.limit, this.responseLimit || 20),
      styleType: normalizeStyle(this.$route.query.style || this.defaultStyle),
      styleOptions: [
        { label: t('browseContainer.styleCards'), value: 'cards', icon: 'grid_view' },
        { label: t('browseContainer.styleList'), value: 'list', icon: 'view_list' },
        { label: t('browseContainer.styleTable'), value: 'table', icon: 'table_rows' }
      ],
      method: this.callMethod || 'bridge.get_ranked_posts',
      sort: this.sortMethod || 'created',
      account: this.showAccount || null,
      tag: this.showTag || null,
      filter: defaultFeedFilters(),
      viewIgnoredTags: null,
      appliedViewId: '',
      seenState: emptyLocalSeen(),
      seenUnsubscribe: null,
      shownCount: 4,
      revealFrame: 0
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || null
    },
    feedKey () {
      return [
        this.loggedInUser || '',
        this.method,
        this.sort,
        this.account || '',
        this.tag || '',
        this.limit
      ].join(':')
    },
    effectiveIgnoredTags () {
      return Array.isArray(this.viewIgnoredTags) ? this.viewIgnoredTags : this.moderationIgnoredTags
    },
    activeFilterCount () {
      return activeFeedFilterCount(this.filter, this.effectiveIgnoredTags)
    },
    hasActiveFilters () {
      return this.activeFilterCount > 0
    },
    seenKeys () {
      return seenKeySet(this.seenState)
    },
    seenLoadedCount () {
      if (!this.posts.length || !this.seenKeys.size) return 0
      let count = 0
      for (const post of this.posts) {
        const key = seenPostKey(post)
        if (key && this.seenKeys.has(key)) count++
      }
      return count
    },
    viewState () {
      return {
        tab: '',
        lane: 'all',
        sort: this.sort,
        style: this.styleType,
        sources: [],
        ignoredTags: [...this.effectiveIgnoredTags],
        filter: { ...this.filter }
      }
    },
    loadedRange () {
      const times = this.posts
        .map(post => Date.parse(post.created))
        .filter(time => Number.isFinite(time))
      if (!times.length) return ''
      const oldest = dayjs.utc(Math.min(...times))
      const newest = dayjs.utc(Math.max(...times))
      const oldestLabel = oldest.format('D MMM YYYY')
      const newestLabel = newest.format('D MMM YYYY')
      return oldestLabel === newestLabel ? oldestLabel : oldestLabel + ' – ' + newestLabel
    },
    filteredPosts () {
      return applyFeedFilters(this.posts, {
        filter: this.filter,
        viewer: this.loggedInUser || '',
        ignoredTags: this.effectiveIgnoredTags,
        seenKeys: this.seenKeys
      })
    },
    visiblePosts () {
      return this.filteredPosts.slice(0, this.shownCount)
    }
  },
  watch: {
    callMethod (value) {
      const previousKey = this.feedKey
      this.method = value || 'bridge.get_ranked_posts'
      this.switchFeed(previousKey)
    },
    sortMethod (value) {
      const previousKey = this.feedKey
      this.sort = value || 'created'
      this.switchFeed(previousKey)
    },
    showAccount (value) {
      const previousKey = this.feedKey
      this.account = value || null
      this.switchFeed(previousKey)
    },
    showTag (value) {
      const previousKey = this.feedKey
      this.tag = value || null
      this.switchFeed(previousKey)
    },
    '$route.query.style' (value) {
      const style = normalizeStyle(value || this.defaultStyle)
      if (style !== this.styleType) this.styleType = style
    },
    '$route.query.limit' (value) {
      this.applyLimit(value, this.responseLimit)
    },
    responseLimit (value) {
      const queryLimit = Math.floor(Number(this.$route.query.limit))
      if (Number.isFinite(queryLimit) && queryLimit > 0) return
      this.applyLimit(null, value)
    },
    preset (value) {
      if (value && typeof value === 'object') {
        this.applyViewState(value, { syncQuery: true, reload: true })
      }
    },
    styleType (value) {
      this.syncStyleQuery(value)
    },
    posts (next, previous) {
      this.shownCount = nextShownCount({
        previous,
        next,
        restored: this.restoredFeed,
        shown: this.shownCount
      })
      this.scheduleReveal()
    }
  },
  created () {
    const preset = this.preset && typeof this.preset === 'object' ? this.preset : null
    const shared = feedViewFromQuery(this.$route.query) || preset
    if (shared) this.applyViewState(shared, { syncQuery: false, reload: false })
    // A remount after Back should restore every loaded page, not just the
    // first snapshot page. The in-memory cache only lives for this session.
    if (!this.restoreFeedState()) this.restoreSnapshot()
    this.refreshSeen()
    this.seenUnsubscribe = subscribeLocalSeen(() => this.refreshSeen())
  },
  mounted () {
    // Cached feeds are already painted at the previous scroll height. Refresh
    // stays explicit so a returning reader does not lose the loaded tail.
    if (!this.restoredFeed) this.getPosts(false)
    this.scheduleReveal()
  },
  beforeUnmount () {
    if (this.revealFrame) cancelAnimationFrame(this.revealFrame)
    if (this.seenUnsubscribe) this.seenUnsubscribe()
    this.rememberFeed()
  },
  methods: {
    applyLimit (queryValue, propValue) {
      const next = clampFeedLimit(queryValue, propValue || FEED_LIMIT_MAX)
      if (next === this.limit) return
      const previousKey = this.feedKey
      this.limit = next
      this.switchFeed(previousKey)
    },
    scheduleReveal () {
      if (this.revealFrame) cancelAnimationFrame(this.revealFrame)
      const step = () => {
        this.revealFrame = 0
        if (this.shownCount >= this.filteredPosts.length) return
        // A few cards per frame. Rendering the whole page at once was a
        // single long task (DOM parses inside each card).
        this.shownCount = Math.min(this.filteredPosts.length, this.shownCount + 3)
        this.revealFrame = requestAnimationFrame(step)
      }
      this.revealFrame = requestAnimationFrame(step)
    },
    snapshotKey () {
      return 'browse:' + this.method + ':' + this.sort + ':' +
        (this.account || '') + ':' + (this.tag || '') + ':' + this.limit
    },
    rememberFeed (key = this.feedKey) {
      if (!key) return false
      return saveFeedState(key, {
        posts: this.posts,
        hasMore: this.hasMore,
        cachedAt: this.cachedAt
      })
    },
    restoreFeedState () {
      const cached = loadFeedState(this.feedKey)
      if (!cached) return false
      this.posts = cached.posts
      this.cachedAt = cached.cachedAt
      this.hasMore = cached.hasMore
      this.loading = false
      this.restoredFeed = true
      return true
    },
    restoreSnapshot () {
      const snapshot = loadSnapshot(this.snapshotKey())
      const posts = snapshot?.data?.posts
      if (!Array.isArray(posts) || !posts.length) return false
      this.posts = posts
      this.cachedAt = snapshot.savedAt
      this.loading = false
      this.hasMore = posts.length >= this.limit
      return true
    },
    saveSnapshot () {
      const posts = trimPostsForSnapshot(this.posts, { limit: this.limit, bodyLimit: 800 })
      if (posts.length) saveSnapshot(this.snapshotKey(), { posts })
    },
    switchFeed (previousKey = null) {
      if (previousKey) this.rememberFeed(previousKey)
      this.restoredFeed = false
      this.posts = []
      this.cachedAt = null
      this.hasMore = true
      if (this.restoreFeedState()) return
      this.restoreSnapshot()
      this.getPosts(false)
    },
    async getPosts (append = false, { force = false } = {}) {
      if (append && (this.loading || this.loadingMore || !this.hasMore)) return

      const last = this.posts[this.posts.length - 1]
      if (append && !last) return

      if (append) {
        this.loadingMore = true
      } else {
        // Keep snapshot rows visible while the live page refreshes.
        this.loading = this.posts.length === 0
      }
      this.error = null

      if (this.method === 'bridge.get_ranked_posts' && this.tag && !isValidTag(this.tag)) {
        this.posts = []
        this.cachedAt = null
        this.hasMore = false
        this.loading = false
        this.loadingMore = false
        this.error = t('browseContainer.invalidTagError', { tag: this.tag })
        return
      }

      const params = {
        observer: this.loggedInUser || undefined,
        limit: this.limit,
        sort: this.sort,
        start_author: append ? last.author : undefined,
        start_permlink: append ? last.permlink : undefined
      }

      if (this.method === 'bridge.get_account_posts') params.account = this.account
      if (this.method === 'bridge.get_ranked_posts') params.tag = this.tag || undefined

      try {
        const response = this.method === 'bridge.get_account_posts'
          ? await fetchAccountPosts(params, { force })
          : await fetchRankedPosts(params, { force })
        const list = Array.isArray(response) ? response : []

        if (append) {
          const seen = new Set(this.posts.map(post => post.author + '/' + post.permlink))
          this.posts = this.posts.concat(list.filter(post => !seen.has(post.author + '/' + post.permlink)))
        } else {
          this.posts = list
          this.cachedAt = null
          this.saveSnapshot()
        }
        this.hasMore = list.length >= this.limit
      } catch (error) {
        this.error = error?.cause?.data || error?.message || t('browseContainer.loadFailed')
        if (!append && !this.posts.length) this.posts = []
      } finally {
        this.loading = false
        this.loadingMore = false
      }
    },
    refresh () {
      this.getPosts(false, { force: true })
    },
    loadMore () {
      this.getPosts(true)
    },
    resetFilters () {
      this.filter = defaultFeedFilters()
      this.viewIgnoredTags = null
      this.moderationClearIgnoredTags()
      this.appliedViewId = ''
      this.clearViewQuery()
    },
    setHideSeen (value) {
      this.filter = { ...this.filter, hideSeen: Boolean(value) }
      this.appliedViewId = ''
      this.clearViewQuery()
    },
    addIgnoredTag (value) {
      const tag = normalizeIgnoredTag(value)
      if (!tag) return
      if (Array.isArray(this.viewIgnoredTags)) {
        this.viewIgnoredTags = normalizeIgnoredTags([...this.viewIgnoredTags, tag])
      }
      this.moderationIgnoreTag(tag)
    },
    removeIgnoredTag (tag) {
      if (Array.isArray(this.viewIgnoredTags)) {
        this.viewIgnoredTags = normalizeIgnoredTags(this.viewIgnoredTags.filter(item => item !== tag))
      }
      this.moderationUnignoreTag(tag)
    },
    applyViewState (view, { syncQuery = false, reload = true } = {}) {
      const clean = normalizeFeedView(view, { defaultName: t('browseContainer.defaultViewName') })
      if (!clean) return
      const previousKey = this.feedKey
      const sortChanged = Boolean(clean.sort && clean.sort !== this.sort)
      if (sortChanged) this.sort = clean.sort
      this.filter = { ...defaultFeedFilters(), ...clean.filter }
      this.viewIgnoredTags = Array.isArray(clean.ignoredTags) ? normalizeIgnoredTags(clean.ignoredTags) : null
      if (clean.style) this.styleType = clean.style
      this.appliedViewId = clean.id || ''
      if (syncQuery) this.syncViewQuery(clean)
      if (reload && sortChanged) this.switchFeed(previousKey)
    },
    applyFeedView (view) {
      this.applyViewState(view, { syncQuery: true, reload: true })
    },
    syncViewQuery (view) {
      const token = encodeFeedView(view)
      if (this.$route.query.view === token) return
      const query = queryWithFeedView(this.$route.query, view)
      this.$router.replace({ path: this.$route.path, query }).catch(() => {})
    },
    clearViewQuery () {
      if (!Object.prototype.hasOwnProperty.call(this.$route.query, 'view')) return
      const query = queryWithoutFeedView(this.$route.query)
      this.$router.replace({ path: this.$route.path, query }).catch(() => {})
    },
    refreshSeen () {
      this.seenState = readBrowserSeen()
    },
    onPostLinkClick (event) {
      const target = event?.target?.closest ? event.target.closest('a[href]') : null
      if (!target) return
      const key = seenKeyFromHref(target.getAttribute('href'))
      if (key) markPostSeenInBrowser(key)
    },
    syncStyleQuery (value) {
      if (this.$route.query.style === value) return
      const query = { ...this.$route.query, style: value }
      this.$router.replace({ path: this.$route.path, query }).catch(() => {})
    },
    postKey (post) {
      return (post.post_id || (post.author + '/' + post.permlink)) + '-' + ((post.reblogged_by && post.reblogged_by[0]) || '')
    }
  }
}
</script>
