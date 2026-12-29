<template>
  <q-page class="front-page">
    <div class="front-shell">
      <header class="front-head">
        <div class="front-head__text">
          <p class="front-eyebrow">Front page</p>
          <h1 class="front-title">What's moving on Hive</h1>
          <p class="front-sub">
            Every public post, plus the tags and communities you follow in this browser.
            No account needed to read.
          </p>
        </div>
        <div class="front-head__actions">
          <q-btn outline no-caps icon="tune" label="Manage follows" @click="managerOpen = true" />
          <feed-views
            v-if="mergedTab"
            :state="frontViewState"
            :active-view-id="appliedViewId"
            @apply="applyFeedView"
          />
          <q-btn flat no-caps icon="rss_feed" label="RSS" aria-label="Open the front page RSS feed" @click="openFeed('xml')" />
          <q-btn flat no-caps icon="data_object" label="JSON" aria-label="Open the front page JSON feed" @click="openFeed('json')" />
        </div>
      </header>

      <nav class="front-tabs" aria-label="Front page view">
        <button
          v-for="tab in tabs"
          :key="tab.value"
          type="button"
          class="front-tab"
          :class="{ 'front-tab--active': activeTab === tab.value }"
          :aria-current="activeTab === tab.value ? 'page' : undefined"
          :aria-label="tabAriaLabel(tab)"
          @click="selectTab(tab.value)"
        >
          <q-icon :name="tab.icon" size="16px" aria-hidden="true" />
          {{ tab.label }}
          <span v-if="tabBadge(tab)" class="front-tab__badge" aria-hidden="true">{{ tabBadge(tab) }}</span>
        </button>
      </nav>

      <section v-if="mergedTab" class="front-mine" :aria-labelledby="mergedTab === 'people' ? 'front-people-title' : 'front-mine-title'">
        <h2 :id="mergedTab === 'people' ? 'front-people-title' : 'front-mine-title'" class="sr-only">{{ mergedTab === 'people' ? 'People' : 'My topics' }}</h2>
        <template v-if="effectiveSources.length || savedViewSources.length">
          <div class="front-following">
            <span v-if="savedViewSources.length" class="front-following__saved">
              Using a saved view with <strong>{{ effectiveSources.length }}</strong>
              {{ effectiveSources.length === 1 ? 'source' : 'sources' }}
              <q-btn flat dense no-caps icon="close" label="Use follows" aria-label="Stop using saved view sources" @click="clearSavedViewSources" />
            </span>
            <span v-else>
              <template v-if="mergedLane === 'people'">
                Following <strong>{{ authorCount }}</strong>
                {{ authorCount === 1 ? 'person' : 'people' }}
              </template>
              <template v-else>
                Following <strong>{{ topicCount }}</strong>
                {{ topicCount === 1 ? 'topic' : 'topics' }}
                <template v-if="authorCount">
                  and <strong>{{ authorCount }}</strong> {{ authorCount === 1 ? 'person' : 'people' }}
                </template>
              </template>
              <span class="front-following__note">
                ({{ store.count }} topic {{ store.count === 1 ? 'follow' : 'follows' }} in this browser<span v-if="chainSources.length">, {{ chainSources.length }} on Hive</span><span v-if="authorCount">, {{ authorCount }} {{ authorCount === 1 ? 'person' : 'people' }} followed</span>)
              </span>
            </span>
            <div class="front-following__actions">
              <q-btn-toggle
                v-if="mergedTab === 'mine'"
                :model-value="activeLane"
                :options="laneOptions"
                dense
                no-caps
                outline
                toggle-color="primary"
                aria-label="Filter following by lane"
                @update:model-value="setMineLane"
              />
              <q-btn-toggle
                :model-value="mineSort"
                :options="mineSortOptions"
                dense
                no-caps
                outline
                toggle-color="primary"
                aria-label="Sort my feed"
                @update:model-value="setMineSort"
              />
              <q-btn flat dense no-caps icon="tune" label="Edit" @click="managerOpen = true" />
            </div>
          </div>
          <merged-feed
            :sources="effectiveSources"
            :sort="mineSort"
            :empty-message="mergedEmptyMessage"
          />
        </template>

        <div v-else-if="chainLoading" class="front-merged-loading" role="status" aria-label="Loading follows from Hive">
          <div v-for="i in 4" :key="i" class="front-merged-loading__card">
            <q-skeleton height="140px" square />
            <q-skeleton type="text" width="45%" />
            <q-skeleton type="text" width="90%" />
            <q-skeleton type="text" width="70%" />
          </div>
        </div>

        <div v-else class="front-empty home-card">
          <q-icon :name="emptyIsPeople ? 'group' : 'dynamic_feed'" size="30px" aria-hidden="true" />
          <h2 class="front-empty__title">{{ emptyIsPeople ? 'Follow people' : 'Build your front page' }}</h2>
          <p v-if="emptyIsPeople" class="front-empty__text">
            Follow Hive accounts to see their posts in this People lane. Author follows stay in
            this browser: no account, no keys and nothing published to Hive.
          </p>
          <p v-else class="front-empty__text">
            Follow a few tags, communities or people to merge them into one feed. Follows stay in this
            browser: no account, no keys and nothing published to Hive.
          </p>
          <div v-if="!emptyIsPeople" class="front-suggest" role="group" aria-label="Suggested topics">
            <q-btn
              v-for="tag in suggestedTags"
              :key="tag"
              outline
              no-caps
              size="sm"
              icon="add"
              :label="'#' + tag"
              :aria-label="'Follow #' + tag + ' in this browser'"
              @click="followTag(tag)"
            />
          </div>
          <p class="front-empty__hint">
            Looking for a community or person? Open the follow manager{{ emptyIsPeople ? ' and add a Hive account' : ' and paste a community id or Hive account name' }}.
          </p>
          <q-btn outline no-caps color="primary" icon="tune" :label="emptyIsPeople ? 'Follow people' : 'Open follow manager'" @click="managerOpen = true" />
        </div>
      </section>

      <section v-else class="front-feed" :aria-labelledby="'front-feed-heading'">
        <h2 id="front-feed-heading" class="sr-only">{{ activeTabLabel }} Hive posts</h2>
        <browse-container
          :callMethod="'bridge.get_ranked_posts'"
          :sortMethod="activeSort"
          :showToolbar="true"
          default-style="list"
          moderation-surface="feed"
          :preset="browsePreset"
        />
      </section>
    </div>

    <follow-manager v-model="managerOpen" :account-community-count="chainSources.length" @change="loadAuthors" />
  </q-page>
</template>

<script>
import { defineAsyncComponent, defineComponent, h } from 'vue'
import { QSkeleton } from 'quasar'
import { setPageMeta } from 'src/utils/pageMeta'
import { useLocalSubscriptionsStore } from 'src/stores/localSubscriptions'
import { fetchAccountSubscriptions } from 'src/services/chain/chainData'
import { mergeFollowSources } from 'src/services/mergedFeed'
import { frontFeedPath } from 'src/services/feed/feedUrls'
import { defaultFeedFilters } from 'src/services/feed/feedFilters'
import { readLocalAuthors } from 'src/services/localAuthors'
import {
  feedViewFromQuery,
  normalizeFeedView,
  queryWithoutFeedView,
  queryWithFeedView
} from 'src/services/localFeedViews'
import browseContainer from 'components/BrowseContainer.vue'
import FeedViews from 'components/feed/FeedViews.vue'
import FollowManager from 'components/front/FollowManager.vue'

const FRONT_TAB_STORAGE_KEY = 'banksia:front-tab'
const TABS = [
  { value: 'front', label: 'Front', icon: 'dynamic_feed', sort: 'trending' },
  { value: 'mine', label: 'My topics', icon: 'bookmark_border', sort: 'created' },
  { value: 'people', label: 'People', icon: 'group', sort: 'created' },
  { value: 'new', label: 'New', icon: 'schedule', sort: 'created' },
  { value: 'top', label: 'Top', icon: 'payments', sort: 'payout' }
]
const FRONT_LANES = ['all', 'people']

const SUGGESTED_TAGS = ['hive', 'photography', 'art', 'writing', 'gaming', 'music', 'travel', 'food', 'technology', 'nature']

const MergedFeedLoading = defineComponent({
  name: 'MergedFeedLoading',
  inheritAttrs: false,
  render () {
    return h('div', {
      class: 'front-merged-loading',
      role: 'status',
      'aria-label': 'Loading feed'
    }, [1, 2, 3, 4].map(index => h('div', {
      key: index,
      class: 'front-merged-loading__card'
    }, [
      h(QSkeleton, { height: '140px', square: true }),
      h(QSkeleton, { type: 'text', width: '45%' }),
      h(QSkeleton, { type: 'text', width: '90%' }),
      h(QSkeleton, { type: 'text', width: '70%' })
    ])))
  }
})

export default {
  name: 'FrontPage',
  components: {
    browseContainer,
    FeedViews,
    FollowManager,
    mergedFeed: defineAsyncComponent({
      loader: () => import('components/front/MergedFeed.vue'),
      loadingComponent: MergedFeedLoading,
      delay: 0
    })
  },
  data () {
    return {
      tabs: TABS,
      suggestedTags: SUGGESTED_TAGS,
      managerOpen: false,
      chainCommunities: [],
      chainLoading: false,
      chainRequestId: 0,
      authors: [],
      savedViewSources: [],
      appliedViewId: '',
      browsePreset: null,
      laneOptions: [
        { label: 'All', value: 'all' },
        { label: 'People', value: 'people' }
      ],
      mineSortOptions: [
        { label: 'New', value: 'created' },
        { label: 'Top', value: 'top' }
      ]
    }
  },
  computed: {
    store () {
      return useLocalSubscriptionsStore()
    },
    viewer () {
      return this.$hiveStore.user.username || ''
    },
    chainSources () {
      return this.chainCommunities.map(value => ({ type: 'community', value }))
    },
    authorSources () {
      return this.authors.map(value => ({ type: 'author', value }))
    },
    allSources () {
      return mergeFollowSources({
        local: [...this.store.sources, ...this.authorSources],
        chain: this.chainSources
      })
    },
    topicSources () {
      return mergeFollowSources({ local: this.store.sources, chain: this.chainSources })
    },
    topicCount () {
      return this.topicSources.length
    },
    authorCount () {
      return this.authorSources.length
    },
    activeLane () {
      const value = String(this.$route.query.lane || 'all')
      return FRONT_LANES.includes(value) ? value : 'all'
    },
    mergedTab () {
      return this.activeTab === 'mine' || this.activeTab === 'people'
    },
    mergedLane () {
      return this.activeTab === 'people' ? 'people' : this.activeLane
    },
    effectiveSources () {
      let sources = this.mergedLane === 'people'
        ? mergeFollowSources({ local: this.authorSources })
        : this.allSources
      if (this.savedViewSources.length) {
        const subset = this.mergedLane === 'people'
          ? this.savedViewSources.filter(source => source.type === 'author')
          : this.savedViewSources
        sources = mergeFollowSources({ local: subset })
      }
      return sources
    },
    emptyIsPeople () {
      return this.activeTab === 'people' || this.activeLane === 'people'
    },
    mergedEmptyMessage () {
      if (this.emptyIsPeople) return 'No posts from people you follow yet.'
      return 'No posts in your topics right now.'
    },
    activeTab () {
      const value = String(this.$route.query.tab || this.readStoredTab() || 'front')
      return TABS.some(tab => tab.value === value) ? value : 'front'
    },
    activeTabLabel () {
      const tab = TABS.find(item => item.value === this.activeTab)
      return tab ? tab.label : 'Front'
    },
    activeSort () {
      const tab = TABS.find(item => item.value === this.activeTab)
      return tab ? tab.sort : 'trending'
    },
    mineSort () {
      return this.$route.query.sort === 'top' ? 'top' : 'created'
    },
    frontViewState () {
      return {
        tab: this.activeTab,
        lane: this.activeTab === 'mine' ? this.activeLane : 'all',
        sort: this.mergedTab ? this.mineSort : this.activeSort,
        style: '',
        sources: this.mergedTab ? this.effectiveSources : [],
        ignoredTags: [],
        filter: defaultFeedFilters()
      }
    }
  },
  watch: {
    viewer: {
      immediate: true,
      handler (value) {
        this.loadChainCommunities(value)
      }
    },
    managerOpen (value) {
      if (!value) this.loadAuthors()
    },
    '$route.query.tab' (value) {
      if (TABS.some(tab => tab.value === value)) this.rememberTab(value)
      this.updatePageMeta()
    },
    '$route.query.view' (value) {
      if (!value) return
      const shared = feedViewFromQuery(this.$route.query)
      if (shared) this.applyFeedView(shared)
    }
  },
  created () {
    this.store.load()
    this.loadAuthors()
    const queryTab = String(this.$route.query.tab || '')
    if (TABS.some(tab => tab.value === queryTab)) this.rememberTab(queryTab)
    const shared = feedViewFromQuery(this.$route.query)
    if (shared) this.applyFeedView(shared)
  },
  mounted () {
    this.updatePageMeta()
  },
  methods: {
    tabBadge (tab) {
      if (tab.value === 'mine' && this.topicCount) return this.topicCount
      if (tab.value === 'people' && this.authorCount) return this.authorCount
      return 0
    },
    tabAriaLabel (tab) {
      if (tab.value === 'mine' && this.topicCount) return 'My topics, ' + this.topicCount + ' follows'
      if (tab.value === 'people' && this.authorCount) return 'People, ' + this.authorCount + ' followed'
      return undefined
    },
    loadAuthors () {
      let storage
      try {
        storage = typeof localStorage !== 'undefined' ? localStorage : null
      } catch {
        storage = null
      }
      this.authors = readLocalAuthors(storage).authors
    },
    selectTab (value) {
      if (value === this.activeTab) return
      this.rememberTab(value)
      const query = { ...this.$route.query, tab: value }
      if (value !== 'mine' && value !== 'people') delete query.sort
      if (value !== 'mine') delete query.lane
      delete query.view
      this.savedViewSources = []
      this.appliedViewId = ''
      this.$router.replace({ path: '/front', query })
    },
    setMineSort (value) {
      const tab = this.activeTab === 'people' ? 'people' : 'mine'
      const query = { ...this.$route.query, tab, sort: value }
      if (tab === 'people') delete query.lane
      delete query.view
      this.appliedViewId = ''
      this.$router.replace({ path: '/front', query })
    },
    setMineLane (value) {
      const lane = value === 'people' ? 'people' : 'all'
      const query = { ...this.$route.query, tab: 'mine' }
      if (lane === 'all') delete query.lane
      else query.lane = lane
      delete query.view
      this.savedViewSources = []
      this.appliedViewId = ''
      this.$router.replace({ path: '/front', query })
    },
    applyFeedView (view) {
      const clean = normalizeFeedView(view, { defaultName: 'Shared view' })
      if (!clean) return
      this.appliedViewId = clean.id || ''
      this.savedViewSources = clean.sources.length ? clean.sources : []
      this.browsePreset = { ...clean, nonce: Date.now() }
      const query = { ...this.$route.query }
      if (clean.tab) query.tab = clean.tab
      const tab = clean.tab || this.activeTab
      if (tab === 'mine' || tab === 'people') {
        if (clean.sort) query.sort = clean.sort
        if (tab === 'people') delete query.lane
        else if (clean.lane === 'people') query.lane = 'people'
        else delete query.lane
      } else {
        delete query.sort
        delete query.lane
      }
      const nextQuery = queryWithFeedView(query, clean)
      if (this.sameQuery(nextQuery, this.$route.query)) return
      this.$router.replace({ path: '/front', query: nextQuery }).catch(() => {})
    },
    sameQuery (a, b) {
      const left = a && typeof a === 'object' ? a : {}
      const right = b && typeof b === 'object' ? b : {}
      const leftKeys = Object.keys(left)
      const rightKeys = Object.keys(right)
      if (leftKeys.length !== rightKeys.length) return false
      return leftKeys.every(key => String(left[key]) === String(right[key]))
    },
    clearSavedViewSources () {
      this.savedViewSources = []
      this.appliedViewId = ''
      const query = queryWithoutFeedView(this.$route.query)
      if (this.sameQuery(query, this.$route.query)) return
      this.$router.replace({ path: '/front', query }).catch(() => {})
    },
    followTag (tag) {
      this.store.toggleTag(tag)
      this.$q.notify({
        message: (this.store.hasTag(tag) ? 'Following #' : 'Unfollowed #') + tag + ' in this browser',
        color: this.store.hasTag(tag) ? 'positive' : 'grey-8',
        timeout: 2200
      })
    },
    openFeed (format = 'xml') {
      if (typeof window === 'undefined') return
      window.open(frontFeedPath(format), '_blank', 'noopener')
    },
    readStoredTab () {
      try {
        return String(localStorage.getItem(FRONT_TAB_STORAGE_KEY) || '')
      } catch {
        return ''
      }
    },
    rememberTab (value) {
      try {
        localStorage.setItem(FRONT_TAB_STORAGE_KEY, value)
      } catch {
        // The current route still shows the tab when storage is blocked.
      }
    },
    async loadChainCommunities (account = this.viewer) {
      const request = ++this.chainRequestId
      if (!account) {
        this.chainCommunities = []
        this.chainLoading = false
        return
      }
      this.chainLoading = true
      try {
        const rows = await fetchAccountSubscriptions(account)
        if (request !== this.chainRequestId) return
        this.chainCommunities = (Array.isArray(rows) ? rows : [])
          .map(row => row?.name)
          .filter(Boolean)
      } catch {
        if (request !== this.chainRequestId) return
        this.chainCommunities = []
      } finally {
        if (request === this.chainRequestId) this.chainLoading = false
      }
    },
    updatePageMeta () {
      const tab = this.activeTab
      const titles = {
        front: 'Front page — Hive posts, tags and communities — banksia.io',
        mine: 'My topics — Hive front page — banksia.io',
        people: 'People — Hive front page — banksia.io',
        new: 'New Hive posts — banksia.io',
        top: 'Top Hive posts — banksia.io'
      }
      setPageMeta({
        title: titles[tab] || titles.front,
        description: 'A single front page for Hive: every public post, plus the tags, communities and people you follow in this browser. Read without an account.',
        url: '/front',
        rss: frontFeedPath('xml'),
        rssTitle: 'Banksia front page',
        jsonFeed: frontFeedPath('json'),
        jsonFeedTitle: 'Banksia front page'
      })
    }
  }
}
</script>

<style scoped>
.front-page {
  min-width: 0;
}

.front-shell {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.front-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
}

.front-eyebrow {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.front-title {
  margin: 0.2rem 0 0;
  font-size: var(--fs-display);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.015em;
}

.front-sub {
  max-width: 62ch;
  margin: 0.45rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.front-head__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.front-tabs {
  display: flex;
  gap: 0.3rem;
  overflow-x: auto;
  margin: var(--space-3) 0;
  padding-bottom: 0.35rem;
  scrollbar-width: thin;
}

.front-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex: none;
  padding: 0.4rem 0.8rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-xs);
  white-space: nowrap;
  cursor: pointer;
}

.front-tab:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  color: var(--c-text);
}

.front-tab--active {
  border-color: color-mix(in srgb, var(--c-link) 45%, transparent);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
}

.front-tab__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.35rem;
  height: 1.15rem;
  padding: 0 0.3rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 22%, transparent);
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 1;
}

.front-following {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.front-following strong {
  color: var(--c-text);
}

.front-following__note {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.front-following__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.front-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  border-radius: var(--radius-card);
  text-align: center;
}

.front-empty > .q-icon {
  color: var(--c-text-faint);
}

.front-empty__title {
  margin: 0;
  font-size: var(--fs-lg);
}

.front-empty__text {
  max-width: 58ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.front-suggest {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem;
  margin-top: var(--space-2);
}

.front-empty__hint {
  max-width: 58ch;
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.front-empty__hint code {
  padding: 0.05rem 0.25rem;
  border-radius: 4px;
  background: var(--c-surface-2, color-mix(in srgb, var(--c-text) 8%, transparent));
  font-size: inherit;
}

@media (max-width: 599px) {
  .front-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .front-head__actions {
    width: 100%;
  }
}
</style>

<style>
.front-merged-loading {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: var(--space-3);
}

.front-merged-loading__card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  overflow: hidden;
  padding-bottom: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}
</style>
