<template>
  <q-btn
    flat
    dense
    no-caps
    icon="bookmarks"
    :label="$q.screen.gt.xs ? $t('feedViews.views') : ''"
    :aria-label="buttonAriaLabel"
    :title="$t('feedViews.buttonTitle')"
    :class="{ 'feed-views--active': Boolean(activeViewId) }"
  >
    <q-badge v-if="views.length" color="primary" floating>{{ views.length }}</q-badge>
    <q-popup-proxy ref="popup" @show="loadViews">
      <q-card class="feed-views-card">
        <q-card-section>
          <div class="feed-views__head">
            <div>
              <div class="feed-views__title">{{ $t('feedViews.title') }}</div>
              <div class="feed-views__hint">{{ $t('feedViews.hint') }}</div>
            </div>
            <q-btn flat dense round icon="close" :aria-label="$t('feedViews.closeAria')" v-close-popup />
          </div>

          <q-list v-if="views.length" dense separator class="feed-views__list">
            <q-item v-for="view in views" :key="view.id" class="feed-views__item">
              <q-item-section>
                <q-item-label class="feed-views__name">{{ view.name }}</q-item-label>
                <q-item-label caption>{{ summary(view) }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <div class="feed-views__item-actions">
                  <q-btn flat dense no-caps color="primary" :label="$t('feedViews.apply')" :aria-label="$t('feedViews.applyViewAria', { name: view.name })" @click="applyView(view)" />
                  <q-btn flat dense round icon="share" :aria-label="$t('feedViews.copyLinkAria', { name: view.name })" :title="$t('feedViews.copyShareLinkTitle')" @click="shareView(view)" />
                  <q-btn flat dense round icon="delete_outline" color="negative" :aria-label="$t('feedViews.deleteViewAria', { name: view.name })" :title="$t('feedViews.deleteViewTitle')" @click="removeView(view)" />
                </div>
              </q-item-section>
            </q-item>
          </q-list>
          <p v-else class="feed-views__empty">{{ $t('feedViews.empty') }}</p>

          <div class="feed-views__save">
            <q-input
              v-model="saveName"
              dense
              outlined
              :label="$t('feedViews.viewNameLabel')"
              :aria-label="$t('feedViews.viewNameLabel')"
              maxlength="40"
              @keyup.enter="saveCurrent"
            />
            <q-btn unelevated no-caps color="primary" :label="$t('feedViews.saveCurrent')" icon="bookmark_add" :disable="!saveName.trim()" @click="saveCurrent" />
          </div>
          <div v-if="message" class="feed-views__message" role="status">{{ message }}</div>
          <div v-if="shareLink" class="feed-views__share">
            <q-input :model-value="shareLink" dense outlined readonly :label="$t('feedViews.shareLinkLabel')" :aria-label="$t('feedViews.shareLinkLabel')" @focus="$event.target.select()" />
          </div>
        </q-card-section>
      </q-card>
    </q-popup-proxy>
  </q-btn>
</template>

<script>
import {
  encodeFeedView,
  feedViewSummary,
  readLocalFeedViews,
  removeFeedView,
  upsertFeedView,
  writeLocalFeedViews
} from 'src/services/localFeedViews'

function browserStorage () {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export default {
  name: 'FeedViews',
  props: {
    /** Current feed state captured when the reader saves a view. */
    state: { type: Object, default: () => ({}) },
    activeViewId: { type: String, default: '' },
    buttonAriaLabel: { type: String, default: '' }
  },
  emits: ['apply'],
  data () {
    return {
      views: [],
      saveName: '',
      message: '',
      shareLink: ''
    }
  },
  methods: {
    loadViews () {
      this.views = readLocalFeedViews(browserStorage()).views
      this.message = ''
      this.shareLink = ''
    },
    summary (view) {
      return feedViewSummary(view)
    },
    applyView (view) {
      this.$emit('apply', view)
      if (this.$refs.popup) this.$refs.popup.hide()
    },
    saveCurrent () {
      const name = this.saveName.trim()
      if (!name) return
      const next = upsertFeedView(readLocalFeedViews(browserStorage()), { ...this.state, name })
      writeLocalFeedViews(browserStorage(), next)
      this.views = next.views
      this.saveName = ''
      this.shareLink = ''
      this.message = this.$t('feedViews.saved', { name })
    },
    removeView (view) {
      const next = removeFeedView(readLocalFeedViews(browserStorage()), view.id)
      writeLocalFeedViews(browserStorage(), next)
      this.views = next.views
      this.message = this.$t('feedViews.removed', { name: view.name })
    },
    async shareView (view) {
      const token = encodeFeedView(view)
      if (!token) return
      let url
      try {
        const resolved = this.$router.resolve({
          path: this.$route.path,
          query: { ...this.$route.query, view: token }
        }).href
        url = new URL(resolved, window.location.origin).href
      } catch {
        url = '?view=' + token
      }
      this.shareLink = url
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url)
          this.message = this.$t('feedViews.shareCopied')
          return
        }
      } catch {
        // Fall through to showing the link for manual copying.
      }
      this.message = this.$t('feedViews.copyPrompt')
    }
  }
}
</script>

<style scoped>
.feed-views--active {
  color: var(--c-link-hover);
}

.feed-views-card {
  width: min(360px, 92vw);
}

.feed-views__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: 0.35rem;
}

.feed-views__title {
  font-weight: 600;
}

.feed-views__hint,
.feed-views__empty {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.feed-views__empty {
  margin: var(--space-2) 0;
}

.feed-views__list {
  max-height: 15rem;
  margin: 0 -0.5rem;
  overflow-y: auto;
}

.feed-views__item {
  padding-left: 0.5rem;
  padding-right: 0.5rem;
}

.feed-views__name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.feed-views__item-actions {
  display: flex;
  align-items: center;
  gap: 0.1rem;
}

.feed-views__save {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.feed-views__save .q-field {
  flex: 1;
  min-width: 0;
}

.feed-views__message {
  margin-top: 0.4rem;
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
}

.feed-views__share {
  margin-top: 0.4rem;
}

@media (max-width: 599px) {
  .feed-views__item-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}
</style>
