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
          :aria-label="tab.value === 'mine' && topicCount ? 'My topics, ' + topicCount + ' follows' : undefined"
          @click="selectTab(tab.value)"
        >
          <q-icon :name="tab.icon" size="16px" aria-hidden="true" />
          {{ tab.label }}
          <span v-if="tab.value === 'mine' && topicCount" class="front-tab__badge" aria-hidden="true">{{ topicCount }}</span>
        </button>
      </nav>

      <section v-if="activeTab === 'mine'" class="front-mine" aria-labelledby="front-mine-title">
        <h2 id="front-mine-title" class="sr-only">My topics</h2>
        <template v-if="topicCount">
          <div class="front-following">
            <span>
              Following <strong>{{ topicCount }}</strong>
              {{ topicCount === 1 ? 'topic' : 'topics' }}
              <span class="front-following__note">
                ({{ store.count }} in this browser<span v-if="chainSources.length">, {{ chainSources.length }} on Hive</span>)
              </span>
            </span>
            <div class="front-following__actions">
              <q-btn-toggle
                :model-value="mineSort"
                :options="mineSortOptions"
                dense
                no-caps
                outline
                toggle-color="primary"
                aria-label="Sort my topics"
                @update:model-value="setMineSort"
              />
              <q-btn flat dense no-caps icon="tune" label="Edit" @click="managerOpen = true" />
            </div>
          </div>
          <merged-feed :key="sourcesKey" :sources="allSources" :sort="mineSort" />
        </template>

        <div v-else class="front-empty home-card">
          <q-icon name="dynamic_feed" size="30px" aria-hidden="true" />
          <h2 class="front-empty__title">Build your front page</h2>
          <p class="front-empty__text">
            Follow a few tags or communities to merge them into one feed. Follows stay in this
            browser: no account, no keys and nothing published to Hive.
          </p>
          <div class="front-suggest" role="group" aria-label="Suggested topics">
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
            Looking for a community? Open the follow manager and paste its <code>hive-123456</code> id.
          </p>
          <q-btn outline no-caps color="primary" icon="tune" label="Open follow manager" @click="managerOpen = true" />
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
        />
      </section>
    </div>

    <follow-manager v-model="managerOpen" :account-community-count="chainSources.length" />
  </q-page>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { useLocalSubscriptionsStore } from 'src/stores/localSubscriptions'
import { fetchAccountSubscriptions } from 'src/services/chain/chainData'
import { mergeFollowSources } from 'src/services/mergedFeed'
import { frontFeedPath } from 'src/services/feed/feedUrls'
import browseContainer from 'components/BrowseContainer.vue'
import FollowManager from 'components/front/FollowManager.vue'

const FRONT_TAB_STORAGE_KEY = 'banksia:front-tab'
const TABS = [
  { value: 'front', label: 'Front', icon: 'dynamic_feed', sort: 'trending' },
  { value: 'mine', label: 'My topics', icon: 'bookmark_border', sort: 'created' },
  { value: 'new', label: 'New', icon: 'schedule', sort: 'created' },
  { value: 'top', label: 'Top', icon: 'payments', sort: 'payout' }
]

const SUGGESTED_TAGS = ['hive', 'photography', 'art', 'writing', 'gaming', 'music', 'travel', 'food', 'technology', 'nature']

export default {
  name: 'FrontPage',
  components: {
    browseContainer,
    FollowManager,
    mergedFeed: defineAsyncComponent(() => import('components/front/MergedFeed.vue'))
  },
  data () {
    return {
      tabs: TABS,
      suggestedTags: SUGGESTED_TAGS,
      managerOpen: false,
      chainCommunities: [],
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
    allSources () {
      return mergeFollowSources({ local: this.store.sources, chain: this.chainSources })
    },
    topicCount () {
      return this.allSources.length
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
    sourcesKey () {
      return this.allSources.map(source => source.type + ':' + source.value).join('|')
    }
  },
  watch: {
    viewer: {
      immediate: true,
      handler (value) {
        this.loadChainCommunities(value)
      }
    },
    '$route.query.tab' (value) {
      if (TABS.some(tab => tab.value === value)) this.rememberTab(value)
      this.updatePageMeta()
    }
  },
  created () {
    this.store.load()
    const queryTab = String(this.$route.query.tab || '')
    if (TABS.some(tab => tab.value === queryTab)) this.rememberTab(queryTab)
  },
  mounted () {
    this.updatePageMeta()
  },
  methods: {
    selectTab (value) {
      if (value === this.activeTab) return
      this.rememberTab(value)
      const query = { ...this.$route.query, tab: value }
      if (value !== 'mine') delete query.sort
      this.$router.replace({ path: '/front', query })
    },
    setMineSort (value) {
      this.$router.replace({ path: '/front', query: { ...this.$route.query, tab: 'mine', sort: value } })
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
      if (!account) {
        this.chainCommunities = []
        return
      }
      try {
        const rows = await fetchAccountSubscriptions(account)
        this.chainCommunities = (Array.isArray(rows) ? rows : [])
          .map(row => row?.name)
          .filter(Boolean)
      } catch {
        this.chainCommunities = []
      }
    },
    updatePageMeta () {
      const tab = this.activeTab
      const titles = {
        front: 'Front page — Hive posts, tags and communities — banksia.io',
        mine: 'My topics — Hive front page — banksia.io',
        new: 'New Hive posts — banksia.io',
        top: 'Top Hive posts — banksia.io'
      }
      setPageMeta({
        title: titles[tab] || titles.front,
        description: 'A single front page for Hive: every public post, plus the tags and communities you follow in this browser. Read without an account.',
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
