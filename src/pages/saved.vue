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
              <span v-if="offlineByKey[item.key]" class="saved-item__offline">
                <q-icon name="offline_pin" size="13px" aria-hidden="true" />
                Available offline
              </span>
            </div>
          </div>
          <q-btn
            v-if="offlineByKey[item.key]"
            flat
            dense
            round
            icon="menu_book"
            :aria-label="'Read offline copy: ' + (item.title || item.permlink)"
            title="Read offline"
            @click="openOffline(offlineByKey[item.key])"
          />
          <q-btn
            v-else
            flat
            dense
            round
            icon="download"
            :loading="offlineBusyKey === 'bookmark:' + item.key"
            :disable="Boolean(offlineBusyKey) && offlineBusyKey !== 'bookmark:' + item.key"
            :aria-label="'Save for offline reading: ' + (item.title || item.permlink)"
            title="Save offline"
            @click="saveBookmarkOffline(item)"
          />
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

      <section class="offline-library" aria-labelledby="offline-library-title">
        <div class="offline-library__head">
          <div>
            <div class="home-eyebrow">Offline library</div>
            <h2 id="offline-library-title" class="offline-library__title">Read without a connection</h2>
            <p class="offline-library__sub">
              Posts you explicitly saved on this device.
              <span v-if="offlineStatusText">{{ offlineStatusText }}</span>
            </p>
          </div>
          <div v-if="offlineRecords.length" class="offline-library__actions">
            <q-btn
              flat
              dense
              no-caps
              icon="delete_sweep"
              label="Clear offline"
              :disable="Boolean(offlineBusyKey)"
              @click="confirmClearOffline = true"
            />
          </div>
        </div>

        <div
          v-if="offlineNotice"
          class="offline-notice"
          :class="{ 'offline-notice--error': Boolean(offlineLibraryState.error) }"
          :role="offlineLibraryState.error ? 'alert' : 'status'"
        >
          <q-icon name="info" size="18px" aria-hidden="true" />
          <span>{{ offlineNotice }}</span>
        </div>

        <div v-if="!offlineRecords.length && !offlineLoading" class="offline-empty home-card">
          <q-icon name="download_for_offline" size="28px" aria-hidden="true" />
          <h3 class="offline-empty__title">No offline copies yet</h3>
          <p class="offline-empty__text">
            Open a post and choose Save offline, or use the download button next to a saved post above. Offline copies stay on this device and do not include private keys.
          </p>
        </div>
        <p v-else-if="offlineLoading && !offlineRecords.length" class="offline-library__loading" role="status">
          Loading offline copies…
        </p>

        <ul v-else class="offline-list">
          <li v-for="record in offlineRecords" :key="record.key" class="offline-item home-card">
            <div class="offline-item__body">
              <router-link :to="postLink(record)" class="offline-item__title">
                {{ record.title || 'Untitled post' }}
              </router-link>
              <div class="offline-item__meta">
                <span>@{{ record.author }}</span>
                <span aria-hidden="true">·</span>
                <span>saved {{ savedLabel(record.savedAt) }}</span>
                <template v-if="record.updatedAt > record.savedAt">
                  <span aria-hidden="true">·</span>
                  <span>refreshed {{ savedLabel(record.updatedAt) }}</span>
                </template>
                <span aria-hidden="true">·</span>
                <span>{{ formatBytes(record.bodyBytes) }}</span>
                <template v-if="record.community">
                  <span aria-hidden="true">·</span>
                  <span>{{ record.community }}</span>
                </template>
              </div>
            </div>
            <div class="offline-item__actions">
              <q-btn
                flat
                dense
                no-caps
                icon="menu_book"
                label="Read offline"
                :loading="offlineBusyKey === 'read:' + record.key"
                :disable="Boolean(offlineBusyKey)"
                :aria-label="'Read offline copy: ' + (record.title || record.permlink)"
                @click="openOffline(record)"
              />
              <q-btn
                flat
                dense
                round
                icon="refresh"
                :loading="offlineBusyKey === 'refresh:' + record.key"
                :disable="Boolean(offlineBusyKey)"
                :aria-label="'Refresh offline copy: ' + (record.title || record.permlink)"
                title="Refresh offline copy"
                @click="refreshOffline(record)"
              />
              <q-btn
                flat
                dense
                round
                icon="delete_outline"
                :loading="offlineBusyKey === 'remove:' + record.key"
                :disable="Boolean(offlineBusyKey)"
                :aria-label="'Remove offline copy: ' + (record.title || record.permlink)"
                title="Remove offline copy"
                @click="removeOffline(record)"
              />
            </div>
          </li>
        </ul>
      </section>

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

    <q-dialog v-model="confirmClearOffline">
      <q-card class="saved-confirm">
        <q-card-section>
          <div class="home-eyebrow">Clear offline library</div>
          <h2 class="home-panel__title">Remove every offline copy?</h2>
          <p class="saved-confirm__text">
            This deletes the offline copies for {{ scopeLabel }} from this device. Your reading list and the posts themselves are not affected.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" @click="confirmClearOffline = false" />
          <q-btn unelevated no-caps color="negative" icon="delete_sweep" label="Clear offline" :loading="offlineBusyKey === 'clear'" @click="clearOffline" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <offline-reader v-model="readerOpen" :record="readerRecord">
      <template #actions>
        <q-btn
          v-if="readerRecord"
          flat
          no-caps
          color="negative"
          icon="delete_outline"
          label="Remove offline copy"
          :loading="offlineBusyKey === 'remove:' + readerRecord.key"
          @click="removeOffline(readerRecord)"
        />
      </template>
    </offline-reader>
  </q-page>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { setPageMeta } from 'src/utils/pageMeta'
import OfflineReader from 'components/offline/OfflineReader.vue'
import { fetchPostContent } from 'src/services/chain/chainData'
import {
  bookmarkState,
  bookmarkScope,
  clearBookmarks,
  removeBookmark,
  setBookmarkScope
} from 'src/services/bookmarks'
import {
  clearOfflinePosts,
  formatOfflineBytes,
  getOfflinePost,
  loadOfflineLibrary as loadOfflinePosts,
  offlineErrorMessage,
  offlineLibraryState,
  removeOfflinePost,
  saveOfflinePost
} from 'src/services/offlineLibrary'

export default {
  name: 'SavedPosts',
  components: {
    OfflineReader
  },
  data () {
    return {
      confirmClear: false,
      confirmClearOffline: false,
      offlineBusyKey: '',
      readerOpen: false,
      readerRecord: null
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
    },
    offlineLibraryState () {
      return offlineLibraryState
    },
    offlineRecords () {
      if (offlineLibraryState.scope !== bookmarkScope(this.viewer)) return []
      return offlineLibraryState.items
    },
    offlineByKey () {
      const map = {}
      for (const record of this.offlineRecords) map[record.key] = record
      return map
    },
    offlineLoading () {
      return offlineLibraryState.loading
    },
    offlineNotice () {
      return offlineLibraryState.error || offlineLibraryState.warning || ''
    },
    offlineStatusText () {
      const parts = []
      if (offlineLibraryState.durable) {
        parts.push('Stored in this browser')
      } else if (offlineLibraryState.backend === 'memory') {
        parts.push('Temporary storage — copies clear when this tab closes')
      }
      if (offlineLibraryState.persisted) parts.push('persistent storage granted')
      if (offlineLibraryState.usage !== null && offlineLibraryState.quota) {
        parts.push(
          formatOfflineBytes(offlineLibraryState.usage) +
          ' of ' +
          formatOfflineBytes(offlineLibraryState.quota) +
          ' browser storage used'
        )
      }
      return parts.join(' · ')
    }
  },
  watch: {
    viewer () {
      setBookmarkScope(this.viewer)
      this.closeReader()
      this.refreshOfflineLibrary()
    }
  },
  created () {
    setBookmarkScope(this.viewer)
    this.refreshOfflineLibrary()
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
      return savedAt ? dayjs(savedAt).fromNow() : 'recently'
    },
    formatBytes (bytes) {
      return formatOfflineBytes(bytes)
    },
    remove (item) {
      removeBookmark(this.viewer, item.key)
    },
    clearAll () {
      clearBookmarks(this.viewer)
      this.confirmClear = false
    },
    closeReader () {
      this.readerOpen = false
      this.readerRecord = null
    },
    async refreshOfflineLibrary () {
      await loadOfflinePosts(this.viewer)
    },
    async loadPostForOffline (item, { force = false } = {}) {
      try {
        const post = await fetchPostContent(item.author, item.permlink, { force })
        if (!post || !post.author) return null
        return post
      } catch {
        return null
      }
    },
    offlinePostPayload (item, loaded) {
      return {
        author: item.author,
        permlink: item.permlink,
        title: loaded.title || item.title || '',
        created: loaded.created || item.created || '',
        community_title: loaded.community_title || loaded.community || item.community || '',
        tags: Array.isArray(loaded.tags) ? loaded.tags : (item.tags || []),
        body: typeof loaded.body === 'string' ? loaded.body : ''
      }
    },
    async saveBookmarkOffline (item) {
      if (!item || this.offlineBusyKey) return
      const viewer = this.viewer
      this.offlineBusyKey = 'bookmark:' + item.key
      try {
        const loaded = await this.loadPostForOffline(item)
        if (!loaded) {
          this.$q.notify({
            type: 'warning',
            icon: 'wifi_off',
            message: 'Could not load this post. Check your connection and try again.',
            timeout: 5000
          })
          return
        }
        const result = await saveOfflinePost(viewer, this.offlinePostPayload(item, loaded))
        if (viewer !== this.viewer) return
        await this.refreshOfflineLibrary()
        const evicted = result?.evicted?.length || 0
        this.$q.notify({
          type: 'positive',
          icon: 'download_done',
          message: 'Saved for offline reading' + (evicted
            ? `. Removed ${evicted} older offline ${evicted === 1 ? 'copy' : 'copies'} to make room.`
            : ''),
          timeout: 4000
        })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          icon: 'error_outline',
          message: offlineErrorMessage(error),
          timeout: 5500
        })
      } finally {
        if (this.offlineBusyKey === 'bookmark:' + item.key) this.offlineBusyKey = ''
      }
    },
    async openOffline (record) {
      if (!record || this.offlineBusyKey) return
      const viewer = this.viewer
      this.offlineBusyKey = 'read:' + record.key
      try {
        const full = await getOfflinePost(viewer, record.key)
        if (viewer !== this.viewer) return
        if (!full) {
          this.$q.notify({
            type: 'warning',
            icon: 'info',
            message: 'That offline copy is no longer available.',
            timeout: 3500
          })
          await this.refreshOfflineLibrary()
          return
        }
        this.readerRecord = full
        this.readerOpen = true
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          icon: 'error_outline',
          message: offlineErrorMessage(error),
          timeout: 5000
        })
      } finally {
        if (this.offlineBusyKey === 'read:' + record.key) this.offlineBusyKey = ''
      }
    },
    async refreshOffline (record) {
      if (!record || this.offlineBusyKey) return
      const viewer = this.viewer
      this.offlineBusyKey = 'refresh:' + record.key
      try {
        const loaded = await this.loadPostForOffline(record, { force: true })
        if (!loaded) {
          this.$q.notify({
            type: 'warning',
            icon: 'wifi_off',
            message: 'Could not refresh this offline copy. Check your connection and try again.',
            timeout: 5000
          })
          return
        }
        const result = await saveOfflinePost(viewer, this.offlinePostPayload(record, loaded))
        if (viewer !== this.viewer) return
        await this.refreshOfflineLibrary()
        if (this.readerRecord?.key === record.key) {
          const updated = await getOfflinePost(viewer, record.key)
          if (updated) this.readerRecord = updated
        }
        const evicted = result?.evicted?.length || 0
        this.$q.notify({
          type: 'positive',
          icon: 'download_done',
          message: 'Offline copy refreshed' + (evicted
            ? `. Removed ${evicted} older offline ${evicted === 1 ? 'copy' : 'copies'} to make room.`
            : ''),
          timeout: 4000
        })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          icon: 'error_outline',
          message: offlineErrorMessage(error),
          timeout: 5500
        })
      } finally {
        if (this.offlineBusyKey === 'refresh:' + record.key) this.offlineBusyKey = ''
      }
    },
    async removeOffline (record) {
      if (!record || this.offlineBusyKey) return
      const viewer = this.viewer
      this.offlineBusyKey = 'remove:' + record.key
      try {
        await removeOfflinePost(viewer, record.key)
        if (viewer !== this.viewer) return
        if (this.readerRecord?.key === record.key) this.closeReader()
        await this.refreshOfflineLibrary()
        this.$q.notify({
          type: 'positive',
          icon: 'delete_outline',
          message: 'Offline copy removed',
          timeout: 3000
        })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          icon: 'error_outline',
          message: offlineErrorMessage(error),
          timeout: 5000
        })
      } finally {
        if (this.offlineBusyKey === 'remove:' + record.key) this.offlineBusyKey = ''
      }
    },
    async clearOffline () {
      if (this.offlineBusyKey) return
      const viewer = this.viewer
      this.confirmClearOffline = false
      this.offlineBusyKey = 'clear'
      try {
        await clearOfflinePosts(viewer)
        if (viewer !== this.viewer) return
        this.closeReader()
        await this.refreshOfflineLibrary()
        this.$q.notify({
          type: 'positive',
          icon: 'delete_sweep',
          message: 'Offline library cleared',
          timeout: 3000
        })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          icon: 'error_outline',
          message: offlineErrorMessage(error),
          timeout: 5000
        })
      } finally {
        if (this.offlineBusyKey === 'clear') this.offlineBusyKey = ''
      }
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

.saved-item__offline {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--c-text-muted);
  font-weight: 500;
}

.offline-library {
  margin-top: var(--space-5);
  padding-top: var(--space-4);
  border-top: 1px solid var(--border-subtle);
}

.offline-library__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.offline-library__title {
  margin: 0.15rem 0 0;
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

.offline-library__sub {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.offline-library__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.offline-notice {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.offline-notice--error {
  border-color: var(--q-negative);
  color: var(--c-text);
}

.offline-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding: var(--space-5) var(--space-4);
  border-radius: var(--radius-card);
  text-align: center;
}

.offline-empty > .q-icon {
  color: var(--c-text-faint);
}

.offline-empty__title {
  margin: 0;
  font-size: var(--fs-md);
}

.offline-empty__text {
  max-width: 52ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.offline-library__loading {
  margin: var(--space-3) 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.offline-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}

.offline-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-card);
}

.offline-item__body {
  flex: 1;
  min-width: 0;
}

.offline-item__title {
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

.offline-item__title:hover {
  color: var(--c-link-hover);
}

.offline-item__meta {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  margin-top: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.offline-item__actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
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

  .offline-item {
    flex-wrap: wrap;
  }

  .offline-item__actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
