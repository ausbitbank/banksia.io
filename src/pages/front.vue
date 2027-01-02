<template>
  <q-page class="front-page">
    <div class="front-shell">
      <header class="front-head">
        <div class="front-head__text">
          <p class="front-eyebrow">{{ $t('nav.links.front.title') }}</p>
          <h1 class="front-title">{{ $t('frontPage.title') }}</h1>
          <p class="front-sub">
            {{ $t('frontPage.intro') }}
          </p>
        </div>
        <div class="front-head__actions">
          <q-btn outline no-caps icon="tune" :label="$t('frontPage.manageFollows')" @click="managerOpen = true" />
          <feed-views
            v-if="mergedTab"
            :state="frontViewState"
            :active-view-id="appliedViewId"
            @apply="applyFeedView"
          />
          <q-btn flat no-caps icon="rss_feed" :label="$t('frontPage.rss')" :aria-label="$t('frontPage.rssAria')" @click="openFeed('xml')" />
          <q-btn flat no-caps icon="data_object" :label="$t('frontPage.json')" :aria-label="$t('frontPage.jsonAria')" @click="openFeed('json')" />
        </div>
      </header>

      <nav class="front-tabs" :aria-label="$t('frontPage.tabsAria')">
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
          {{ $t(tab.labelKey) }}
          <span v-if="tabBadge(tab)" class="front-tab__badge" aria-hidden="true">{{ tabBadge(tab) }}</span>
        </button>
      </nav>

      <section v-if="mergedTab" class="front-mine" :aria-labelledby="mergedTab === 'people' ? 'front-people-title' : 'front-mine-title'">
        <h2 :id="mergedTab === 'people' ? 'front-people-title' : 'front-mine-title'" class="sr-only">{{ mergedTab === 'people' ? $t('frontPage.people') : $t('frontPage.myTopics') }}</h2>
        <template v-if="effectiveSources.length || savedViewSources.length">
          <div class="front-following">
            <span v-if="savedViewSources.length" class="front-following__saved">
              {{ $t('frontPage.savedViewUsing') }} <strong>{{ effectiveSources.length }}</strong>
              {{ $t('frontPage.sourceUnit', { count: effectiveSources.length }) }}
              <q-btn flat dense no-caps icon="close" :label="$t('frontPage.useFollows')" :aria-label="$t('frontPage.stopSavedViewAria')" @click="clearSavedViewSources" />
            </span>
            <span v-else>
              <template v-if="mergedLane === 'people'">
                {{ $t('frontPage.following') }} <strong>{{ authorCount }}</strong>
                {{ $t('frontPage.personUnit', { count: authorCount }) }}
              </template>
              <template v-else>
                {{ $t('frontPage.following') }} <strong>{{ topicCount }}</strong>
                {{ $t('frontPage.topicUnit', { count: topicCount }) }}
                <template v-if="authorCount">
                  {{ $t('frontPage.and') }} <strong>{{ authorCount }}</strong> {{ $t('frontPage.personUnit', { count: authorCount }) }}
                </template>
              </template>
              <span class="front-following__note">
                ({{ $t('frontPage.followNoteTopic', { count: store.count }) }}<span v-if="chainSources.length">, {{ $t('frontPage.followNoteChain', { count: chainSources.length }) }}</span><span v-if="authorCount">, {{ $t('frontPage.followNotePeople', { count: authorCount }) }}</span>)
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
                :aria-label="$t('frontPage.filterLaneAria')"
                @update:model-value="setMineLane"
              />
              <q-btn-toggle
                :model-value="mineSort"
                :options="mineSortOptions"
                dense
                no-caps
                outline
                toggle-color="primary"
                :aria-label="$t('frontPage.sortMineAria')"
                @update:model-value="setMineSort"
              />
              <q-btn flat dense no-caps icon="tune" :label="$t('frontPage.edit')" @click="managerOpen = true" />
            </div>
          </div>
          <merged-feed
            :sources="effectiveSources"
            :sort="mineSort"
            :empty-message="mergedEmptyMessage"
          />
        </template>

        <div v-else-if="chainLoading" class="front-merged-loading" role="status" :aria-label="$t('frontPage.loadingFollowsAria')">
          <div v-for="i in 4" :key="i" class="front-merged-loading__card">
            <q-skeleton height="140px" square />
            <q-skeleton type="text" width="45%" />
            <q-skeleton type="text" width="90%" />
            <q-skeleton type="text" width="70%" />
          </div>
        </div>

        <div v-else class="front-empty home-card">
          <q-icon :name="emptyIsPeople ? 'group' : 'dynamic_feed'" size="30px" aria-hidden="true" />
          <h2 class="front-empty__title">{{ emptyIsPeople ? $t('frontPage.followPeople') : $t('frontPage.buildFront') }}</h2>
          <p v-if="emptyIsPeople" class="front-empty__text">
            {{ $t('frontPage.emptyPeopleText') }}
          </p>
          <p v-else class="front-empty__text">
            {{ $t('frontPage.emptyTopicsText') }}
          </p>
          <div v-if="!emptyIsPeople" class="front-suggest" role="group" :aria-label="$t('frontPage.suggestedTopicsAria')">
            <q-btn
              v-for="tag in suggestedTags"
              :key="tag"
              outline
              no-caps
              size="sm"
              icon="add"
              :label="'#' + tag"
              :aria-label="$t('frontPage.followTagAria', { tag })"
              @click="followTag(tag)"
            />
          </div>
          <p class="front-empty__hint">
            {{ emptyIsPeople ? $t('frontPage.lookingHintPeople') : $t('frontPage.lookingHintTopics') }}
          </p>
          <q-btn outline no-caps color="primary" icon="tune" :label="emptyIsPeople ? $t('frontPage.followPeople') : $t('frontPage.openFollowManager')" @click="managerOpen = true" />
        </div>
      </section>

      <section v-else class="front-feed" :aria-labelledby="'front-feed-heading'">
        <h2 id="front-feed-heading" class="sr-only">{{ $t('frontPage.hivePostsHeading', { tab: activeTabLabel }) }}</h2>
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
import { t } from 'src/i18n'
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
  { value: 'front', labelKey: 'frontPage.front', icon: 'dynamic_feed', sort: 'trending' },
  { value: 'mine', labelKey: 'frontPage.myTopics', icon: 'bookmark_border', sort: 'created' },
  { value: 'people', labelKey: 'frontPage.people', icon: 'group', sort: 'created' },
  { value: 'new', labelKey: 'frontPage.new', icon: 'schedule', sort: 'created' },
  { value: 'top', labelKey: 'frontPage.top', icon: 'payments', sort: 'payout' }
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
      'aria-label': t('frontPage.loadingFeedAria')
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
      browsePreset: null
    }
  },
  computed: {
    laneOptions () {
      return [
        { label: t('notifications.filter.all'), value: 'all' },
        { label: t('frontPage.people'), value: 'people' }
      ]
    },
    mineSortOptions () {
      return [
        { label: t('frontPage.new'), value: 'created' },
        { label: t('frontPage.top'), value: 'top' }
      ]
    },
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
      if (this.emptyIsPeople) return t('frontPage.emptyPeopleFeed')
      return t('frontPage.emptyTopicsFeed')
    },
    activeTab () {
      const value = String(this.$route.query.tab || this.readStoredTab() || 'front')
      return TABS.some(tab => tab.value === value) ? value : 'front'
    },
    activeTabLabel () {
      const tab = TABS.find(item => item.value === this.activeTab)
      return tab ? t(tab.labelKey) : t('frontPage.front')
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
      if (tab.value === 'mine' && this.topicCount) {
        return t('frontPage.myTopicsAria', { count: this.topicCount })
      }
      if (tab.value === 'people' && this.authorCount) {
        return t('frontPage.peopleAria', { count: this.authorCount })
      }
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
      const clean = normalizeFeedView(view, { defaultName: t('frontPage.sharedViewName') })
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
      const following = this.store.hasTag(tag)
      this.$q.notify({
        message: following
          ? t('frontPage.followingTag', { tag })
          : t('frontPage.unfollowedTag', { tag }),
        color: following ? 'positive' : 'grey-8',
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
        front: t('frontPage.metaTitleFront'),
        mine: t('frontPage.metaTitleMine'),
        people: t('frontPage.metaTitlePeople'),
        new: t('frontPage.metaTitleNew'),
        top: t('frontPage.metaTitleTop')
      }
      setPageMeta({
        title: titles[tab] || titles.front,
        description: t('frontPage.metaDescription'),
        url: '/front',
        rss: frontFeedPath('xml'),
        rssTitle: t('frontPage.feedTitle'),
        jsonFeed: frontFeedPath('json'),
        jsonFeedTitle: t('frontPage.feedTitle')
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
