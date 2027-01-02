<template>
  <q-card flat bordered class="home-card home-panel">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ header.eyebrow }}</div>
        <h2 class="home-panel__title">
          <q-avatar v-if="avatar" size="28px" class="home-panel__avatar" aria-hidden="true">
            <img :src="avatar" alt="" @error="avatarFailed = true">
          </q-avatar>
          <span>{{ header.heading }}</span>
        </h2>
      </div>
      <div class="home-panel__actions">
        <div v-if="showSort" class="home-sort" role="group" :aria-label="$t('homeTrendingPosts.postSortAria')">
          <button
            v-for="option in sortOptions"
            :key="option.value"
            type="button"
            class="home-sort__btn"
            :class="{ 'is-active': feed.sort === option.value }"
            :aria-pressed="feed.sort === option.value"
            :title="$t('homeTrendingPosts.showSortPosts', { sort: option.label.toLowerCase() })"
            @click="changeSort(option.value)"
          >
            <q-icon :name="option.icon" size="15px" aria-hidden="true" />
            <span>{{ option.label }}</span>
          </button>
        </div>
        <q-select
          v-if="showAccountSort"
          v-model="accountSort"
          :options="accountSortOptions"
          emit-value
          map-options
          dense
          outlined
          options-dense
          :label="$t('homeTrendingPosts.feedLabel')"
          :aria-label="$t('homeTrendingPosts.accountFeedAria')"
          class="home-sort__select"
        />
        <q-btn
          flat
          dense
          round
          icon="refresh"
          :aria-label="$t('homeTrendingPosts.refreshAria')"
          :title="$t('homeTrendingPosts.refreshAria')"
          :loading="refreshing"
          @click="refreshPosts"
        />
        <router-link :to="viewAllLink" class="home-panel__link home-panel__link--button">
          {{ $t('homeTrendingPosts.viewAll') }}
          <q-icon name="arrow_forward" size="14px" aria-hidden="true" />
        </router-link>
      </div>
    </q-card-section>

    <div v-if="staleAt" class="home-panel__notice">
      <data-notice
        variant="stale"
        :message="offline ? $t('homeTrendingPosts.offlineNotice') : $t('homeTrendingPosts.refreshFailedNotice')"
        :updated-at="updatedAt || staleAt"
        :action-label="$t('homeTrendingPosts.retry')"
        @action="loadPosts({ force: true })"
      />
    </div>

    <q-card-section v-if="needsLogin" class="home-panel__state">
      <q-icon name="lock_person" size="24px" aria-hidden="true" />
      <span>{{ loginMessage }}</span>
    </q-card-section>

    <q-card-section v-else-if="referenceError" class="home-panel__state">
      <q-icon name="error_outline" size="24px" color="orange" aria-hidden="true" />
      <span>{{ referenceError }}</span>
    </q-card-section>

    <q-card-section v-else-if="loading" class="home-panel__body">
      <div v-for="i in 5" :key="i" class="home-post-skeleton">
        <q-skeleton type="rect" width="58px" height="44px" />
        <div class="home-post-skeleton__body">
          <q-skeleton type="text" width="85%" />
          <q-skeleton type="text" width="45%" />
        </div>
      </div>
    </q-card-section>

    <q-card-section v-else-if="error" class="home-panel__state">
      <q-icon name="error_outline" size="24px" color="orange" aria-hidden="true" />
      <span>{{ error }}</span>
      <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('homeTrendingPosts.retry')" @click="loadPosts({ force: true })" />
    </q-card-section>

    <q-card-section v-else-if="visiblePosts.length === 0" class="home-panel__state">
      <q-icon :name="allPostsFiltered ? 'filter_alt_off' : 'article'" size="24px" aria-hidden="true" />
      <span>{{ allPostsFiltered ? $t('homeTrendingPosts.allFiltered') : emptyMessage }}</span>
      <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('homeTrendingPosts.refresh')" @click="loadPosts({ force: true })" />
    </q-card-section>

    <q-card-section v-else class="home-panel__body home-post-list">
      <div v-if="view === 'cards'" class="home-post-cards">
        <post-preview
          v-for="(post, index) in visiblePosts"
          :key="post.post_id || (post.author + '/' + post.permlink)"
          :post="post"
          style-type="cards"
          :priority="index === 0"
          :show-body="showBody"
        />
      </div>
      <template v-else>
        <home-post-row
          v-for="(post, index) in visiblePosts"
          :key="post.post_id || (post.author + '/' + post.permlink)"
          :post="post"
          :rank="view === 'list' ? index + 1 : 0"
          :compact="view === 'compact'"
          :show-body="showBody"
        />
      </template>
    </q-card-section>

    <q-card-section v-if="!needsLogin && !loading && !error && !referenceError" class="home-panel__footer">
      <span>{{ pollingLabel }}</span>
      <span v-if="updatedLabel">{{ $t('homeTrendingPosts.updated', { time: updatedLabel }) }}</span>
      <span v-else>&nbsp;</span>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.home-post-list {
  padding-top: 0.2rem;
  padding-bottom: 0.3rem;
}

.home-post-skeleton {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.65rem 0;
}

.home-post-skeleton__body {
  flex: 1;
}

.home-post-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  gap: var(--space-3);
}

/* The widget is already a panel; post tiles inside it must not draw a second
   card frame. The grid still separates them by space, and the list/cards
   setting keeps its meaning as a layout choice. */
.home-post-cards :deep(.post-card) {
  border-color: transparent;
  border-radius: 0;
  background: transparent;
}

.home-post-cards :deep(.post-card:hover) {
  border-color: transparent;
  box-shadow: none;
  transform: none;
}

.home-panel__avatar {
  flex: none;
  margin-right: 0.1rem;
}

.home-panel__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.home-sort__select {
  min-width: 150px;
}
</style>

<script>
import HomePostRow from 'components/HomePostRow.vue'
import PostPreview from 'components/PostPreview.vue'
import DataNotice from 'components/ui/DataNotice.vue'
import { RANKED_FEED_SORTS, fetchFeedPosts, parseFeedReference, resolveAccountFeed, resolvePostsFeed } from 'src/services/post/postFeed'
import { matchingIgnoredTag } from 'src/services/tagFilters'
import { ACCOUNT_FEED_SORTS, feedAvatar, feedHeader } from 'src/services/feed/feedReference'
import { fetchCommunity } from 'src/services/chain/chainData'
import { pollWhileVisible } from 'src/services/polling'
import { loadSnapshot, saveSnapshot } from 'src/services/snapshots'
import { getHomeSnapshot, snapshotFeed, whenHomeSnapshot } from 'src/services/home/homeSnapshot'
import moderation from 'src/mixins/moderation'
import dayjs from 'src/utils/dayjs'
import { t } from 'src/i18n'

const SNAPSHOT_PREFIX = 'home:posts:feed:'
const QUICK_SORTS = ['trending', 'created', 'hot']
const QUICK_ICONS = {
  trending: 'local_fire_department',
  created: 'fiber_new',
  hot: 'whatshot'
}
const SORT_OPTIONS = RANKED_FEED_SORTS
  .filter(option => QUICK_SORTS.includes(option.value))
  .map(option => ({ ...option, icon: QUICK_ICONS[option.value] }))

export default {
  name: 'homeTrendingPosts',
  mixins: [moderation],
  components: { HomePostRow, PostPreview, DataNotice },
  props: {
    // Guided source mode selected in the dashboard settings panel.
    sourceMode: { type: String, default: '' },
    // Initial global sort: trending | created | hot.
    source: { type: String, default: 'trending' },
    // Restrict to one community/tag ('' = the whole network).
    tag: { type: String, default: '' },
    // An exact Hive listing path: /@ausbitbank/feed, /c/hive-dev, /shorts/threads.
    reference: { type: String, default: '' },
    // Account feed mode: browse one account's blog, posts, feed, replies or comments.
    account: { type: String, default: '' },
    // Account feed type when `account` is set.
    feedSort: { type: String, default: 'blog' },
    // Number of posts to show.
    limit: { type: Number, default: 6 },
    // Show the Trending/New/Hot switcher. A reference hides it because the
    // path already names the filter.
    showSortToggle: { type: Boolean, default: true },
    // list | compact | cards
    view: { type: String, default: 'list', validator: value => ['list', 'compact', 'cards'].includes(value) },
    // Show a read-in-place body excerpt (comments and short posts).
    showBody: { type: Boolean, default: false },
    // Optional refresh interval in seconds (0 = off).
    pollSeconds: { type: Number, default: 0 }
  },
  data () {
    return {
      sort: 'trending',
      accountSort: this.feedSort,
      posts: [],
      loading: true,
      refreshing: false,
      error: '',
      staleAt: null,
      community: null,
      avatarFailed: false,
      updatedAt: 0,
      nowTick: Date.now(),
      poller: null,
      clockTimer: null,
      requestToken: 0,
      communityToken: 0
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || null
    },
    offline () {
      return this.$online ? !this.$online.online : (typeof navigator !== 'undefined' && navigator.onLine === false)
    },
    referenceError () {
      const raw = String(this.reference || '').trim()
      if (!raw) {
        return this.sourceMode === 'reference'
          ? t('homeTrendingPosts.referenceRequired')
          : ''
      }
      const source = QUICK_SORTS.includes(this.source) ? this.sort : this.source
      if (parseFeedReference(raw, { sort: source })) return ''
      return t('homeTrendingPosts.invalidReference')
    },
    feed () {
      if (this.referenceError) {
        return {
          kind: 'invalid',
          method: 'ranked',
          sort: 'trending',
          tag: '',
          key: 'invalid:' + String(this.reference || '').trim(),
          eyebrow: t('homeTrendingPosts.feedPathEyebrow'),
          heading: t('homeTrendingPosts.invalidFeedHeading'),
          link: '/browse',
          linkLabel: t('homeTrendingPosts.browseLinkLabel'),
          sortable: false
        }
      }
      if (this.isAccountFeed) {
        return resolveAccountFeed(
          { reference: this.reference, account: this.account, sort: this.accountSort },
          { loggedInUser: this.loggedInUser || '' }
        )
      }
      return resolvePostsFeed(
        { reference: this.reference, source: this.feedSource, tag: this.tag },
        { loggedInUser: this.loggedInUser || '' }
      )
    },
    feedSource () {
      // Quick-sort sources follow the in-card switcher; an explicit mode such
      // as "My communities" is not a sort and must survive it.
      return QUICK_SORTS.includes(this.source) ? this.sort : this.source
    },
    isAccountFeed () {
      // An explicit account mode can start empty and fall back to the signed-in
      // account. A guest with no account still stays in account mode and asks
      // them to sign in instead of silently showing the network feed.
      const name = String(this.account || '').trim()
      if (name) return true
      return this.sourceMode === 'account'
    },
    needsLogin () {
      return Boolean(this.feed?.requiresAccount) && !this.loggedInUser
    },
    loginMessage () {
      if (this.feed?.kind === 'account' || this.sourceMode === 'account') {
        return t('homeTrendingPosts.loginMessageAccount')
      }
      return t('homeTrendingPosts.loginMessageCommunities')
    },
    emptyMessage () {
      return this.feed?.kind === 'communities'
        ? t('homeTrendingPosts.emptyCommunities')
        : t('homeTrendingPosts.emptyNoPosts')
    },
    visiblePosts () {
      if (!this.moderationIgnoredTags.length) return this.posts
      return this.posts.filter(post => !matchingIgnoredTag(post, this.moderationIgnoredTags))
    },
    allPostsFiltered () {
      return this.posts.length > 0 && this.visiblePosts.length === 0
    },
    showAccountSort () {
      return this.isAccountFeed && !String(this.reference || '').trim()
    },
    accountSortOptions () {
      return ACCOUNT_FEED_SORTS
    },
    feedKey () {
      // The merged community feed depends on the signed-in account, not on the
      // feed path alone.
      return this.feed.key + ':' + this.limit + (this.feed.requiresAccount ? ':' + this.loggedInUser : '')
    },
    communityKey () {
      return this.feed?.kind === 'community' ? this.feed.community : ''
    },
    header () {
      return feedHeader(this.feed, this.community)
    },
    avatar () {
      return this.avatarFailed ? '' : feedAvatar(this.feed)
    },
    pollingLabel () {
      const seconds = Number(this.pollSeconds)
      return seconds > 0 ? t('homeTrendingPosts.refreshesEvery', { seconds }) : t('homeTrendingPosts.manualRefresh')
    },
    updatedLabel () {
      if (!this.updatedAt) return ''
      return dayjs.utc(this.updatedAt).from(dayjs.utc(this.nowTick))
    },
    showSort () {
      return Boolean(this.showSortToggle && !this.isAccountFeed && !String(this.reference || '').trim() && this.feed.sortable)
    },
    sortOptions () {
      return SORT_OPTIONS
    },
    viewAllLink () {
      if (this.feed?.kind === 'communities' && this.loggedInUser) {
        return '/@' + this.loggedInUser + '/communities'
      }
      return this.feed.link
    }
  },
  created () {
    if (QUICK_SORTS.includes(this.source)) this.sort = this.source
    if (this.applySnapshot()) return
    whenHomeSnapshot({ timeoutMs: 400 }).then(snapshot => {
      if (!this.posts.length) this.applySnapshot(snapshot)
    })
  },
  watch: {
    source (value) {
      if (QUICK_SORTS.includes(value)) this.sort = value
    },
    feedSort (value) {
      this.accountSort = value
    },
    feedKey () {
      // Do not show the previous feed's rows under the new heading while the
      // first page loads.
      this.posts = []
      this.updatedAt = 0
      this.staleAt = null
      this.applySnapshot()
      this.loadPosts()
    },
    communityKey () {
      this.loadCommunity()
    },
    pollSeconds () {
      this.restartPolling()
      if (Number(this.pollSeconds) > 0) this.refreshPosts()
    }
  },
  mounted () {
    this.loadCommunity()
    this.loadPosts()
    this.restartPolling()
    this.startClock()
  },
  beforeUnmount () {
    this.requestToken += 1
    this.communityToken += 1
    this.stopPolling()
    this.stopClock()
  },
  methods: {
    applySnapshot (snapshot = getHomeSnapshot()) {
      if (this.needsLogin || this.referenceError) return false
      const feed = snapshotFeed(this.feed?.key)
      if (!snapshot || !feed?.posts?.length) return false
      this.posts = feed.posts.slice(0, this.limit)
      this.updatedAt = snapshot.generatedAt
      this.nowTick = snapshot.generatedAt
      this.loading = false
      return true
    },
    restartPolling () {
      this.stopPolling()
      const seconds = Number(this.pollSeconds)
      if (!seconds || seconds < 5) return
      this.poller = pollWhileVisible(() => this.loadPosts({ force: true }), seconds * 1000, { immediate: false })
      this.poller.start()
    },
    stopPolling () {
      if (this.poller) {
        this.poller.stop()
        this.poller = null
      }
    },
    startClock () {
      this.stopClock()
      this.clockTimer = setInterval(() => {
        this.nowTick = Date.now()
      }, 30000)
    },
    stopClock () {
      if (this.clockTimer) {
        clearInterval(this.clockTimer)
        this.clockTimer = null
      }
    },
    changeSort (value) {
      if (value === this.sort) return
      this.sort = value
    },
    snapshotKey () {
      return SNAPSHOT_PREFIX + this.feed.key + ':' + this.limit +
        (this.feed.requiresAccount ? ':' + this.loggedInUser : '')
    },
    async loadCommunity () {
      const token = ++this.communityToken
      this.community = null
      this.avatarFailed = false
      const name = this.feed?.kind === 'community' ? this.feed.community : ''
      if (!name) return
      try {
        const info = await fetchCommunity(name)
        if (token !== this.communityToken) return
        this.community = info || null
      } catch {
        // The #hive-xxxxx heading is a useful fallback; metadata is optional.
      }
    },
    refreshPosts () {
      return this.loadPosts({ force: true })
    },
    async loadPosts ({ force = false } = {}) {
      if (this.needsLogin || this.referenceError) {
        this.posts = []
        this.loading = false
        this.refreshing = false
        this.error = ''
        this.staleAt = null
        return
      }
      const token = ++this.requestToken
      this.error = ''
      if (this.posts.length) this.refreshing = true
      else this.loading = true
      try {
        const posts = await fetchFeedPosts(this.feed, {
          limit: this.limit,
          observer: this.loggedInUser || '',
          force
        })
        if (token !== this.requestToken) return
        this.posts = posts
        this.staleAt = null
        this.updatedAt = Date.now()
        this.nowTick = this.updatedAt
        saveSnapshot(this.snapshotKey(), { posts: this.posts })
      } catch (error) {
        if (token !== this.requestToken) return
        console.error('Failed to load home posts', error)
        if (this.posts.length) {
          this.staleAt = Date.now()
        } else if (!this.restoreSnapshot()) {
          this.error = t('homeTrendingPosts.loadError')
        }
      } finally {
        if (token === this.requestToken) {
          this.loading = false
          this.refreshing = false
        }
      }
    },
    restoreSnapshot () {
      const snapshot = loadSnapshot(this.snapshotKey())
      const posts = snapshot?.data?.posts
      if (!Array.isArray(posts) || !posts.length) return false
      this.posts = posts
      this.updatedAt = snapshot.savedAt
      this.staleAt = snapshot.savedAt
      this.error = ''
      return true
    }
  }
}
</script>
