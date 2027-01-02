<template>
  <q-btn
    v-if="loggedInUser"
    flat
    icon="notifications"
    :aria-label="notificationButtonLabel"
    :title="notificationButtonLabel"
  >
    <q-badge color="primary" v-if="unreadNotificationCount > 0" floating>{{ unreadNotificationCount }}</q-badge>
    <q-popup-proxy ref="popup" @before-show="refreshOnOpen">
      <q-card flat bordered class="home-card home-panel notifications-panel">
        <q-card-section class="home-panel__head">
          <div>
            <div class="home-eyebrow">
              <span class="home-live-dot is-live" aria-hidden="true"></span>
              {{ t('notifications.inbox') }}
            </div>
            <h2 class="home-panel__title">{{ t('notifications.title') }}</h2>
          </div>
          <div class="home-panel__actions">
            <q-btn
              flat
              dense
              no-caps
              color="green"
              :icon="markQueued ? 'schedule' : 'done_all'"
              :label="markQueued ? t('notifications.queued') : t('notifications.markRead')"
              :disable="unreadNotificationCount === 0 || markQueued"
              :aria-label="t('notifications.markAllReadLabel')"
              :title="t('notifications.markAllReadLabel')"
              @click="markNotificationsRead"
            />
            <q-btn
              flat
              dense
              round
              icon="refresh"
              color="primary"
              :loading="loading"
              :aria-label="t('notifications.refreshLabel')"
              :title="t('notifications.refreshLabel')"
              @click="refreshOnOpen"
            />
          </div>
        </q-card-section>

        <div class="notifications-toolbar">
          <q-select
            v-model="filter"
            :options="filterOptions"
            dense
            outlined
            emit-value
            map-options
            options-dense
            :label="t('notifications.filterLabel')"
            :aria-label="t('notifications.filterLabel')"
            class="notifications-filter"
          />
          <q-toggle v-model="unreadOnly" dense :label="t('notifications.unreadOnly')" class="notifications-unread" />
        </div>

        <q-separator />

        <div v-if="loadError && notifications.length === 0" class="notifications-state notifications-state--error" role="status">
          <q-icon name="warning" size="20px" aria-hidden="true" />
          <span>{{ loadError }}</span>
          <q-btn flat dense no-caps color="primary" :label="t('common.retry')" @click="refreshOnOpen" />
        </div>

        <div v-else-if="loading && notifications.length === 0" class="notifications-skeleton">
          <div v-for="i in 6" :key="i" class="notifications-skeleton__row">
            <q-skeleton type="circle" size="30px" />
            <div class="notifications-skeleton__body">
              <q-skeleton type="text" width="78%" />
              <q-skeleton type="text" width="38%" />
            </div>
          </div>
        </div>

        <q-scroll-area v-else class="notifications-scroll" :thumb-style="{ width: '5px', borderRadius: '5px', opacity: 0.25, backgroundColor: 'var(--c-link)' }">
          <div v-if="filteredNotifications.length === 0" class="notifications-state">
            <q-icon name="notifications_none" size="26px" color="grey" aria-hidden="true" />
            <span v-if="unreadOnly">{{ t('notifications.emptyUnread') }}</span>
            <span v-else-if="filter !== 'all'">{{ t('notifications.emptyFilter') }}</span>
            <span v-else>{{ t('notifications.empty') }}</span>
            <router-link v-if="!unreadOnly && filter === 'all'" to="/created" class="home-panel__link">{{ t('notifications.findPosts') }}</router-link>
          </div>

          <q-list v-else separator role="group" :aria-label="t('notifications.title')">
            <q-item
              v-for="notification in filteredNotifications"
              :key="notification.id"
              clickable
              v-close-popup
              class="notification-row"
              @click="openNotification(notification)"
            >
              <q-item-section avatar>
                <q-avatar size="30px">
                  <q-img
                    v-if="actorFor(notification)"
                    :src="avatarUrl(actorFor(notification))"
                    :alt="t('notifications.avatarAlt', { user: actorFor(notification) })"
                  />
                  <q-icon v-else name="notifications" size="18px" aria-hidden="true" />
                </q-avatar>
              </q-item-section>

              <q-item-section>
                <div class="notification-row__message">
                  <q-badge v-if="unreadIds.has(notification.id)" color="primary" class="notification-row__dot" :aria-label="t('notifications.unreadBadge')" />
                  {{ plainMessage(notification.msg) }}
                </div>
                <div class="notification-row__meta">
                  <span>{{ typeLabel(notification) }}</span>
                  <span aria-hidden="true">·</span>
                  <time :datetime="notification.date">{{ timeAgo(notification.date) }}</time>
                </div>
              </q-item-section>

              <q-item-section side>
                <q-icon
                  name="circle"
                  :size="scoreSize(notification.score)"
                  :color="scoreColor(notification.score)"
                  :aria-label="t('notifications.score', { score: notification.score })"
                  :title="t('notifications.score', { score: notification.score })"
                />
              </q-item-section>
            </q-item>
          </q-list>

          <div v-if="loadMoreError" class="notifications-state notifications-state--error" role="status">
            <q-icon name="warning" size="20px" aria-hidden="true" />
            <span>{{ loadMoreError }}</span>
            <q-btn flat dense no-caps color="primary" :label="t('common.retry')" @click="loadMore" />
          </div>

          <infinite-scroll
            v-if="filteredNotifications.length > 0"
            :can-load="!reachedEnd && !loadMoreError"
            :loading="loadingMore"
            scroll-target=".notifications-scroll"
            :offset="200"
            @load="loadMore"
          >
            <template #done>
              <span class="notifications-end">{{ t('notifications.end') }}</span>
            </template>
          </infinite-scroll>
        </q-scroll-area>

        <q-card-section class="home-panel__footer">
          <span>{{ t('notifications.unreadLoaded', { unread: unreadNotificationCount, loaded: notifications.length }) }}</span>
          <span v-if="markQueued" class="notifications-queued">{{ t('notifications.markQueued') }}</span>
          <span v-else>{{ t('notifications.pollNote') }}</span>
        </q-card-section>
      </q-card>
    </q-popup-proxy>
  </q-btn>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import dayjs from 'src/utils/dayjs'
import {
  NOTIFICATION_FILTERS,
  filterNotifications,
  mergeNotifications,
  notificationActor,
  notificationPath,
  notificationTypeLabel,
  plainNotificationMessage,
  unreadNotificationIds
} from 'src/services/notifications'
import { QUEUE_STATUS } from 'src/services/queue/queue'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { formatRelativeTime, t } from 'src/i18n'

export default {
  name: 'notifications',
  components: {
    infiniteScroll: defineAsyncComponent(() => import('components/ui/InfiniteScroll.vue'))
  },
  data () {
    return {
      loading: false,
      loadingMore: false,
      loadError: '',
      loadMoreError: '',
      filter: 'all',
      unreadOnly: false,
      reachedEnd: false,
      markQueued: false,
      markQueuedItem: null,
      limit: 20,
      pollTimer: null,
      initialRefreshHandle: null
    }
  },
  computed: {
    queueItems () {
      return this.$hiveStore.queue || []
    },
    queueMetaItems () {
      return this.$hiveStore.queueMeta || []
    },
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    notifications () {
      return this.$hiveStore.user.notifications || []
    },
    unreadNotificationCount () {
      return this.$hiveStore.user.unreadNotificationCount || 0
    },
    lastReadAt () {
      return this.$hiveStore.user.notificationsLastRead || null
    },
    filterOptions () {
      return NOTIFICATION_FILTERS.map(item => ({
        value: item.value,
        label: t(item.labelKey)
      }))
    },
    unreadIds () {
      return unreadNotificationIds(this.notifications, this.lastReadAt, this.unreadNotificationCount)
    },
    filteredNotifications () {
      return filterNotifications(this.notifications, {
        filter: this.filter,
        unreadOnly: this.unreadOnly,
        unreadIds: this.unreadIds
      })
    },
    notificationButtonLabel () {
      const count = this.unreadNotificationCount
      return count > 0
        ? t('notifications.unreadButton', { count })
        : t('notifications.title')
    }
  },
  watch: {
    loggedInUser (value, previous) {
      if (value === previous) return
      this.resetInbox()
      if (value) {
        this.scheduleInitialRefresh()
      } else {
        this.cancelInitialRefresh()
        this.stopPolling()
      }
    },
    unreadNotificationCount (value) {
      if (value === 0) this.markQueued = false
    },
    queueItems: {
      deep: true,
      handler () {
        this.syncMarkQueued()
      }
    },
    queueMetaItems: {
      deep: true,
      handler () {
        this.syncMarkQueued()
      }
    }
  },
  mounted () {
    if (this.loggedInUser) this.scheduleInitialRefresh()
    if (typeof window !== 'undefined') window.addEventListener('banksia:open-notifications', this.openInbox)
  },
  beforeUnmount () {
    if (typeof window !== 'undefined') window.removeEventListener('banksia:open-notifications', this.openInbox)
    this.cancelInitialRefresh()
    this.stopPolling()
  },
  methods: {
    t (key, params) {
      return t(key, params)
    },
    openInbox () {
      this.$refs.popup?.show?.()
    },
    scheduleInitialRefresh () {
      if (typeof window === 'undefined') {
        if (this.loggedInUser) {
          this.startPolling()
          this.refreshUnreadCount()
        }
        return
      }
      if (this.initialRefreshHandle) return
      const run = () => {
        this.initialRefreshHandle = null
        if (!this.loggedInUser) return
        this.startPolling()
        this.refreshUnreadCount()
      }
      if (typeof window.requestIdleCallback === 'function') {
        this.initialRefreshHandle = window.requestIdleCallback(run, { timeout: 2500 })
      } else {
        this.initialRefreshHandle = window.setTimeout(run, 1200)
      }
    },
    cancelInitialRefresh () {
      if (!this.initialRefreshHandle) return
      if (typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(this.initialRefreshHandle)
      } else {
        clearTimeout(this.initialRefreshHandle)
      }
      this.initialRefreshHandle = null
    },
    avatarUrl (user) {
      return hiveAvatarUrl(user || 'null')
    },
    actorFor (notification) {
      return notificationActor(notification?.msg)
    },
    plainMessage (message) {
      return plainNotificationMessage(message)
    },
    typeLabel (notification) {
      return notificationTypeLabel(notification)
    },
    timeAgo (value) {
      if (!value) return '—'
      const date = dayjs.utc(value)
      return date.isValid() ? formatRelativeTime(date.toDate()) : '—'
    },
    scoreColor (score) {
      const value = parseInt(score, 10)
      if (value >= 90) return 'red-14'
      if (value >= 75) return 'deep-purple'
      if (value >= 60) return 'indigo'
      if (value >= 45) return 'blue'
      if (value >= 30) return 'light-blue'
      return 'grey'
    },
    scoreSize (score) {
      const value = parseInt(score, 10)
      if (value >= 90) return 'lg'
      if (value >= 60) return 'md'
      if (value >= 20) return 'sm'
      return 'xs'
    },
    openNotification (notification) {
      this.$router.push(notificationPath(notification?.url))
    },
    resetInbox () {
      this.$hiveStore.updateNotifications([])
      this.$hiveStore.updateUnreadNotificationCount(0)
      this.$hiveStore.updateNotificationsLastRead(null)
      this.reachedEnd = false
      this.loadError = ''
      this.loadMoreError = ''
      this.markQueued = false
      this.markQueuedItem = null
    },
    async refreshOnOpen () {
      if (!this.loggedInUser) return
      this.loadError = ''
      this.loadMoreError = ''
      await Promise.allSettled([
        this.refreshUnreadCount(),
        this.loadNotifications({ reset: true })
      ])
    },
    async refreshUnreadCount () {
      const account = this.loggedInUser
      if (!account) return
      try {
        const response = await this.$hive.api.callAsync('bridge.unread_notifications', { account })
        if (this.loggedInUser !== account) return
        const unread = Number(response?.unread) || 0
        this.$hiveStore.updateUnreadNotificationCount(unread)
        if (response?.lastread) this.$hiveStore.updateNotificationsLastRead(response.lastread)
      } catch (error) {
        // A background unread-count refresh is allowed to fail; the header
        // simply keeps the last known count instead of surfacing an error.
        console.warn('Failed to load unread notification count', error)
      }
    },
    async loadNotifications ({ reset = false } = {}) {
      const account = this.loggedInUser
      if (!account) return
      if (reset) this.loading = true
      else this.loadingMore = true
      if (reset) this.loadError = ''
      else this.loadMoreError = ''

      const lastId = reset ? null : this.notifications[this.notifications.length - 1]?.id
      const params = { account, limit: this.limit, min_score: 0 }
      if (lastId) params.last_id = lastId

      try {
        const response = await this.$hive.api.callAsync('bridge.account_notifications', params)
        if (this.loggedInUser !== account) return
        const page = Array.isArray(response) ? response : []
        this.$hiveStore.updateNotifications(reset
          ? mergeNotifications([], page)
          : mergeNotifications(this.notifications, page))
        this.reachedEnd = page.length < this.limit
      } catch (error) {
        if (this.loggedInUser !== account) return
        console.error('Failed to load notifications', error)
        if (reset) this.loadError = t('notifications.loadError')
        else this.loadMoreError = t('notifications.loadMoreError')
      } finally {
        if (this.loggedInUser === account) {
          this.loading = false
          this.loadingMore = false
        }
      }
    },
    loadMore () {
      this.loadNotifications()
    },
    syncMarkQueued () {
      if (!this.markQueued) return
      const index = this.queueItems.indexOf(this.markQueuedItem)
      if (index < 0) {
        this.markQueued = false
        this.markQueuedItem = null
        return
      }
      const status = this.queueMetaItems[index]?.status
      if (status === QUEUE_STATUS.FAILED || status === QUEUE_STATUS.SENT) {
        this.markQueued = false
        this.markQueuedItem = null
      }
    },
    markNotificationsRead () {
      if (!this.loggedInUser || this.unreadNotificationCount === 0) return
      const date = dayjs.utc().format('YYYY-MM-DDTHH:mm:ss')
      const json = JSON.stringify(['setLastRead', { date }])
      const item = [
        this.loggedInUser,
        'posting',
        ['custom_json', { required_posting_auths: [this.loggedInUser], id: 'notify', json }]
      ]
      const queued = this.$hiveStore.addToQueue(item)
      this.markQueuedItem = queued || item
      this.markQueued = true
      this.$q.notify({
        message: t('notifications.markQueuedToast'),
        color: 'orange',
        icon: 'schedule',
        position: 'top'
      })
    },
    startPolling () {
      this.stopPolling()
      if (typeof window === 'undefined') return
      this.pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible') this.refreshUnreadCount()
      }, 60000)
      document.addEventListener('visibilitychange', this.onVisibility)
    },
    stopPolling () {
      if (this.pollTimer) {
        clearInterval(this.pollTimer)
        this.pollTimer = null
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', this.onVisibility)
      }
    },
    onVisibility () {
      if (document.visibilityState === 'visible') this.refreshUnreadCount()
    }
  }
}
</script>

<style scoped>
.notifications-panel {
  width: 440px;
  max-width: 94vw;
  background: var(--c-surface-1);
}

.notifications-toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: 0.55rem 0.9rem;
  border-bottom: 1px solid var(--border-subtle);
}

.notifications-filter {
  flex: 1 1 170px;
  min-width: 0;
}

.notifications-unread {
  flex: 0 0 auto;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.notifications-scroll {
  height: 52vh;
  max-height: 500px;
  min-height: 140px;
}

.notifications-skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.8rem 1rem;
}

.notifications-skeleton__row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.notifications-skeleton__body {
  flex: 1;
}

.notifications-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 1.5rem 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  text-align: center;
}

.notifications-state--error {
  color: var(--c-warning);
}

.notification-row__message {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  color: var(--c-text);
  font-size: var(--fs-xs);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.notification-row__dot {
  flex: none;
  width: 7px;
  height: 7px;
  min-width: 7px;
  padding: 0;
  border-radius: 50%;
}

.notification-row__meta {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.notifications-end {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.notifications-queued {
  color: var(--c-warning);
  font-weight: 600;
}

@media (max-width: 599px) {
  .notifications-toolbar {
    padding: 0.5rem 0.7rem;
  }

  .notifications-panel :deep(.home-panel__head) {
    padding: 0.7rem 0.7rem 0.55rem;
  }
}
</style>
