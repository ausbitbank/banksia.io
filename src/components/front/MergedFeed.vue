<template>
  <div class="merged-feed">
    <div class="merged-feed__toolbar">
      <span class="merged-feed__summary">
        Merged from {{ sources.length }} {{ sources.length === 1 ? 'topic' : 'topics' }}
      </span>
      <div class="merged-feed__actions">
        <q-btn-toggle
          v-model="styleType"
          :options="styleOptions"
          dense
          no-caps
          outline
          toggle-color="primary"
          aria-label="Merged feed layout"
        />
        <q-btn flat dense round icon="refresh" aria-label="Refresh merged feed" title="Refresh" @click="load(false)" />
      </div>
    </div>

    <data-notice
      v-if="failedLabel"
      variant="stale"
      :message="'Some topics could not load: ' + failedLabel + '.'"
      action-label="Retry"
      @action="load(false)"
    />

    <div v-if="loading && !posts.length" class="merged-feed__grid merged-feed__grid--cards" role="status" aria-label="Loading your topics">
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
      <q-btn outline no-caps color="primary" icon="refresh" label="Try again" @click="load(false)" />
    </div>

    <div v-else-if="!posts.length" class="merged-feed__state">
      <q-icon name="dynamic_feed" size="2.4em" aria-hidden="true" />
      <p>No posts in your topics right now.</p>
      <q-btn outline no-caps color="primary" icon="refresh" label="Check again" @click="load(false)" />
    </div>

    <div v-else class="merged-feed__grid" :class="'merged-feed__grid--' + styleType">
      <post-preview
        v-for="(post, index) in posts"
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
          <q-icon name="check_circle" size="16px" aria-hidden="true" /> You're all caught up.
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
    limit: { type: Number, default: 20 }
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
      styleType: 'list',
      styleOptions: [
        { label: 'List', value: 'list', icon: 'view_list' },
        { label: 'Cards', value: 'cards', icon: 'grid_view' }
      ]
    }
  },
  computed: {
    hasMore () {
      return !this.exhausted
    },
    failedLabel () {
      return this.failed.map(item => mergeSourceLabel(item.source)).filter(Boolean).join(', ')
    }
  },
  watch: {
    sources: {
      deep: true,
      handler () {
        this.reset()
      }
    },
    sort () {
      this.reset()
    }
  },
  mounted () {
    this.load(false)
  },
  methods: {
    postKey (post) {
      return (post?.author || '') + '/' + (post?.permlink || '')
    },
    reset () {
      this.posts = []
      this.state = createMergeState()
      this.exhausted = false
      this.failed = []
      this.error = ''
      this.load(false)
    },
    async load (append = false) {
      if (this.loading || this.loadingMore) return
      if (append && this.exhausted) return
      if (!this.sources.length) {
        this.posts = []
        this.exhausted = true
        return
      }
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
          this.error = 'Could not load your topics. Check your connection and try again.'
        }
      } catch (error) {
        this.error = error?.message || 'Could not load your topics.'
      } finally {
        this.loading = false
        this.loadingMore = false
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
