<template>
  <div class="merged-feed" @click.capture="onPostLinkClick">
    <div class="merged-feed__toolbar">
      <span class="merged-feed__summary">
        {{ $t('mergedFeed.mergedFrom', { count: sources.length }) }}
        <span
          v-if="seenCount"
          class="merged-feed__seen"
          :title="seenCount === posts.length ? $t('mergedFeed.allSeenTitle') : $t('mergedFeed.seenTitle', { count: seenCount })"
        >· {{ seenCount === posts.length ? $t('mergedFeed.allSeen') : $t('mergedFeed.seenCount', { count: seenCount }) }}</span>
      </span>
      <div class="merged-feed__actions">
        <q-toggle
          v-model="hideSeen"
          dense
          color="primary"
          :label="$t('mergedFeed.hideSeen')"
          :aria-label="$t('mergedFeed.hideSeenAria')"
        />
        <q-btn-toggle
          v-model="styleType"
          :options="styleOptions"
          dense
          no-caps
          outline
          toggle-color="primary"
          :aria-label="$t('mergedFeed.layoutAria')"
        />
        <q-btn flat dense round icon="refresh" :aria-label="$t('mergedFeed.refreshAria')" :title="$t('mergedFeed.refreshTitle')" @click="load(false)" />
      </div>
    </div>

    <data-notice
      v-if="failedLabel"
      variant="stale"
      :message="$t('mergedFeed.someSourcesFailed', { sources: failedLabel })"
      :action-label="$t('mergedFeed.retry')"
      @action="load(false)"
    />

    <div v-if="loading && !posts.length" class="merged-feed__grid merged-feed__grid--cards" role="status" :aria-label="$t('mergedFeed.loadingAria')">
      <q-card v-for="i in 6" :key="i" flat bordered class="merged-feed__skeleton">
        <q-skeleton height="160px" square />
        <q-card-section>
          <q-skeleton type="text" width="45%" />
          <q-skeleton type="text" width="90%" />
          <q-skeleton type="text" width="70%" />
        </q-card-section>
      </q-card>
    </div>

    <div v-else-if="error && !posts.length" class="merged-feed__state">
      <q-icon name="error_outline" size="2.4em" color="orange" aria-hidden="true" />
      <p>{{ error }}</p>
      <q-btn outline no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="load(false)" />
    </div>

    <div v-else-if="!posts.length" class="merged-feed__state">
      <q-icon name="dynamic_feed" size="2.4em" aria-hidden="true" />
      <p>{{ emptyMessage || $t('mergedFeed.emptyMessage') }}</p>
      <q-btn outline no-caps color="primary" icon="refresh" :label="$t('mergedFeed.checkAgain')" @click="load(false)" />
    </div>

    <div v-else-if="!visiblePosts.length" class="merged-feed__state">
      <q-icon name="check_circle_outline" size="2.4em" aria-hidden="true" />
      <p>{{ $t('mergedFeed.caughtUp') }}</p>
      <q-btn outline no-caps color="primary" icon="visibility" :label="$t('mergedFeed.showSeenPosts')" @click="hideSeen = false" />
    </div>

    <div v-else class="merged-feed__grid" :class="'merged-feed__grid--' + styleType">
      <post-preview
        v-for="(post, index) in visiblePosts"
        :key="postKey(post)"
        :post="post"
        :style-type="styleType"
        moderation-surface="feed"
        :priority="index === 0"
      />
    </div>

    <infinite-scroll
      :can-load="hasMore"
      :disabled="Boolean(error)"
      :loading="loadingMore"
      @load="load(true)"
    >
      <template #done>
        <div class="merged-feed__end">
          <q-icon name="check_circle" size="16px" aria-hidden="true" /> {{ $t('mergedFeed.endCaughtUp') }}
        </div>
      </template>
    </infinite-scroll>
  </div>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import {
  createMergeState,
  loadMergedPosts,
  mergeSourceLabel
} from 'src/services/mergedFeed'
import {
  emptyLocalSeen,
  markPostSeenInBrowser,
  readBrowserSeen,
  seenKeyFromHref,
  seenKeySet,
  seenPostKey,
  subscribeLocalSeen
} from 'src/services/localSeen'
import DataNotice from 'components/ui/DataNotice.vue'
import InfiniteScroll from 'components/ui/InfiniteScroll.vue'

export default {
  name: 'MergedFeed',
  components: {
    DataNotice,
    InfiniteScroll,
    postPreview: defineAsyncComponent(() => import('components/PostPreview.vue'))
  },
  props: {
    sources: { type: Array, default: () => [] },
    sort: { type: String, default: 'created' },
    limit: { type: Number, default: 20 },
    emptyMessage: { type: String, default: '' }
  },
  data () {
    return {
      posts: [],
      state: createMergeState(),
      loading: false,
      loadingMore: false,
      error: '',
      failed: [],
      exhausted: false,
      seenState: emptyLocalSeen(),
      seenUnsubscribe: null,
      hideSeen: false,
      loadRequestId: 0,
      styleType: 'list'
    }
  },
  computed: {
    styleOptions () {
      return [
        { label: this.$t('mergedFeed.styleList'), value: 'list', icon: 'view_list' },
        { label: this.$t('mergedFeed.styleCards'), value: 'cards', icon: 'grid_view' }
      ]
    },
    hasMore () {
      return !this.exhausted
    },
    failedLabel () {
      return this.failed.map(item => mergeSourceLabel(item.source)).filter(Boolean).join(', ')
    },
    seenKeys () {
      return seenKeySet(this.seenState)
    },
    seenCount () {
      if (!this.posts.length || !this.seenKeys.size) return 0
      let count = 0
      for (const post of this.posts) {
        const key = seenPostKey(post)
        if (key && this.seenKeys.has(key)) count++
      }
      return count
    },
    visiblePosts () {
      if (!this.hideSeen) return this.posts
      if (!this.seenKeys.size) return this.posts
      return this.posts.filter(post => {
        const key = seenPostKey(post)
        return !key || !this.seenKeys.has(key)
      })
    },
    sourcesKey () {
      return this.sources.map(source => (source?.type || '') + ':' + (source?.value || '')).join('|')
    }
  },
  watch: {
    sourcesKey (next, previous) {
      if (next === previous) return
      this.reset()
    },
    sort () {
      this.reset()
    }
  },
  created () {
    this.refreshSeen()
    this.seenUnsubscribe = subscribeLocalSeen(() => this.refreshSeen())
  },
  mounted () {
    this.load(false)
  },
  beforeUnmount () {
    if (this.seenUnsubscribe) this.seenUnsubscribe()
  },
  methods: {
    postKey (post) {
      return (post?.author || '') + '/' + (post?.permlink || '')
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
    reset () {
      this.loadRequestId += 1
      this.posts = []
      this.state = createMergeState()
      this.exhausted = false
      this.failed = []
      this.error = ''
      this.loading = false
      this.loadingMore = false
      this.load(false)
    },
    async load (append = false) {
      if (append) {
        if (this.loading || this.loadingMore || this.exhausted) return
      } else if (this.loading) {
        return
      }
      if (!this.sources.length) {
        this.posts = []
        this.state = createMergeState()
        this.exhausted = true
        this.failed = []
        this.error = ''
        this.loading = false
        this.loadingMore = false
        return
      }
      const request = ++this.loadRequestId
      if (append) this.loadingMore = true
      else this.loading = true
      this.error = ''
      try {
        const result = await loadMergedPosts({
          sources: this.sources,
          sort: this.sort,
          limit: this.limit,
          state: append ? this.state : createMergeState()
        })
        if (request !== this.loadRequestId) return
        if (append) {
          const seen = new Set(this.posts.map(post => this.postKey(post)))
          this.posts = this.posts.concat(result.posts.filter(post => !seen.has(this.postKey(post))))
        } else {
          this.posts = result.posts
        }
        this.state = result.state
        this.failed = result.failed
        this.exhausted = result.exhausted
        if (result.failed.length && !result.posts.length) {
          this.error = this.$t('mergedFeed.loadFailedCheckConnection')
        }
      } catch (error) {
        if (request !== this.loadRequestId) return
        this.error = error?.message || this.$t('mergedFeed.loadFailed')
      } finally {
        if (request === this.loadRequestId) {
          this.loading = false
          this.loadingMore = false
        }
      }
    }
  }
}
</script>

<style scoped>
.merged-feed {
  min-width: 0;
}

.merged-feed__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.merged-feed__summary {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.merged-feed__seen {
  color: var(--c-link-hover);
}

.merged-feed__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.merged-feed__grid {
  width: 100%;
  min-width: 0;
}

.merged-feed__grid--cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr));
  align-items: stretch;
  gap: var(--space-3);
}

.merged-feed__grid--list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.merged-feed__skeleton {
  overflow: hidden;
}

.merged-feed__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  text-align: center;
  color: var(--c-text-muted);
}

.merged-feed__state p {
  margin: 0;
}

.merged-feed__end {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  margin-top: var(--space-3);
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}
</style>
