<template>
  <q-page class="saved-page">
    <div class="saved-shell">
      <header class="saved-head">
        <div class="home-eyebrow">Reading list</div>
        <h1 class="saved-title">Saved posts</h1>
        <p class="saved-sub">
          Kept in this browser for {{ scopeLabel }}.
          <span v-if="items.length">{{ items.length }} {{ items.length === 1 ? 'post' : 'posts' }} saved.</span>
        </p>
        <div class="saved-head__actions">
          <q-btn
            v-if="items.length"
            flat
            no-caps
            icon="delete_sweep"
            label="Clear all"
            @click="confirmClear = true"
          />
          <q-btn outline no-caps color="primary" icon="explore" label="Browse posts" to="/created" />
        </div>
      </header>

      <div v-if="!items.length" class="saved-empty home-card">
        <q-icon name="bookmark_border" size="30px" aria-hidden="true" />
        <h2 class="saved-empty__title">Nothing saved yet</h2>
        <p class="saved-empty__text">
          Use the bookmark button on any post to keep it here. Saved posts stay on this device and are not published to Hive.
        </p>
        <q-btn outline no-caps color="primary" icon="explore" label="Find something to read" to="/created" />
      </div>

      <ul v-else class="saved-list">
        <li v-for="item in items" :key="item.key" class="saved-item home-card">
          <div class="saved-item__body">
            <router-link :to="postLink(item)" class="saved-item__title">
              {{ item.title || 'Untitled post' }}
            </router-link>
            <div class="saved-item__meta">
              <span>@{{ item.author }}</span>
              <span aria-hidden="true">·</span>
              <span>saved {{ savedLabel(item.savedAt) }}</span>
              <template v-if="item.community">
                <span aria-hidden="true">·</span>
                <span>{{ item.community }}</span>
              </template>
            </div>
          </div>
          <q-btn
            flat
            dense
            round
            icon="delete_outline"
            aria-label="Remove from saved"
            title="Remove from saved"
            @click="remove(item)"
          />
        </li>
      </ul>

      <p class="saved-note">
        Saved locally in this browser. Clearing site data or using another device will not carry them over.
      </p>
    </div>

    <q-dialog v-model="confirmClear">
      <q-card class="saved-confirm">
        <q-card-section>
          <div class="home-eyebrow">Clear reading list</div>
          <h2 class="home-panel__title">Remove every saved post?</h2>
          <p class="saved-confirm__text">
            This only clears the reading list on this device. The posts themselves are not affected.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" @click="confirmClear = false" />
          <q-btn unelevated no-caps color="negative" icon="delete_sweep" label="Clear all" @click="clearAll" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script>
import moment from 'src/utils/time'
import { setPageMeta } from 'src/utils/pageMeta'
import {
  bookmarkState,
  bookmarkScope,
  clearBookmarks,
  removeBookmark,
  setBookmarkScope
} from 'src/services/bookmarks'

export default {
  name: 'SavedPosts',
  data () {
    return {
      confirmClear: false
    }
  },
  computed: {
    viewer () {
      return this.$hiveStore?.user?.username || ''
    },
    scopeLabel () {
      return this.viewer ? '@' + this.viewer : 'this device (guest)'
    },
    items () {
      if (bookmarkState.scope !== bookmarkScope(this.viewer)) return []
      return bookmarkState.items
    }
  },
  watch: {
    viewer () {
      setBookmarkScope(this.viewer)
    }
  },
  created () {
    setBookmarkScope(this.viewer)
    setPageMeta({
      title: 'Saved posts — banksia.io',
      description: 'Your local Banksia reading list. Saved posts stay in this browser and are never published to Hive.',
      url: '/saved',
      noindex: true
    })
  },
  methods: {
    postLink (item) {
      return '/@' + item.author + '/' + item.permlink
    },
    savedLabel (savedAt) {
      return savedAt ? moment(savedAt).fromNow() : 'recently'
    },
    remove (item) {
      removeBookmark(this.viewer, item.key)
    },
    clearAll () {
      clearBookmarks(this.viewer)
      this.confirmClear = false
    }
  }
}
</script>

<style scoped>
.saved-page {
  min-width: 0;
}

.saved-shell {
  width: 100%;
  max-width: 840px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.saved-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
}

.saved-title {
  margin: 0;
  font-size: var(--fs-display);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.015em;
}

.saved-sub {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.saved-head__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-top: var(--space-2);
}

.saved-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}

.saved-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-card);
}

.saved-item__body {
  flex: 1;
  min-width: 0;
}

.saved-item__title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.4;
  text-decoration: none;
}

.saved-item__title:hover {
  color: var(--c-link-hover);
}

.saved-item__meta {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  margin-top: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.saved-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding: var(--space-6) var(--space-4);
  border-radius: var(--radius-card);
  text-align: center;
}

.saved-empty > .q-icon {
  color: var(--c-text-faint);
}

.saved-empty__title {
  margin: 0;
  font-size: var(--fs-lg);
}

.saved-empty__text {
  max-width: 46ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.saved-note {
  margin: var(--space-3) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.saved-confirm {
  width: 430px;
  max-width: 94vw;
  background: var(--c-surface-1);
}

.saved-confirm__text {
  margin: 0.5rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

@media (max-width: 599px) {
  .saved-shell {
    padding: var(--space-2) var(--space-2) var(--space-5);
  }
}
</style>
