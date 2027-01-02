<template>
  <section id="comments" class="comments" aria-labelledby="comments-heading">
    <header class="comments__header">
      <div class="comments__heading">
        <h2 id="comments-heading" class="comments__title">{{ $t('comments.title') }}</h2>
        <span class="comments__count">{{ count }}</span>
      </div>

      <div v-if="started && !loading && !error" class="comments__controls">
        <q-btn
          v-if="loggedInUser"
          flat
          dense
          no-caps
          icon="edit"
          :label="$q.screen.gt.xs ? $t('comments.writeComment') : ''"
          :aria-label="$t('comments.writeComment')"
          @click="composerOpen = true"
        />
        <q-btn flat dense round icon="refresh" :aria-label="$t('comments.refreshComments')" :title="$t('comments.refreshComments')" :loading="refreshing" @click="fetchComments" />
        <q-btn
          v-if="threadKeys.length"
          flat
          dense
          round
          :icon="allCollapsed ? 'expand_more' : 'expand_less'"
          :aria-label="allCollapsed ? $t('comments.expandAll') : $t('comments.collapseAll')"
          :title="allCollapsed ? $t('comments.expandAll') : $t('comments.collapseAll')"
          @click="toggleAllThreads"
        />
        <q-select
          v-model="sort"
          :options="sortOptions"
          dense
          options-dense
          borderless
          emit-value
          map-options
          class="comments__sort"
          :aria-label="$t('comments.sortAria')"
        />
        <q-btn flat dense round icon="tune" :aria-label="$t('comments.filters')" :title="$t('comments.filters')">
          <q-popup-proxy>
            <q-card class="comments__filter-card">
              <q-card-section>
                <div class="comments__filter-title">{{ $t('comments.filters') }}</div>
                <q-checkbox v-model="showFiltered" :label="$t('comments.showFiltered')" dense />
              </q-card-section>
            </q-card>
          </q-popup-proxy>
        </q-btn>
      </div>
    </header>

    <div v-if="!started" class="comments__intro">
      <q-icon name="forum" size="28px" class="comments__intro-icon" aria-hidden="true" />
      <p class="comments__intro-text">
          {{ count > 0 ? $t('comments.repliesSoFar', { count }) : $t('comments.noCommentsStart') }}
      </p>
      <div class="comments__intro-actions">
        <q-btn
          v-if="count > 0"
          unelevated
          no-caps
          color="primary"
          icon="forum"
          :label="$t('comments.loadComments')"
          @click="start"
        />
        <q-btn
          v-if="loggedInUser"
          outline
          no-caps
          color="primary"
          icon="edit"
          :label="count > 0 ? $t('comments.writeComment') : $t('comments.writeFirstComment')"
          @click="composerOpen = true"
        />
        <q-btn
          v-else
          outline
          no-caps
          color="primary"
          icon="login"
          :label="$t('comments.signInToComment')"
          @click="openSignIn"
        />
      </div>
    </div>

    <div role="status" v-else-if="loading" class="comments__loading" :aria-label="$t('comments.loadingComments')">
      <div v-for="i in 3" :key="i" class="comments__skeleton">
        <q-skeleton type="circle" size="26px" />
        <div class="comments__skeleton-lines">
          <q-skeleton type="text" width="28%" />
          <q-skeleton type="text" />
          <q-skeleton type="text" width="72%" />
        </div>
      </div>
    </div>

    <div v-else-if="error" class="comments__state comments__state--error">
      <q-icon name="error_outline" size="28px" color="orange" aria-hidden="true" />
      <p>{{ error }}</p>
      <q-btn outline no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="fetchComments" />
    </div>

    <template v-else>
      <div v-if="visibleComments.length === 0" class="comments__state">
        <p>{{ count > 0 ? $t('comments.noMatchFilters') : $t('comments.noCommentsYet') }}</p>
      </div>

      <infinite-scroll
        v-else
        :can-load="hasMore"
        :loading="paging"
        :offset="300"
        @load="loadMore"
      >
        <div class="comments__list">
          <comment
            v-for="item in visibleComments"
            :key="item.key"
            :comment="item.comment"
            :depth="item.depth"
            :force-show="showFiltered"
            :collapsed="item.collapsed"
            :hidden-replies="item.hiddenReplies"
            @toggle-collapse="toggleCollapsed(item.key)"
            @posted="onCommentPosted"
          />
        </div>
      </infinite-scroll>

      <div v-if="visibleComments.length" class="comments__footer">
        <span class="comments__progress">
          {{ $t('comments.showing', { visible: visibleComments.length, total: totalComments }) }}
        </span>
        <q-btn
          v-if="!hasMore && totalComments > pageSize"
          flat
          no-caps
          color="primary"
          icon="vertical_align_top"
          :label="$t('comments.backToPost')"
          @click="backToPost"
        />
      </div>
    </template>

    <q-dialog v-model="composerOpen" aria-labelledby="comment-composer-title">
      <q-card class="comments__composer">
        <h2 id="comment-composer-title" class="sr-only">{{ $t('comments.writeComment') }}</h2>
        <comment-form
          :heading="$t('comments.writeComment')"
          :context="$t('comments.commentingOn', { author })"
          :submit-label="$t('comments.submitLabel')"
          :parent-author="author"
          :parent-permlink="permlink"
          @cancel="composerOpen = false"
          @posted="onCommentPosted"
        />
      </q-card>
    </q-dialog>
  </section>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { t } from 'src/i18n'
import { openLogin } from 'src/utils/openLogin'
import comment from 'components/Comment.vue'
import {
  COMMENT_SORT_OPTIONS,
  countDiscussion,
  discussionVisibility,
  flattenDiscussion
} from 'src/services/comments'

const PAGE_SIZE = 30

export default {
  name: 'comments',
  components: {
    comment,
    commentForm: defineAsyncComponent(() => import('components/CommentForm.vue')),
    infiniteScroll: defineAsyncComponent(() => import('components/ui/InfiniteScroll.vue'))
  },
  props: {
    author: { type: String, required: true },
    permlink: { type: String, required: true },
    commentCount: { type: Number, default: 0 },
    refreshToken: { type: Number, default: 0 }
  },
  data () {
    return {
      discussion: null,
      started: false,
      loading: false,
      error: '',
      sort: 'best',
      showFiltered: false,
      collapsedKeys: [],
      visibleCount: PAGE_SIZE,
      pageSize: PAGE_SIZE,
      paging: false,
      composerOpen: false,
      refreshing: false,
      refreshTimer: null,
      sortOptions: COMMENT_SORT_OPTIONS
    }
  },
  computed: {
    rootKey () {
      return this.author + '/' + this.permlink
    },
    loggedInUser () {
      return this.$hiveStore.user.username || null
    },
    totalComments () {
      return countDiscussion(this.discussion, this.rootKey)
    },
    count () {
      if (this.started && this.discussion) return this.totalComments
      return Number(this.commentCount) || 0
    },
    flatComments () {
      if (!this.discussion) return []
      return flattenDiscussion(this.discussion, this.rootKey, {
        sort: this.sort,
        showFiltered: this.showFiltered
      })
    },
    visibleDiscussion () {
      return discussionVisibility(this.flatComments, this.collapsedKeys)
    },
    visibleComments () {
      return this.visibleDiscussion.slice(0, this.visibleCount)
    },
    hasMore () {
      return this.visibleCount < this.visibleDiscussion.length
    },
    threadKeys () {
      return this.flatComments.filter(item => item.hasReplies).map(item => item.key)
    },
    allCollapsed () {
      return this.threadKeys.length > 0 && this.threadKeys.every(key => this.collapsedKeys.includes(key))
    }
  },
  watch: {
    sort () {
      this.visibleCount = PAGE_SIZE
    },
    showFiltered () {
      this.visibleCount = PAGE_SIZE
    },
    refreshToken () {
      this.started = true
      this.fetchComments()
    }
  },
  mounted () {
    if (window.location.hash === '#comments') this.start()
  },
  beforeUnmount () {
    clearTimeout(this.refreshTimer)
  },
  methods: {
    openSignIn () {
      openLogin()
    },
    start () {
      if (this.started) return
      this.started = true
      this.fetchComments()
    },
    async fetchComments () {
      const hasDiscussion = Boolean(this.discussion)
      this.error = ''
      if (hasDiscussion) {
        this.refreshing = true
      } else {
        this.loading = true
      }

      const params = { author: this.author, permlink: this.permlink }
      if (this.loggedInUser) params.observer = this.loggedInUser

      try {
        this.discussion = await this.$hive.api.callAsync('bridge.get_discussion', params)
        if (!hasDiscussion) this.visibleCount = PAGE_SIZE
      } catch (error) {
        console.error('Failed to load comments', error)
        if (hasDiscussion) {
          this.$q.notify({ type: 'negative', message: t('comments.refreshFailed') })
        } else {
          this.error = t('comments.loadFailed')
        }
      } finally {
        this.loading = false
        this.refreshing = false
      }
    },
    onCommentPosted () {
      this.composerOpen = false
      this.scheduleRefresh()
    },
    scheduleRefresh () {
      clearTimeout(this.refreshTimer)
      this.refreshTimer = setTimeout(() => {
        this.started = true
        this.fetchComments()
      }, 4500)
    },
    loadMore () {
      // The next page is already in memory, so flag the request for one tick.
      // This gives the infinite scroller a completion signal while keeping the
      // pagination trivially synchronous.
      this.paging = true
      this.visibleCount += PAGE_SIZE
      this.$nextTick(() => { this.paging = false })
    },
    toggleCollapsed (key) {
      if (!key) return
      if (this.collapsedKeys.includes(key)) {
        this.collapsedKeys = this.collapsedKeys.filter(item => item !== key)
      } else {
        this.collapsedKeys = [...this.collapsedKeys, key]
      }
    },
    toggleAllThreads () {
      this.collapsedKeys = this.allCollapsed ? [] : [...this.threadKeys]
    },
    backToPost () {
      const post = document.querySelector('.post-article')
      post?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }
}
</script>

<style scoped>
.comments {
  margin-top: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.comments__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
}

.comments__heading {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}

.comments__title {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.2;
}

.comments__count {
  padding: 0.05rem 0.4rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.comments__controls {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.comments__sort {
  width: 140px;
  font-size: var(--fs-xs);
}

.comments__filter-card {
  min-width: 250px;
}

.comments__filter-title {
  margin-bottom: var(--space-2);
  font-weight: 600;
}

.comments__intro {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-5) var(--space-2);
  text-align: center;
}

.comments__intro-icon {
  color: var(--c-text-faint);
}

.comments__intro-text {
  margin: 0;
  color: var(--c-text-muted);
}

.comments__intro-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.comments__login-hint {
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.comments__loading {
  padding-top: var(--space-3);
}

.comments__skeleton {
  display: flex;
  gap: var(--space-3);
  padding: var(--space-3) 0;
}

.comments__skeleton-lines {
  flex: 1;
  min-width: 0;
}

.comments__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-5) var(--space-2);
  text-align: center;
  color: var(--c-text-muted);
}

.comments__list {
  padding-top: var(--space-1);
}

.comments__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.comments__progress {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.comments__composer {
  width: min(720px, 94vw);
  max-height: 90vh;
  overflow: auto;
}

@media (max-width: 599px) {
  .comments {
    padding: var(--space-3);
  }

  .comments__sort {
    width: 120px;
  }

  .comments__footer {
    justify-content: center;
  }
}
</style>
