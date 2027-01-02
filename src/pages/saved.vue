<template>
  <q-page class="saved-page">
    <div class="saved-shell">
      <header class="saved-head">
        <div class="home-eyebrow">{{ $t('saved.eyebrow') }}</div>
        <h1 class="saved-title">{{ $t('saved.title') }}</h1>
        <p class="saved-sub">
          {{ $t('saved.sub', { scope: scopeLabel }) }}
          <span v-if="items.length">{{ $t('saved.count', { count: items.length }) }}</span>
        </p>
        <div class="saved-head__actions">
          <q-btn
            v-if="items.length"
            flat
            no-caps
            icon="delete_sweep"
            :label="$t('saved.clearAll')"
            @click="confirmClear = true"
          />
          <q-btn outline no-caps color="primary" icon="explore" :label="$t('saved.browsePosts')" to="/created" />
        </div>
      </header>

      <div v-if="!items.length" class="saved-empty home-card">
        <q-icon name="bookmark_border" size="30px" aria-hidden="true" />
        <h2 class="saved-empty__title">{{ $t('saved.emptyTitle') }}</h2>
        <p class="saved-empty__text">
          {{ $t('saved.emptyText') }}
        </p>
        <q-btn outline no-caps color="primary" icon="explore" :label="$t('saved.findSomething')" to="/created" />
      </div>

      <ul v-else class="saved-list">
        <li v-for="item in items" :key="item.key" class="saved-item home-card">
          <div class="saved-item__body">
            <router-link :to="postLink(item)" class="saved-item__title">
              {{ item.title || $t('saved.untitledPost') }}
            </router-link>
            <div class="saved-item__meta">
              <span>@{{ item.author }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ $t('saved.savedOn', { time: savedLabel(item.savedAt) }) }}</span>
              <template v-if="item.community">
                <span aria-hidden="true">·</span>
                <span>{{ item.community }}</span>
              </template>
              <span v-if="offlineByKey[item.key]" class="saved-item__offline">
                <q-icon name="offline_pin" size="13px" aria-hidden="true" />
                {{ $t('saved.availableOffline') }}
              </span>
            </div>
          </div>
          <q-btn
            v-if="offlineByKey[item.key]"
            flat
            dense
            round
            icon="menu_book"
            :aria-label="$t('saved.readOfflineAria', { title: item.title || item.permlink })"
            :title="$t('saved.readOffline')"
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
            :aria-label="$t('saved.saveOfflineAria', { title: item.title || item.permlink })"
            :title="$t('saved.saveOffline')"
            @click="saveBookmarkOffline(item)"
          />
          <q-btn
            flat
            dense
            round
            icon="delete_outline"
            :aria-label="$t('saved.removeFromSaved')"
            :title="$t('saved.removeFromSaved')"
            @click="remove(item)"
          />
        </li>
      </ul>

      <section class="offline-library" aria-labelledby="offline-library-title">
        <div class="offline-library__head">
          <div>
            <div class="home-eyebrow">{{ $t('saved.offlineEyebrow') }}</div>
            <h2 id="offline-library-title" class="offline-library__title">{{ $t('saved.offlineTitle') }}</h2>
            <p class="offline-library__sub">
              {{ $t('saved.offlineSub') }}
              <span v-if="offlineStatusText">{{ offlineStatusText }}</span>
            </p>
          </div>
          <div v-if="offlineRecords.length" class="offline-library__actions">
            <q-btn
              flat
              dense
              no-caps
              icon="delete_sweep"
              :label="$t('saved.clearOffline')"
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
          <h3 class="offline-empty__title">{{ $t('saved.offlineEmptyTitle') }}</h3>
          <p class="offline-empty__text">
            {{ $t('saved.offlineEmptyText') }}
          </p>
        </div>
        <p v-else-if="offlineLoading && !offlineRecords.length" class="offline-library__loading" role="status">
          {{ $t('saved.offlineLoading') }}
        </p>

        <ul v-else class="offline-list">
          <li v-for="record in offlineRecords" :key="record.key" class="offline-item home-card">
            <div class="offline-item__body">
              <router-link :to="postLink(record)" class="offline-item__title">
                {{ record.title || $t('saved.untitledPost') }}
              </router-link>
              <div class="offline-item__meta">
                <span>@{{ record.author }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ $t('saved.savedOn', { time: savedLabel(record.savedAt) }) }}</span>
                <template v-if="record.updatedAt > record.savedAt">
                  <span aria-hidden="true">·</span>
                  <span>{{ $t('saved.refreshedOn', { time: savedLabel(record.updatedAt) }) }}</span>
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
                :label="$t('saved.readOffline')"
                :loading="offlineBusyKey === 'read:' + record.key"
                :disable="Boolean(offlineBusyKey)"
                :aria-label="$t('saved.readOfflineAria', { title: record.title || record.permlink })"
                @click="openOffline(record)"
              />
              <q-btn
                flat
                dense
                round
                icon="refresh"
                :loading="offlineBusyKey === 'refresh:' + record.key"
                :disable="Boolean(offlineBusyKey)"
                :aria-label="$t('saved.refreshOfflineAria', { title: record.title || record.permlink })"
                :title="$t('saved.refreshOffline')"
                @click="refreshOffline(record)"
              />
              <q-btn
                flat
                dense
                round
                icon="delete_outline"
                :loading="offlineBusyKey === 'remove:' + record.key"
                :disable="Boolean(offlineBusyKey)"
                :aria-label="$t('saved.removeOfflineAria', { title: record.title || record.permlink })"
                :title="$t('saved.removeOffline')"
                @click="removeOffline(record)"
              />
            </div>
          </li>
        </ul>
      </section>

      <p class="saved-note">
        {{ $t('saved.note') }}
      </p>
    </div>

    <q-dialog v-model="confirmClear">
      <q-card class="saved-confirm">
        <q-card-section>
          <div class="home-eyebrow">{{ $t('saved.clearListEyebrow') }}</div>
          <h2 class="home-panel__title">{{ $t('saved.clearListTitle') }}</h2>
          <p class="saved-confirm__text">
            {{ $t('saved.clearListText') }}
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps :label="$t('common.cancel')" @click="confirmClear = false" />
          <q-btn unelevated no-caps color="negative" icon="delete_sweep" :label="$t('saved.clearAll')" @click="clearAll" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="confirmClearOffline">
      <q-card class="saved-confirm">
        <q-card-section>
          <div class="home-eyebrow">{{ $t('saved.clearOfflineEyebrow') }}</div>
          <h2 class="home-panel__title">{{ $t('saved.clearOfflineTitle') }}</h2>
          <p class="saved-confirm__text">
            {{ $t('saved.clearOfflineText', { scope: scopeLabel }) }}
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps :label="$t('common.cancel')" @click="confirmClearOffline = false" />
          <q-btn unelevated no-caps color="negative" icon="delete_sweep" :label="$t('saved.clearOffline')" :loading="offlineBusyKey === 'clear'" @click="clearOffline" />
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
          :label="$t('saved.removeOffline')"
          :loading="offlineBusyKey === 'remove:' + readerRecord.key"
          @click="removeOffline(readerRecord)"
        />
      </template>
    </offline-reader>
  </q-page>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { t } from 'src/i18n'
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
      return this.viewer ? '@' + this.viewer : t('saved.scopeGuest')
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
        parts.push(t('saved.statusStored'))
      } else if (offlineLibraryState.backend === 'memory') {
        parts.push(t('saved.statusTemporary'))
      }
      if (offlineLibraryState.persisted) parts.push(t('saved.statusPersisted'))
      if (offlineLibraryState.usage !== null && offlineLibraryState.quota) {
        parts.push(t('saved.statusStorage', {
          used: formatOfflineBytes(offlineLibraryState.usage),
          total: formatOfflineBytes(offlineLibraryState.quota)
        }))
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
      title: t('saved.metaTitle'),
      description: t('saved.metaDescription'),
      url: '/saved',
      noindex: true
    })
  },
  methods: {
    postLink (item) {
      return '/@' + item.author + '/' + item.permlink
    },
    savedLabel (savedAt) {
      return savedAt ? dayjs(savedAt).fromNow() : t('saved.recently')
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
            message: t('saved.loadFailed'),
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
          message: t('saved.savedOffline') + (evicted
            ? t('saved.evictedSuffix', { count: evicted })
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
            message: t('saved.copyUnavailable'),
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
            message: t('saved.refreshFailed'),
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
          message: t('saved.offlineRefreshed') + (evicted
            ? t('saved.evictedSuffix', { count: evicted })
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
          message: t('saved.copyRemoved'),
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
          message: t('saved.libraryCleared'),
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
