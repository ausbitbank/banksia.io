<template>
  <q-btn
    class="offline-save-btn"
    :class="{ 'offline-save-btn--active': saved }"
    :flat="!label"
    :outline="label"
    :dense="!label"
    :round="!label"
    no-caps
    :loading="saving"
    :disable="!key"
    :icon="saved ? 'offline_pin' : 'download'"
    :label="label ? (saved ? $t('saveOfflineButton.savedLabel') : $t('saveOfflineButton.saveLabel')) : undefined"
    :aria-label="ariaLabel"
    :title="ariaLabel"
    @click.stop.prevent="save"
  />
</template>

<script>
import { t } from 'src/i18n'
import {
  bookmarkKey,
  bookmarkScope
} from 'src/services/bookmarks'
import {
  getOfflinePost,
  offlineErrorMessage,
  saveOfflinePost
} from 'src/services/offlineLibrary'

export default {
  name: 'SaveOfflineButton',
  props: {
    post: { type: Object, required: true },
    label: { type: Boolean, default: false }
  },
  data () {
    return {
      saved: false,
      saving: false
    }
  },
  computed: {
    viewer () {
      return this.$hiveStore?.user?.username || ''
    },
    key () {
      return bookmarkKey(this.post)
    },
    ariaLabel () {
      const title = String(this.post?.title || this.post?.permlink || t('saveOfflineButton.thisPost')).slice(0, 90)
      return this.saved
        ? t('saveOfflineButton.refreshAria', { title })
        : t('saveOfflineButton.saveAria', { title })
    }
  },
  watch: {
    key () {
      this.checkSaved()
    },
    viewer () {
      this.checkSaved()
    }
  },
  created () {
    this.checkSaved()
  },
  methods: {
    async checkSaved () {
      const key = this.key
      const viewer = this.viewer
      if (!key) {
        this.saved = false
        return
      }
      try {
        const record = await getOfflinePost(viewer, key)
        if (key !== this.key || bookmarkScope(viewer) !== bookmarkScope(this.viewer)) return
        this.saved = Boolean(record)
      } catch {
        if (key === this.key) this.saved = false
      }
    },
    async save () {
      if (!this.key || this.saving) return
      const refreshing = this.saved
      const viewer = this.viewer
      this.saving = true
      try {
        const result = await saveOfflinePost(viewer, this.post)
        this.saved = true
        const evicted = result.evicted.length
        let message = refreshing ? t('saveOfflineButton.refreshed') : t('saveOfflineButton.savedToast')
        if (evicted) {
          message += t('saveOfflineButton.evictedNote', { count: evicted })
        }
        this.$q.notify({
          type: 'positive',
          icon: 'download_done',
          message,
          actions: [{ label: t('saveOfflineButton.offlineLibrary'), color: 'white', handler: () => this.$router.push('/saved') }],
          timeout: 4500
        })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          icon: 'error_outline',
          message: offlineErrorMessage(error),
          timeout: 5500
        })
      } finally {
        this.saving = false
      }
    }
  }
}
</script>

<style scoped>
.offline-save-btn.q-btn {
  min-height: 30px;
  color: var(--c-text-muted);
}

.offline-save-btn.q-btn:hover {
  color: var(--c-link-hover);
}

.offline-save-btn--active.q-btn,
.offline-save-btn--active.q-btn .q-icon {
  color: var(--c-link-hover);
}
</style>
