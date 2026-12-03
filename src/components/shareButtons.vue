<template>
  <div class="share-buttons">
    <q-btn
      v-if="nativeSupported"
      unelevated
      no-caps
      color="primary"
      icon="ios_share"
      label="Share…"
      class="share-buttons__native"
      @click="nativeShare"
    />
    <q-btn
      v-for="service in services"
      :key="service.id"
      dense
      push
      no-caps
      class="hvr share-buttons__service"
      :icon="service.icon"
      :label="service.label"
      @click="share(service.id)"
    />
    <q-btn
      dense
      push
      no-caps
      icon="content_copy"
      label="Copy URL"
      class="share-buttons__copy"
      @click="copy"
    />
  </div>
</template>

<script>
import { copyToClipboard } from 'quasar'
import {
  SHARE_SERVICES,
  buildShareUrl,
  normalizeShareUrl,
  shareText
} from 'src/utils/shareLinks'

export default {
  name: 'shareButtons',
  props: {
    title: { type: String, default: '' },
    url: { type: String, default: '' }
  },
  data () {
    return {
      services: SHARE_SERVICES
    }
  },
  computed: {
    nativeSupported () {
      return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    },
    shareUrl () {
      return normalizeShareUrl(this.url || (typeof window !== 'undefined' ? window.location.href : ''))
    },
    shareTitle () {
      return shareText(this.title) || (typeof document !== 'undefined' ? shareText(document.title) : '')
    }
  },
  methods: {
    share (service) {
      const href = buildShareUrl(service, { title: this.shareTitle, url: this.shareUrl })
      if (!href) return
      window.open(href, '_blank', 'noopener,noreferrer')
    },
    async copy () {
      const url = this.shareUrl
      try {
        const copied = await copyToClipboard(url)
        if (copied === false) throw new Error('Clipboard unavailable')
        this.$q.notify({ type: 'positive', message: 'Link copied', caption: url, timeout: 2600 })
      } catch {
        this.$q.notify({ type: 'negative', message: 'Could not copy the link. Select it manually.', caption: url, timeout: 5000 })
      }
    },
    async nativeShare () {
      if (!this.nativeSupported) return
      try {
        await navigator.share({
          title: this.shareTitle || undefined,
          text: this.shareTitle || undefined,
          url: this.shareUrl
        })
      } catch (error) {
        // A cancelled share sheet is not an error worth interrupting the reader.
        if (error && error.name === 'AbortError') return
        this.copy()
      }
    }
  }
}
</script>

<style scoped>
.share-buttons {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.share-buttons__native {
  margin-right: 0.25rem;
}

.share-buttons__service.q-btn,
.share-buttons__copy.q-btn {
  min-height: 34px;
  font-size: var(--fs-xs);
  font-weight: 600;
}
</style>
